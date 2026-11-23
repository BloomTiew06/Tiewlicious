"""Step 3 (Agile cycle 2, Section 3.5 stage 2): CNN feature extraction.

TensorFlow/Keras CNN (Section 3.3.2). It takes the pre-processed hand crop and
the 21 landmarks (Table 7: landmark and image features) and learns a
128-value feature vector, the 'embedding'. A softmax head sits on top only so
the network can be trained. In the final system the embedding is passed to
the Decision Tree (step 4).

Section 3.5 asks for the CNN to be tested on its own, separately from the
classifier, so a later problem can be traced to the right stage. Two checks:
  - the softmax head on the validation split (is the network learning?)
  - a 5-nearest-neighbour check on the embedding itself (are the features
    the tree will receive good enough to separate the gestures?)

Outputs
  models/cnn.keras, models/feature_extractor.keras, models/labels.json
  data/processed/features/embeddings_{train,val,test}.npz
  reports/step3/history.csv, training_curves.png, model_summary.txt,
                feature_check.json, val_confusion_softmax.png

Run:   python step3_train_cnn.py              (full training)
       python step3_train_cnn.py --epochs 3   (quick trial)
"""
from __future__ import annotations

import argparse
import json
import time

import cv2
import numpy as np
import pandas as pd
from sklearn.metrics import confusion_matrix

from common import (HAND_CONNECTIONS, PALM_POINTS, cfg_path, class_names, classification_summary, cnn_images,
                    crop_landmarks, landmark_features, load_config, load_crops, model_inputs, plot_confusion, pyplot,
                    report_dir, save_json, set_seed, warp_points)


def load_split(df, proc, labels):
    y = df["label"].map({c: i for i, c in enumerate(labels)}).to_numpy(np.int64)
    return load_crops(df["crop_path"], proc), crop_landmarks(df), y


def augment_sample(img, lm, a, rng):
    """Random change to one training crop (Section 3.4, Table 9): mirror (left vs right hand),
    rotation, scale and brightness. The landmarks move with the image so both inputs agree."""
    S = img.shape[0]
    lm = lm.copy()
    if a.get("flip") and rng.random() < a["flip"]:
        # Most number-sign photos show one hand only; mirroring teaches the other hand too
        img = img[:, ::-1]
        lm[:, 0] = (S - 1) - lm[:, 0]
    ang = rng.uniform(-a["rotation_deg"], a["rotation_deg"])
    sc = rng.uniform(1 - a["scale"], 1 + a["scale"])
    M = cv2.getRotationMatrix2D((S / 2, S / 2), ang, sc)
    img = cv2.warpAffine(np.ascontiguousarray(img), M, (S, S), flags=cv2.INTER_LINEAR,
                         borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0))
    lm[:, :2] = warp_points(lm[:, :2], M)
    lm[:, 2] *= sc
    img = np.clip(img.astype(np.float32) * rng.uniform(1 - a["brightness"], 1 + a["brightness"]), 0, 255)
    return img.astype(np.uint8), lm


FINGERS = [(5, 6, 7, 8), (9, 10, 11, 12), (13, 14, 15, 16), (17, 18, 19, 20)]    # index, middle, ring, little


def straight_fingers(lm):
    """True for each finger (index to little) whose tip is clearly further from the wrist than its middle joint."""
    d = np.linalg.norm(lm[:, :2] - lm[0, :2], axis=1)
    return [bool(d[tip] > 1.1 * d[pip]) for _, pip, _, tip in FINGERS]


