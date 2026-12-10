"""Step 5: model evaluation on the test split (Table 7, November; Table 9).

Run once, after steps 3 and 4 are final. The test split holds hands the
models have never seen (other people, or runs of frames kept out by step 2).

What it measures, and where the proposal asks for it
  - accuracy, precision, recall, F1, confusion matrix .......... Table 7 (Nov)
  - accuracy per kiosk command (classes that send the same kiosk
    label count as one command) ................................ gesture set decided 27 Oct
  - hybrid vs the CNN's own softmax layer ...................... Table 4 rejected
        the softmax layer in favour of the Decision Tree; this checks that choice.
        Both tree classifiers from step 4 are reported (single Decision Tree and
        random forest); the live one (config.yaml `classifier`) is used for the
        per-version results, the live checks, the mirrored test and the timings
  - the 0.8 confidence rule: how often a command fires the wrong one  Table 9 (weak
        detections rejected rather than misclassified). False triggers need hands
        that are not commands, which the dataset does not have: false_trigger_test.py
        measures them, and this summary quotes its result when it has been run
  - time per stage (MediaPipe, CNN, Decision Tree) ............. Table 9 (profile
        inference speed during evaluation, not after integration)
  - MediaPipe detection and accuracy in normal, dim and bright
    light ...................................................... Table 9 (test
        landmark extraction under several lighting conditions)

Outputs in reports/step5/: summary.md, metrics.json, per_class_<model>.csv and
confusion_<model>.png for decision_tree, random_forest and cnn_softmax, per_source_hybrid.csv
(live classifier), lighting.csv

Run:   python step5_evaluate.py
       python step5_evaluate.py --skip-lighting   (no MediaPipe re-run)
"""
from __future__ import annotations

import argparse
import json
import time

import cv2
import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import classification_report, confusion_matrix

from common import (GesturePredictor, HandDetector, cfg_path, class_names, classification_summary, cnn_images,
                    crop_landmarks, detect_annotated_hand, enhance_low_light, full_proba, kiosk_label,
                    landmark_features, live_checks, load_config, load_crops, make_hand_sample, model_inputs,
                    open_hand, palm_or_four, plot_confusion, report_dir, save_json, number_shape)

NAMES = {"decision_tree": "Hybrid CNN + Decision Tree", "random_forest": "Hybrid CNN + Random Forest",
         "cnn_softmax": "CNN softmax layer"}


def threshold_rates(y, probs, action_idx, reject_idx, t):
    """Kiosk view of the 0.8 rule: an action only fires when its confidence >= t."""
    pred, conf = probs.argmax(1), probs.max(1)
    fired = np.isin(pred, action_idx) & (conf >= t)
    is_action, is_reject = np.isin(y, action_idx), np.isin(y, reject_idx)
    return {"correct_action_rate": float((fired & (pred == y))[is_action].mean()),
            "wrong_action_rate": float((fired & (pred != y))[is_action].mean()),
            "false_trigger_rate": float(fired[is_reject].mean()) if is_reject.any() else None}


def rejected_by_checks(predictor, cfg, labels, X, lms, pred):
    """The live server's 'none of these' checks (common.live_checks): which hands each one turns away."""
    rej = predictor.rejector
    dist = rej.distance(X) if rej is not None else np.zeros(len(X))
    why = np.array([live_checks(labels[k], lm, d, rej.threshold if rej is not None else None, cfg)[1]
                    for k, lm, d in zip(pred, lms, dist)])
    return why == "unlike training", why == "thumb sideways", why == "fingers do not match"


def thumb_rule(labels, cfg, pred, lms):
    """The live server's answer changes by hand shape: an open hand is palm or four (common.open_hand),
    the one and two shapes are one and two (common.number_shape), and the thumb decides palm or four (common.palm_or_four)."""
    return np.array([labels.index(palm_or_four(number_shape(open_hand(labels[k], lm, cfg), lm, cfg), lm, cfg))
                     for k, lm in zip(pred, lms)])