def spread_fingers(img, lm, gap_deg, width):
    """Fan the straight fingers apart (gap_deg > 0) or together (< 0) around their knuckles.

    A narrow V and a wide V are both 'two', but the photos only show narrow ones, so the model had
    never seen a wide one. This makes the gap between neighbouring straight fingers change by gap_deg.
    Works on the colour-free crop (black around the hand), so a moved finger leaves clean black behind.
    The thumb is never moved: where it sits is what separates palm from four.
    """
    straight = [k for k, ok in enumerate(straight_fingers(lm)) if ok]
    if not straight or not gap_deg:
        return img, lm
    S, lm, out = img.shape[0], lm.copy(), img.copy()
    pts = lm[:, :2]
    thick = max(2, int(round(float(np.linalg.norm(pts[0] - pts[9])) * width)))
    keep = np.zeros((S, S), np.uint8)                                  # palm and thumb stay as they are
    cv2.fillConvexPoly(keep, cv2.convexHull(np.round(pts[PALM_POINTS]).astype(np.int32)), 1)
    for a, b in HAND_CONNECTIONS[:4]:                                  # the thumb
        cv2.line(keep, tuple(np.round(pts[a]).astype(int)), tuple(np.round(pts[b]).astype(int)), 1, thick)
    axis, thumb_side = pts[9] - pts[0], pts[5] - pts[17]
    turn = np.sign(axis[0] * thumb_side[1] - axis[1] * thumb_side[0])  # rotation sign that moves towards the thumb
    centre = np.mean(straight)
    pieces = []
    for k in straight:
        chain = FINGERS[k]
        m = np.zeros((S, S), np.uint8)
        q = [tuple(np.round(pts[i]).astype(int)) for i in chain]
        for a, b in zip(q, q[1:]):
            cv2.line(m, a, b, 1, thick)
        for c in q:
            cv2.circle(m, c, thick // 2, 1, -1)
        m = (m > 0) & (keep == 0)
        phi = np.radians(turn * gap_deg * (centre - k))                # outer fingers turn most
        c, s_ = np.cos(phi), np.sin(phi)
        cx, cy = pts[chain[0]]
        M = np.float32([[c, -s_, (1 - c) * cx + s_ * cy], [s_, c, -s_ * cx + (1 - c) * cy]])
        pieces.append((m, M, chain))
    for m, _, _ in pieces:
        out[m] = 0
    for m, M, chain in pieces:
        moved = cv2.warpAffine(np.where(m[..., None], img, 0).astype(np.uint8), M, (S, S), flags=cv2.INTER_LINEAR)
        mask = cv2.warpAffine(m.astype(np.uint8), M, (S, S), flags=cv2.INTER_NEAREST) > 0
        out[mask] = np.maximum(out[mask], moved[mask])
        lm[list(chain[1:]), :2] = warp_points(pts[list(chain[1:])], M)
    return out, lm


def make_sequence(images, lms, y, cfg, augment, shuffle, sample_weight=None):
    """Feeds batches to Keras. With augment=True each crop goes through augment_sample()."""
    import keras

    a, bs = cfg["cnn"]["augment"], cfg["cnn"]["batch_size"]
    spread, width = a.get("finger_spread_deg", 0), cfg["preprocess"].get("hand_width", 0.18)

    class HandSequence(keras.utils.PyDataset):
        def __init__(self):
            super().__init__(workers=1, use_multiprocessing=False)
            self.idx = np.arange(len(y))
            self.rng = np.random.default_rng(cfg["seed"])
            self.on_epoch_end()

        def __len__(self):
            return int(np.ceil(len(self.idx) / bs))

        def on_epoch_end(self):
            if shuffle:
                self.rng.shuffle(self.idx)

        def __getitem__(self, i):
            b = self.idx[i * bs:(i + 1) * bs]
            imgs, lm = zip(*(augment_sample(images[k], lms[k], a, self.rng) if augment else (images[k], lms[k])
                             for k in b))
            lm = np.stack(lm)
            imgs = cnn_images(np.stack(imgs), lm, cfg)
            if augment and spread and cfg["preprocess"].get("colour_free"):
                imgs, lm = map(np.stack, zip(*(spread_fingers(im, m, self.rng.uniform(-spread / 3, spread), width)
                                               for im, m in zip(imgs, lm))))
            x = model_inputs(imgs, landmark_features(lm))
            return (x, y[b]) if sample_weight is None else (x, y[b], sample_weight[b])

    return HandSequence()


def build_model(n_classes, cfg):
    """Image branch (spatial features of the hand) + landmark branch (joint
    geometry), joined into one embedding. Kept small so it runs on standard
    hardware without a GPU (Section 1.4 platform scope)."""
    import keras
    from keras import layers

    c, size = cfg["cnn"], cfg["preprocess"]["img_size"]
    img_in = keras.Input((size, size, 3), name="image")
    x = img_in
    for filters in (32, 64, 128, 128):
        for _ in range(2):
            x = layers.Conv2D(filters, 3, padding="same", use_bias=False)(x)
            x = layers.BatchNormalization(momentum=0.9)(x)
            x = layers.ReLU()(x)
        x = layers.MaxPooling2D()(x)
    x = layers.GlobalAveragePooling2D()(x)
    x = layers.Dense(128, activation="relu", name="image_features")(x)

    lm_in = keras.Input((63,), name="landmarks")
    z = layers.Dense(128, activation="relu")(lm_in)
    z = layers.Dense(64, activation="relu", name="landmark_features")(z)

    h = layers.Dropout(c["dropout"])(layers.Concatenate()([x, z]))
    emb = layers.Dense(c["embedding_size"], activation="relu", name="embedding")(h)
    out = layers.Dense(n_classes, activation="softmax", name="softmax_head")(layers.Dropout(0.3)(emb))
    model = keras.Model(inputs={"image": img_in, "landmarks": lm_in}, outputs=out, name="gesture_cnn")
    model.compile(optimizer=keras.optimizers.Adam(c["learning_rate"]),
                  loss="sparse_categorical_crossentropy", metrics=["accuracy"])
    return model


def plot_history(hist, out):
    plt = pyplot()
    fig, axes = plt.subplots(1, 2, figsize=(10, 3.6))
    for ax, key in zip(axes, ("loss", "accuracy")):
        ax.plot(hist[key], label="train")
        ax.plot(hist[f"val_{key}"], label="validation")
        ax.set_xlabel("Epoch")
        ax.set_title(key.capitalize())
        ax.legend(frameon=False)
    fig.tight_layout()
    fig.savefig(out / "training_curves.png", dpi=160)
    plt.close(fig)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default="config.yaml")
    ap.add_argument("--epochs", type=int, default=0, help="override cnn.epochs for a quick trial")
    args = ap.parse_args()
    cfg = load_config(args.config)
    if args.epochs:
        cfg["cnn"]["epochs"] = args.epochs
    set_seed(cfg["seed"])
    import keras
    keras.utils.set_random_seed(cfg["seed"])

    labels = class_names(cfg)
    proc, models = cfg_path(cfg, "processed_dir"), cfg_path(cfg, "models_dir", mkdir=True)
    out = report_dir(cfg, "step3")
    df = pd.read_csv(proc / "manifest_split.csv")
    parts = {k: df[df.split == k].reset_index(drop=True) for k in ("train", "val", "test")}
    print({k: len(v) for k, v in parts.items()})
    data = {k: load_split(v, proc, labels) for k, v in parts.items()}

    # Class weights so smaller classes count as much as larger ones (Table 9, class imbalance)
    from sklearn.utils.class_weight import compute_sample_weight
    sw = compute_sample_weight("balanced", data["train"][2]).astype(np.float32)

    model = build_model(len(labels), cfg)
    lines = []
    model.summary(print_fn=lambda s, **k: lines.append(s))
    (out / "model_summary.txt").write_text("\n".join(lines), encoding="utf-8")
    print(f"Parameters: {model.count_params():,}")

    c = cfg["cnn"]
    callbacks = [
        keras.callbacks.EarlyStopping(monitor="val_loss", patience=c["early_stopping_patience"], restore_best_weights=True),
        keras.callbacks.ReduceLROnPlateau(monitor="val_loss", factor=0.5, patience=3, min_lr=1e-5),
        keras.callbacks.CSVLogger(str(out / "history.csv")),
    ]
    t0 = time.time()
    hist = model.fit(make_sequence(*data["train"], cfg, augment=True, shuffle=True, sample_weight=sw),
                     validation_data=make_sequence(*data["val"], cfg, augment=False, shuffle=False),
                     epochs=c["epochs"], callbacks=callbacks, verbose=2)
    train_min = (time.time() - t0) / 60
    plot_history(hist.history, out)

    model.save(models / "cnn.keras")
    extractor = keras.Model(inputs=model.input, outputs=model.get_layer("embedding").output, name="feature_extractor")
    extractor.save(models / "feature_extractor.keras")
    (models / "labels.json").write_text(json.dumps({"classes": labels, "img_size": cfg["preprocess"]["img_size"],
                                                    "config_hash": cfg["_hash"]}, indent=2))

    feat_dir = proc / "features"
    feat_dir.mkdir(parents=True, exist_ok=True)
    embs, probs = {}, {}
    for k, (imgs, lms, y) in data.items():
        x = model_inputs(cnn_images(imgs, lms, cfg), landmark_features(lms))
        embs[k] = extractor.predict(x, batch_size=128, verbose=0)
        probs[k] = model.predict(x, batch_size=128, verbose=0)
        np.savez_compressed(feat_dir / f"embeddings_{k}.npz", X=embs[k], y=y, cnn_probs=probs[k],
                            sample_id=parts[k]["sample_id"].to_numpy(),
                            user_id=parts[k]["user_id"].astype(str).to_numpy())

    # Stage 2 test, on the CNN alone
    from sklearn.neighbors import KNeighborsClassifier
    from sklearn.preprocessing import StandardScaler
    yva = data["val"][2]
    sc = StandardScaler().fit(embs["train"])
    knn = KNeighborsClassifier(n_neighbors=5).fit(sc.transform(embs["train"]), data["train"][2])
    check = {"softmax_head_val": classification_summary(yva, probs["val"].argmax(1), labels),
             "embedding_knn5_val": classification_summary(yva, knn.predict(sc.transform(embs["val"])), labels),
             "epochs_run": len(hist.history["loss"]), "train_minutes": round(train_min, 1),
             "parameters": int(model.count_params()), "config_hash": cfg["_hash"]}
    save_json(check, out / "feature_check.json")
    plot_confusion(confusion_matrix(yva, probs["val"].argmax(1), labels=range(len(labels))), labels,
                   "CNN softmax head (validation)", out / "val_confusion_softmax.png")
    print(json.dumps({k: check[k] for k in ("softmax_head_val", "embedding_knn5_val")}, indent=2))
    print(f"\nModels in {models}; embeddings in {feat_dir}; reports in {out}")


if __name__ == "__main__":
    main()