def gated_rates(y, pred, rejected, action_idx):
    """What the kiosk would do once the checks run: answer, or say nothing."""
    is_action, kept = np.isin(y, action_idx), ~rejected
    return {"rejected": float(rejected.mean()),
            "accuracy_of_accepted": float((pred == y)[kept].mean()) if kept.any() else None,
            "wrong_action_rate": float(((pred != y) & kept & np.isin(pred, action_idx))[is_action].mean())}


def mirrored_test(predictor, cfg, labels, df, proc, y, action_idx, batch=256):
    """Every test crop mirrored, as if shown with the other hand."""
    crops = load_crops(df["crop_path"], proc)[:, :, ::-1]
    lms = crop_landmarks(df).copy()
    lms[:, :, 0] = (crops.shape[2] - 1) - lms[:, :, 0]
    X = np.concatenate([predictor.embed(crops[i:i + batch], lms[i:i + batch]) for i in range(0, len(crops), batch)])
    pred = thumb_rule(labels, cfg, full_proba(predictor.tree, X, len(labels)).argmax(1), lms)
    far, sideways, fingers = rejected_by_checks(predictor, cfg, labels, X, lms, pred)
    return {"accuracy": float((pred == y).mean()), **gated_rates(y, pred, far | sideways | fingers, action_idx)}


def relight(img, gain, bias, gamma, noise, rng):
    f = np.power(np.clip(img.astype(np.float32) / 255.0, 0, 1), gamma) * gain + bias / 255.0
    if noise:
        f = f + rng.normal(0, noise / 255.0, f.shape)
    return (np.clip(f, 0, 1) * 255).astype(np.uint8)


def lighting_test(cfg, test_df, predictor):
    rng = np.random.default_rng(cfg["seed"])
    k = cfg["evaluation"]["lighting_per_class"]
    sample = pd.concat([g.sample(min(k, len(g)), random_state=cfg["seed"]) for _, g in test_df.groupby("label")])
    images_dir = cfg_path(cfg, "images_dir")
    detector = HandDetector.from_config(cfg, mode="image", num_hands=2)
    rows = []
    for cond, p in cfg["evaluation"]["lighting"].items():
        for _, r in sample.iterrows():
            img = cv2.imread(str(images_dir / r["image_path"]))
            if img is None:
                continue
            img = relight(img, p["gain"], p["bias"], p["gamma"], p["noise"], rng)
            box = json.loads(r["bbox_norm"]) if isinstance(r["bbox_norm"], str) and r["bbox_norm"] else None
            fixed, dark = enhance_low_light(img, cfg)             # what the live server does with a dark frame
            found, correct = run_one(detector, predictor, fixed, box, cfg, r["label"])
            if dark:                                               # the same photo without the low-light step
                found_raw, correct_raw = run_one(detector, predictor, img, box, cfg, r["label"])
            else:
                found_raw, correct_raw = found, correct
            rows.append({"condition": cond, "found": found, "correct": correct, "brightened": dark,
                         "found_raw": found_raw, "correct_raw": correct_raw})
    detector.close()
    res = pd.DataFrame(rows)
    return (res.groupby("condition", sort=False)
            .agg(hands=("found", "size"), brightened=("brightened", "mean"),
                 mediapipe_detection=("found", "mean"), found_and_correct=("correct", "mean"),
                 detection_without_low_light=("found_raw", "mean"), correct_without_low_light=("correct_raw", "mean")))


def run_one(detector, predictor, img, box, cfg, label):
    """MediaPipe then the classifier on one photo: (hand found, found and correct)."""
    hand, _, _ = detect_annotated_hand(detector, img, box, cfg)
    if hand is None:
        return False, False
    crop, lmc = make_hand_sample(img, hand.landmarks, cfg)
    return True, predictor.predict_sample(crop, lmc)[0] == label


def tree_info(model) -> dict:
    """Size of the live tree classifier: one Decision Tree, or a forest of them."""
    if hasattr(model, "estimators_"):
        depths = [e.get_depth() for e in model.estimators_]
        return {"trees": len(depths), "mean_depth": round(float(np.mean(depths)), 1),
                "text": f"{len(depths)} trees, mean depth {np.mean(depths):.1f}"}
    return {"depth": int(model.get_depth()), "leaves": int(model.get_n_leaves()),
            "text": f"depth {model.get_depth()}, {model.get_n_leaves()} leaves"}


def timeit(fn, n):
    for i in range(min(10, n)):
        fn(i)
    ts = []
    for i in range(n):
        t0 = time.perf_counter()
        fn(i)
        ts.append((time.perf_counter() - t0) * 1e3)
    return round(float(np.median(ts)), 2)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default="config.yaml")
    ap.add_argument("--skip-lighting", action="store_true")
    args = ap.parse_args()
    cfg = load_config(args.config)

    labels = class_names(cfg)
    n = len(labels)
    action_idx = [labels.index(c) for c in cfg["action_classes"]]
    reject_idx = [labels.index(c) for c in cfg["reject_classes"]]
    t_conf = cfg["evaluation"]["confidence_threshold"]
    proc = cfg_path(cfg, "processed_dir")
    out = report_dir(cfg, "step5")

    test = np.load(proc / "features" / "embeddings_test.npz", allow_pickle=True)
    y = test["y"]
    manifest = pd.read_csv(proc / "manifest_split.csv")
    df = manifest.set_index("sample_id").loc[test["sample_id"]].reset_index()
    predictor = GesturePredictor(cfg)                     # the trained CNN extractor and the live tree classifier
    tree, extractor = predictor.tree, predictor.extractor
    live_key = predictor.classifier
    probs = {}
    for key in ("decision_tree", "random_forest"):        # every tree classifier step 4 trained
        path = cfg_path(cfg, "models_dir") / f"{key}.joblib"
        if key == live_key:
            probs[key] = full_proba(tree, test["X"], n)
        elif path.exists():
            probs[key] = full_proba(joblib.load(path), test["X"], n)
    probs["cnn_softmax"] = test["cnn_probs"]
    # Per kiosk command: classes that send the same kiosk label count as one command
    commands = sorted({kiosk_label(cfg, c) for c in labels})
    to_cmd = np.array([commands.index(kiosk_label(cfg, c)) for c in labels])

    metrics = {}
    for key, p in probs.items():
        pred = p.argmax(1)
        m = classification_summary(y, pred, labels)
        m["action_classes_f1"] = classification_summary(y, pred, labels, label_ids=action_idx)["f1_macro"]
        m[f"at_threshold_{t_conf}"] = threshold_rates(y, p, action_idx, reject_idx, t_conf)
        m["per_command"] = classification_summary(to_cmd[y], to_cmd[pred], commands)
        metrics[key] = m
        rep = classification_report(y, pred, labels=range(n), target_names=labels, output_dict=True, zero_division=0)
        pd.DataFrame(rep).T.round(4).to_csv(out / f"per_class_{key}.csv")
        plot_confusion(confusion_matrix(y, pred, labels=range(n)), labels, f"{NAMES[key]} (test)", out / f"confusion_{key}.png")

    # Accuracy per variant folder (e.g. three/three_v5): shows whether one way of making a gesture is weaker
    hyb = probs[live_key].argmax(1)                      # the live classifier
    per_source = (pd.DataFrame({"label": df["label"], "source": df["source"], "correct": hyb == y})
                  .groupby(["label", "source"])["correct"].agg(test_hands="size", accuracy="mean")
                  .reset_index().sort_values("accuracy"))
    per_source.round(4).to_csv(out / "per_source_hybrid.csv", index=False)

    # The "none of these" checks the live server applies (fixes for in-between and unknown hands)
    lm_test = crop_landmarks(df)
    checks = {}
    live = thumb_rule(labels, cfg, hyb, lm_test)           # as the live server answers: the thumb decides palm / four
    if cfg.get("palm_or_four"):
        pf = np.isin(y, [labels.index(c) for c in ("palm", "four") if c in labels])
        checks["palm_or_four"] = {"palm_four_accuracy_model": float((hyb == y)[pf].mean()),
                                  "palm_four_accuracy_with_thumb_rule": float((live == y)[pf].mean()),
                                  "accuracy_with_thumb_rule": float((live == y).mean())}
    if cfg.get("rejection"):
        far, sideways, fingers = rejected_by_checks(predictor, cfg, labels, test["X"], lm_test, live)
        checks["with_rejection"] = {**gated_rates(y, live, far | sideways | fingers, action_idx),
                                     "rejected_far": float(far.mean()), "rejected_sideways_thumb": float(sideways.mean()),
                                     "rejected_fingers": float((fingers & ~far).mean())}
    # The same test hands shown with the other hand (most number-sign photos show one hand only)
    checks["mirrored_test"] = mirrored_test(predictor, cfg, labels, df, proc, y, action_idx)

    # Time per stage for one hand, as at the kiosk (batch of one)
    k = min(cfg["evaluation"]["latency_samples"], len(df))
    crops, lms = load_crops(df["crop_path"][:k], proc), lm_test[:k]
    cnn_in = lambda i: model_inputs(cnn_images(crops[i:i + 1], lms[i:i + 1], cfg), landmark_features(lms[i:i + 1]))  # noqa: E731
    embs = np.asarray(extractor(cnn_in(0), training=False))
    latency = {"mediapipe_ms (dataset run)": round(float(manifest["mp_ms"].median()), 2),
               "cnn_features_ms": timeit(lambda i: extractor(cnn_in(i), training=False), k),
               f"{live_key}_ms": timeit(lambda i: tree.predict_proba(embs), k)}

    light = None
    if not args.skip_lighting:
        light = lighting_test(cfg, df, predictor)
        light.round(4).to_csv(out / "lighting.csv")

    result = {"test_hands": int(len(y)), "test_users": int(df["user_id"].nunique()), "metrics": metrics, **checks,
              "latency_ms_median": latency, "live_classifier": live_key, "tree": tree_info(tree),
              "lighting": None if light is None else light.round(4).to_dict(orient="index"), "config_hash": cfg["_hash"]}
    save_json(result, out / "metrics.json")

    pct = lambda v: "n/a" if v is None else f"{v * 100:.1f}%"  # noqa: E731
    md = ["# Test results", "", f"{len(y)} test hands from {df['user_id'].nunique()} groups (people, or runs of consecutive frames) not used in training.",
          f"Live classifier (config.yaml): {NAMES[live_key]}.", "",
          f"| Model | Accuracy | Precision | Recall | F1 | Action F1 | Command accuracy | False trigger at {t_conf} | Wrong action at {t_conf} |",
          "|---|---|---|---|---|---|---|---|---|"]
    for key, m in metrics.items():
        a = m[f"at_threshold_{t_conf}"]
        md.append(f"| {NAMES[key]} | {pct(m['accuracy'])} | {pct(m['precision_macro'])} | {pct(m['recall_macro'])} | "
                  f"{pct(m['f1_macro'])} | {pct(m['action_classes_f1'])} | {pct(m['per_command']['accuracy'])} | "
                  f"{pct(a['false_trigger_rate'])} | {pct(a['wrong_action_rate'])} |")
    md += ["", "Accuracy is per model class. Command accuracy merges classes that send the same kiosk label "
           "(kiosk_labels in config.yaml); with one class per command it equals accuracy."]
    if "palm_or_four" in checks:
        pf = checks["palm_or_four"]
        md += ["", f"Thumb rule for palm (thumb open) and four (thumb folded): palm and four test hands "
               f"{pct(pf['palm_four_accuracy_model'])} by the model alone, {pct(pf['palm_four_accuracy_with_thumb_rule'])} "
               f"with the rule; all test hands {pct(pf['accuracy_with_thumb_rule'])}."]
    if "with_rejection" in checks:
        w = checks["with_rejection"]
        md += ["", f"With the live 'none of these' checks: {pct(w['rejected'])} of test hands answered no_gesture "
               f"({pct(w['rejected_far'])} unlike any training hand, {pct(w['rejected_sideways_thumb'])} sideways thumb, "
               f"{pct(w['rejected_fingers'])} fingers not matching the answer); "
               f"accuracy of the rest {pct(w['accuracy_of_accepted'])}; wrong action {pct(w['wrong_action_rate'])}."]
    mt = checks["mirrored_test"]
    md += ["", f"Mirrored test (other hand): accuracy {pct(mt['accuracy'])} before the checks; with them "
           f"{pct(mt['rejected'])} answered no_gesture, accuracy of the rest {pct(mt['accuracy_of_accepted'])}, "
           f"wrong action {pct(mt['wrong_action_rate'])}."]
    md += ["", f"| Variant folder | Test hands | {NAMES[live_key]} accuracy |", "|---|---|---|"]
    md += [f"| {r.source} | {int(r.test_hands)} | {pct(r.accuracy)} |" for r in per_source.itertuples()]
    md += ["", "Median time per hand: " + ", ".join(f"{k} {v} ms" for k, v in latency.items()) + ".",
           f"{NAMES[live_key]}: {result['tree']['text']}."]
    if not reject_idx:
        md += ["", f"False trigger at {t_conf} needs test photos of a no_gesture class (reject_classes in config.yaml), "
               "which the dataset does not have, so it shows n/a. The false trigger test below measures it instead."]
    ft = cfg_path(cfg, "reports_dir") / "false_trigger"
    if not any((ft / n).exists() for n in ("images_summary.json", "live_summary.json")):
        md += ["", "False trigger test: not run yet. Run python false_trigger_test.py --live --seconds 120 --preview "
               "(and --images DIR for photos of non-command hands), then run this step again."]
    for name, what in (("images_summary.json", "photos of non-command hands"), ("live_summary.json", "live camera test")):
        if (ft / name).exists():
            f = json.loads((ft / name).read_text(encoding="utf-8"))
            if name.startswith("images"):
                md += ["", f"False trigger test ({what}, false_trigger_test.py): {f['false_triggers']} of {f['hands_found']} "
                       f"hands would fire an action ({pct(f['false_trigger_rate_of_hands'])})."]
            else:
                md += ["", f"False trigger test ({what}, false_trigger_test.py): {f['false_actions']} false actions in "
                       f"{f['seconds']} s ({f['false_actions_per_minute']:.2f} per minute); "
                       f"{pct(f['accepted_frame_rate_of_hand_frames'])} of hand frames accepted as a command."]
    if light is not None:
        md += ["", "| Lighting | Hands | Brightened | MediaPipe found | Found and correct | Found without low-light step | "
               "Correct without low-light step |", "|---|---|---|---|---|---|---|"]
        md += [f"| {c} | {int(r.hands)} | {pct(r.brightened)} | {pct(r.mediapipe_detection)} | {pct(r.found_and_correct)} | "
               f"{pct(r.detection_without_low_light)} | {pct(r.correct_without_low_light)} |" for c, r in light.iterrows()]
        md += ["", "Brightened: photos darker than mediapipe.low_light.max_brightness, which the live server "
               "denoises and brightens before MediaPipe (the same step is applied here)."]
    md += ["", "Reference: Shaik et al. (2023) reported 93% for their hybrid and 89% for a CNN alone on a different dataset."]
    (out / "summary.md").write_text("\n".join(md), encoding="utf-8")
    print("\n".join(md))


if __name__ == "__main__":
    main()
