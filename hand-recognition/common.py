"""Shared code for the gesture recognition pipeline.

Training (steps 1 to 5) and the live kiosk server both import from here, so a
hand is always prepared the same way: MediaPipe landmarks -> square crop ->
background mask -> normalised landmarks.
"""
from __future__ import annotations

import hashlib
import json
import os
import random
import time
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
import yaml

# MediaPipe hand topology (21 landmarks, index 0 is the wrist).
HAND_CONNECTIONS = [
    (0, 1), (1, 2), (2, 3), (3, 4),            # thumb
    (0, 5), (5, 6), (6, 7), (7, 8),            # index
    (5, 9), (9, 10), (10, 11), (11, 12),       # middle
    (9, 13), (13, 14), (14, 15), (15, 16),     # ring
    (13, 17), (17, 18), (18, 19), (19, 20),    # little
    (0, 17),
]
PALM_POINTS = [0, 1, 2, 5, 9, 13, 17]
LM_COLS = [f"lm{i}_{a}" for i in range(21) for a in "xyz"]   # crop-space landmarks
IMG_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}

HAND_MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
                  "hand_landmarker/float16/latest/hand_landmarker.task")


# --------------------------------------------------------------------------- config
def load_config(path: str | os.PathLike = "config.yaml") -> dict:
    path = Path(path).resolve()
    with open(path, "r", encoding="utf-8") as f:
        cfg = yaml.safe_load(f)
    cfg["_root"] = str(path.parent)
    cfg["_hash"] = hashlib.sha1(path.read_bytes()).hexdigest()[:10]
    return cfg


def cfg_path(cfg: dict, key: str, mkdir: bool = False) -> Path:
    """Resolve cfg['paths'][key] relative to the folder that holds config.yaml."""
    value = cfg["paths"].get(key)
    if not value:
        return None
    p = Path(cfg["_root"], value)        # an absolute value replaces _root
    if mkdir:
        p.mkdir(parents=True, exist_ok=True)
    return p


def report_dir(cfg: dict, name: str) -> Path:
    d = cfg_path(cfg, "reports_dir") / name
    d.mkdir(parents=True, exist_ok=True)
    return d


def class_names(cfg: dict) -> list[str]:
    """Kiosk class order, fixed by the order in config.yaml."""
    return list(cfg["classes"])


def source_to_class(cfg: dict) -> dict[str, str]:
    mapping = {}
    for kiosk_cls, sources in cfg["classes"].items():
        for s in sources:
            if s in mapping:
                raise ValueError(f"Source label '{s}' is mapped twice in config.yaml")
            mapping[s] = kiosk_cls
    return mapping


def kiosk_label(cfg: dict, model_class: str) -> str:
    """Label sent to the kiosk for a model class (e.g. three_b -> three)."""
    return (cfg.get("kiosk_labels") or {}).get(model_class, model_class)


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    os.environ["PYTHONHASHSEED"] = str(seed)


def save_json(obj, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=2, default=_json_default)


def _json_default(o):
    if isinstance(o, (np.generic, np.ndarray)):
        return o.tolist()                # numpy scalars and arrays -> plain Python values
    if isinstance(o, Path):
        return str(o)
    raise TypeError(type(o))


class Progress:
    """Tiny progress printer (no extra dependency)."""

    def __init__(self, total: int, label: str, every: int = 200):
        self.total, self.label, self.every = total, label, every
        self.start = time.time()

    def update(self, i: int) -> None:
        if i % self.every and i != self.total:
            return
        elapsed = time.time() - self.start
        rate = i / elapsed if elapsed > 0 else 0
        eta = (self.total - i) / rate if rate > 0 else 0
        print(f"  {self.label}: {i}/{self.total}  ({rate:.1f}/s, ETA {eta/60:.1f} min)", flush=True)


# --------------------------------------------------------------------------- MediaPipe
@dataclass
class Hand:
    landmarks: np.ndarray   # (21, 3): x, y in image pixels, z in pixel-like units
    handedness: str         # "Left" or "Right" as reported by MediaPipe
    score: float            # handedness / detection confidence

    def bbox(self) -> np.ndarray:
        xy = self.landmarks[:, :2]
        return np.array([*xy.min(0), *xy.max(0)], dtype=np.float32)


def ensure_hand_model(path: Path) -> Path:
    """Download the MediaPipe hand landmarker bundle the first time it is needed."""
    path = Path(path)
    if path.exists() and path.stat().st_size > 0:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading MediaPipe hand model to {path} ...")
    try:
        urllib.request.urlretrieve(HAND_MODEL_URL, path)
    except Exception as exc:  # noqa: BLE001
        raise SystemExit(
            "Could not download hand_landmarker.task. Download it manually from\n"
            f"  {HAND_MODEL_URL}\nand save it at {path}\n({exc})")
    return path


class HandDetector:
    """Thin wrapper around the MediaPipe Tasks HandLandmarker.

    mode="image" for dataset images, mode="video" for webcam frames
    (VIDEO mode re-uses tracking between frames, which is faster).
    """

    def __init__(self, model_path: Path, mode: str = "image", num_hands: int = 2,
                 min_detection_confidence: float = 0.5, min_presence_confidence: float = 0.5,
                 min_tracking_confidence: float = 0.5):
        import mediapipe as mp
        from mediapipe.tasks.python import vision
        from mediapipe.tasks.python.core.base_options import BaseOptions

        self._mp = mp
        running = vision.RunningMode.VIDEO if mode == "video" else vision.RunningMode.IMAGE
        options = vision.HandLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(ensure_hand_model(model_path))),
            running_mode=running,
            num_hands=num_hands,
            min_hand_detection_confidence=min_detection_confidence,
            min_hand_presence_confidence=min_presence_confidence,
            min_tracking_confidence=min_tracking_confidence,
        )
        self.mode = mode
        self._landmarker = vision.HandLandmarker.create_from_options(options)

    @classmethod
    def from_config(cls, cfg: dict, mode: str = "image", num_hands: int = 2) -> "HandDetector":
        m = cfg["mediapipe"]
        return cls(cfg_path(cfg, "hand_model"), mode=mode, num_hands=num_hands,
                   min_detection_confidence=m["min_detection_confidence"],
                   min_presence_confidence=m["min_presence_confidence"],
                   min_tracking_confidence=m["min_tracking_confidence"])

    def detect(self, image_bgr: np.ndarray, timestamp_ms: int | None = None) -> list[Hand]:
        h, w = image_bgr.shape[:2]
        rgb = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB)
        mp_image = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
        if self.mode == "video":
            result = self._landmarker.detect_for_video(mp_image, int(timestamp_ms or 0))
        else:
            result = self._landmarker.detect(mp_image)
        return [Hand(np.array([[p.x * w, p.y * h, p.z * w] for p in lms], np.float32),
                     handed[0].category_name, float(handed[0].score))
                for lms, handed in zip(result.hand_landmarks, result.handedness)]

    def close(self) -> None:
        self._landmarker.close()


def warp_points(pts, M):
    """Apply a 2x3 affine matrix to (N, 2) points."""
    return pts @ M[:, :2].T + M[:, 2]


def square_warp(image, cx, cy, side, out):
    """Square crop of `side` pixels centred on (cx, cy), resized to out x out. Returns (crop, matrix)."""
    s = out / side
    M = np.array([[s, 0, out / 2 - s * cx], [0, s, out / 2 - s * cy]], np.float32)
    crop = cv2.warpAffine(image, M, (out, out), flags=cv2.INTER_LINEAR,
                          borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0))
    return crop, M


def box_iou(a, b) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return float(inter / union) if union > 0 else 0.0


def brighten(image, gamma: float):
    """Gamma correction: gamma below 1 lifts dark areas more than bright ones."""
    lut = np.clip(255 * (np.arange(256) / 255.0) ** gamma, 0, 255).astype(np.uint8)
    return cv2.LUT(image, lut)


def enhance_low_light(image, cfg):
    """Prepare a dark camera frame for MediaPipe (config mediapipe.low_light).

    Only frames whose mean grey level is below max_brightness are changed, so
    normal and bright frames reach MediaPipe exactly as before. A dark frame is
    first median-blurred, because in dim light the camera's grain hides the
    hand's edges, then gamma-corrected so its mean grey reaches about
    target_brightness. Returns (image, True if it was changed).
    """
    ll = cfg["mediapipe"].get("low_light") or {}
    limit = ll.get("max_brightness")
    if not limit:
        return image, False
    mean = float(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY).mean())
    if mean >= limit:
        return image, False
    k = int(ll.get("median_blur") or 0)
    out = cv2.medianBlur(image, k) if k >= 3 else image
    gamma = np.log(ll.get("target_brightness", 0.45)) / np.log(max(mean / 255.0, 1e-3))
    return brighten(out, gamma), True


def detect_whole_image(detector, image, min_side: int = 256, pad_frac: float = 0.25):
    """Run MediaPipe on a whole dataset image that has no hand box.

    Many public gesture images are tight crops (the hand touches the edges) or
    tiny (50 x 50 px). MediaPipe's palm detector misses hands in both cases, so
    the image is first given a border in its own background colour and enlarged
    to at least min_side pixels. Landmarks are mapped back to the original image.
    """
    h, w = image.shape[:2]
    pad = int(round(max(h, w) * pad_frac))
    edge = np.concatenate([image[0], image[-1], image[:, 0], image[:, -1]])
    border = np.median(edge, axis=0).tolist()
    big = cv2.copyMakeBorder(image, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=border)
    scale = max(1.0, min_side / min(big.shape[:2]))
    if scale > 1.0:
        big = cv2.resize(big, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    hands = detector.detect(big)
    for hd in hands:
        hd.landmarks[:, :2] = hd.landmarks[:, :2] / scale - pad
        hd.landmarks[:, 2] /= scale
    return hands


def detect_annotated_hand(detector, image, box_norm, cfg):
    """Find the MediaPipe hand that matches one labelled box in a dataset photo.

    HaGRID photos often hold two hands (one gesturing, one relaxed), so the
    label box tells us which detected hand carries which label. The box is
    only used to zoom in, as if the customer stood close to the kiosk camera.
    The landmarks, and so the final crop, always come from MediaPipe, exactly
    as they will at the kiosk.
    Returns (Hand in full-image coordinates or None, elapsed_ms, best_iou).
    """
    H, W = image.shape[:2]
    m = cfg["mediapipe"]
    t0 = time.perf_counter()
    if box_norm is None:
        # Close-up photos (hand fills the frame, wrist cut off) are only found once the hand has room
        # around it, so retry with wider borders. Underexposed photos (dark hand against a light wall)
        # are found after brightening; the crop is still cut from the original photo.
        gamma = m.get("dark_retry_gamma")
        tries = [image] + ([brighten(image, gamma)] if gamma else [])
        hands = next((found for img in tries for pad in m.get("whole_image_pads", [0.25, 0.6, 1.0])
                      if (found := detect_whole_image(detector, img, pad_frac=pad))), [])
        return max(hands, key=lambda h: h.score, default=None), (time.perf_counter() - t0) * 1e3, None
    x, y, w, h = box_norm
    box = np.array([x * W, y * H, (x + w) * W, (y + h) * H], np.float32)
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    bside = max(box[2] - box[0], box[3] - box[1], 4.0)
    best_iou = 0.0
    for ctx in m["detect_context"]:
        crop, M = square_warp(image, cx, cy, bside * ctx, m["detect_size"])
        Minv = cv2.invertAffineTransform(M)
        best = None
        for hd in detector.detect(crop):
            lm = hd.landmarks.copy()
            lm[:, :2] = warp_points(lm[:, :2], Minv)
            lm[:, 2] *= Minv[0, 0]
            cand = Hand(lm, hd.handedness, hd.score)
            v = box_iou(cand.bbox(), box)
            if v > best_iou:
                best_iou, best = v, cand
        if best is not None and best_iou >= m["min_iou"]:
            return best, (time.perf_counter() - t0) * 1e3, best_iou
    return None, (time.perf_counter() - t0) * 1e3, best_iou


# --------------------------------------------------------------------------- hand sample
def make_hand_sample(image_bgr: np.ndarray, landmarks: np.ndarray, cfg: dict):
    """Turn one detected hand into the model inputs (Section 3.4 pre-processing).

    Returns (crop_bgr uint8 SxS, landmarks_in_crop (21,3) float32).
    The crop is a square around the landmark bounding box plus a margin, so the
    same function works for dataset images and live webcam frames.
    """
    p = cfg["preprocess"]
    size, margin = int(p["img_size"]), float(p["crop_margin"])
    xy = landmarks[:, :2]
    x0, y0 = xy.min(0)
    x1, y1 = xy.max(0)
    side = max(x1 - x0, y1 - y0, 8.0) * (1.0 + 2.0 * margin)
    crop, M = square_warp(image_bgr, (x0 + x1) / 2.0, (y0 + y1) / 2.0, side, size)
    lm = np.empty_like(landmarks, dtype=np.float32)
    lm[:, :2] = warp_points(xy, M)
    lm[:, 2] = landmarks[:, 2] * M[0, 0]
    if p.get("background_mask", True):
        crop = apply_hand_mask(crop, lm)
    return crop, lm


def hand_mask(lm: np.ndarray, size: int, width: float = 0.32, grow: float = 0.12) -> np.ndarray:
    """Soft silhouette built from the landmark skeleton (0..1 float mask).

    This is how the 'background subtraction' step in Section 3.4 is realised for
    still images, where no empty background frame exists to subtract.
    width: finger thickness as a share of the palm length (wrist to middle knuckle).
    grow:  extra margin so no fingertip is cut off; 0 gives a tight mask with no background.
    """
    pts = lm[:, :2]
    palm_len = float(np.linalg.norm(pts[0] - pts[9])) or size * 0.3
    thick = max(2, int(round(palm_len * width)))
    m = np.zeros((size, size), np.uint8)
    hull = cv2.convexHull(np.round(pts[PALM_POINTS]).astype(np.int32))
    cv2.fillConvexPoly(m, hull, 255, lineType=cv2.LINE_AA)
    ip = [tuple(q) for q in np.round(pts).astype(int)]
    for a, b in HAND_CONNECTIONS:
        cv2.line(m, ip[a], ip[b], 255, thick, lineType=cv2.LINE_AA)
    for q in ip:
        cv2.circle(m, q, thick // 2, 255, -1, lineType=cv2.LINE_AA)
    if grow:
        k = max(3, int(palm_len * grow) | 1)
        m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
        m = cv2.GaussianBlur(m, (k, k), 0)
    return m.astype(np.float32) / 255.0


def apply_hand_mask(crop: np.ndarray, lm: np.ndarray) -> np.ndarray:
    m = hand_mask(lm, crop.shape[0])[..., None]
    return np.clip(crop.astype(np.float32) * m, 0, 255).astype(np.uint8)


def normalize_landmarks(lm: np.ndarray) -> np.ndarray:
    """63-value vector: wrist at the origin, scaled so the hand spans ~1 unit.

    Translation and scale invariant, so the same hand gives the same vector
    whether it is near or far from the camera.
    """
    p = lm.astype(np.float32) - lm[0:1].astype(np.float32)
    scale = float(np.max(np.linalg.norm(p[:, :2], axis=1)))
    if scale < 1e-6:
        scale = 1.0
    return (p / scale).reshape(-1)


def landmark_features(lms) -> np.ndarray:
    """(N, 21, 3) crop landmarks -> (N, 63) normalised vectors."""
    return np.stack([normalize_landmarks(x) for x in lms])


def crop_landmarks(df) -> np.ndarray:
    """The 21 crop-space landmarks of every manifest row, as (N, 21, 3)."""
    return df[LM_COLS].to_numpy(np.float32).reshape(-1, 21, 3)


def load_crops(paths, base: Path) -> np.ndarray:
    """Load crops as RGB uint8 array (N, S, S, 3)."""
    out = []
    for p in paths:
        img = cv2.imread(str(base / p), cv2.IMREAD_COLOR)
        if img is None:
            raise FileNotFoundError(base / p)
        out.append(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    return np.stack(out)


def colour_free(crop: np.ndarray, lm: np.ndarray, width: float) -> np.ndarray:
    """Grey hand with the same brightness and contrast for everyone, black around it.

    The training photos of most classes come from one person, so the CNN learned skin tone and the
    colour around the hand instead of the finger shape (changing only those dropped accuracy from
    100% to under 50%). Here both are removed: grey levels, normalised on the hand's own pixels,
    and a tight mask (fingers about as wide as real fingers) so no background is left.
    """
    m = hand_mask(lm, crop.shape[0], width=width, grow=0) > 0.99    # hard edge: no background mixed in
    g = cv2.cvtColor(crop, cv2.COLOR_RGB2GRAY).astype(np.float32)
    if m.any():
        g = (g - g[m].mean()) / max(float(g[m].std()), 1.0) * 40.0 + 128.0
    g = np.where(m, np.clip(g, 0, 255), 0).astype(np.uint8)
    return np.repeat(g[..., None], 3, axis=2)


def cnn_images(crops: np.ndarray, lms: np.ndarray, cfg: dict) -> np.ndarray:
    """The crops as the CNN sees them (same function in training, testing and live use)."""
    p = cfg["preprocess"]
    if not p.get("colour_free"):
        return crops
    return np.stack([colour_free(c, lm, p.get("hand_width", 0.18)) for c, lm in zip(crops, lms)])


def model_inputs(images_rgb_uint8, lm_feats) -> dict:
    """Keras input dict: the hand crop and the 63 landmark values (Table 7: image and landmark features)."""
    return {"image": images_rgb_uint8.astype(np.float32) / 255.0, "landmarks": lm_feats.astype(np.float32)}


# --------------------------------------------------------------------------- inference
class GesturePredictor:
    """CNN feature extractor + tree classifier, as trained in steps 3 and 4.

    The classifier is the one config.yaml names as `classifier`: the random forest of Decision Trees
    (default) or the single Decision Tree. Both are trained by step 4 on the same CNN features."""

    def __init__(self, cfg: dict):
        import joblib
        import keras

        models = cfg_path(cfg, "models_dir")
        meta = json.loads((models / "labels.json").read_text())
        self.labels = meta["classes"]
        self.extractor = keras.models.load_model(models / "feature_extractor.keras", compile=False)
        self.classifier = cfg.get("classifier", "decision_tree")
        self.tree = joblib.load(models / f"{self.classifier}.joblib")   # attribute name kept for older callers
        self.cfg = cfg
        ref = models / "rejection.npz"
        self.rejector = Rejector.load(ref) if cfg.get("rejection") and ref.exists() else None

    def embed(self, crops_rgb: np.ndarray, lms: np.ndarray) -> np.ndarray:
        """crops (N, S, S, 3) RGB and their landmarks in crop pixels (N, 21, 3) -> (N, 128) features."""
        x = model_inputs(cnn_images(crops_rgb, lms, self.cfg), landmark_features(lms))
        return np.asarray(self.extractor(x, training=False))

    def predict_sample(self, crop_bgr: np.ndarray, lm_crop: np.ndarray):
        """Returns (label, confidence, probs, timings_ms)."""
        t0 = time.perf_counter()
        emb = self.embed(cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)[None], lm_crop[None])
        t1 = time.perf_counter()
        full = full_proba(self.tree, emb, len(self.labels))[0]
        t2 = time.perf_counter()
        k = int(np.argmax(full))
        label, conf = self.labels[k], float(full[k])
        tm = {"cnn_ms": (t1 - t0) * 1e3, "tree_ms": (t2 - t1) * 1e3}
        # The tree always names one of its classes, usually at 100%. live_checks lets it say "none of these".
        threshold = None
        if self.rejector is not None:
            tm["distance"], threshold = float(self.rejector.distance(emb)[0]), self.rejector.threshold
        answer, why = live_checks(label, lm_crop, tm.get("distance", 0.0), threshold, self.cfg)
        if why:
            return "no_gesture", 0.0, full, {**tm, "rejected": why}
        # The kiosk ignores answers under its MIN_CONFIDENCE (0.8). A sign the hand's shape confirms is
        # sent at full confidence, so a held palm or fist does not flicker out when the model's own
        # probability wanders around 0.8, or when a landmark rule (open hand, OK sign, palm or four)
        # chose the answer and the model's probability belongs to a different guess.
        full_conf = (self.cfg.get("rejection") or {}).get("confirmed_confidence")
        if full_conf and shape_confirms(answer, lm_crop, self.cfg):
            conf = max(conf, float(full_conf))
        return answer, conf, full, tm


class Rejector:
    """'None of these' check. A hand whose 128 CNN features are far from every training hand is
    not one of the gestures (an in-between pose, the other hand if never trained, an unknown sign).
    Distance = mean distance to the k nearest training hands, on standardised features. The limit is
    the given percentile of the same distance for real validation hands, so about (100 - percentile)%
    of real gesture frames are rejected; the kiosk's 5-frame vote and hold timers absorb those."""

    def __init__(self, mean, scale, reference, neighbours, threshold):
        self.mean, self.scale = np.asarray(mean, np.float32), np.asarray(scale, np.float32)
        self.reference = np.asarray(reference, np.float32)
        self.ref_sq = (self.reference ** 2).sum(1)
        self.neighbours, self.threshold = int(neighbours), float(threshold)

    @classmethod
    def fit(cls, train_X, val_X, neighbours=5, percentile=99):
        mean, scale = train_X.mean(0), train_X.std(0) + 1e-6
        rej = cls(mean, scale, (train_X - mean) / scale, neighbours, 0.0)
        rej.threshold = float(np.percentile(rej.distance(val_X), percentile))
        return rej

    def distance(self, X) -> np.ndarray:
        Z = (np.asarray(X, np.float32) - self.mean) / self.scale
        d = np.sqrt(np.maximum((Z ** 2).sum(1)[:, None] + self.ref_sq[None] - 2 * Z @ self.reference.T, 0))
        k = min(self.neighbours, d.shape[1])
        return np.partition(d, k - 1, axis=1)[:, :k].mean(1)

    def is_far(self, X) -> np.ndarray:
        return self.distance(X) > self.threshold

    def save(self, path: Path) -> None:
        np.savez_compressed(path, mean=self.mean, scale=self.scale, reference=self.reference,
                            neighbours=self.neighbours, threshold=self.threshold)

    @classmethod
    def load(cls, path: Path) -> "Rejector":
        z = np.load(path)
        return cls(z["mean"], z["scale"], z["reference"], z["neighbours"], z["threshold"])


def thumb_direction_ok(label: str, lm, cfg: dict) -> bool:
    """Thumbs up / down only count when the thumb (knuckle to tip) points within
    rejection.thumb_max_tilt_deg of straight up / down (one limit, or one per sign). Sideways is neither."""
    r = cfg.get("rejection") or {}
    want = (r.get("thumb_classes") or {}).get(label)
    if not want:
        return True
    v = np.asarray(lm)[4, :2] - np.asarray(lm)[2, :2]
    angle = np.degrees(np.arctan2(-v[1], v[0]))               # 90 = up, -90 = down (image y points down)
    tilt = abs(angle - (90 if want == "up" else -90)) % 360
    limit = r["thumb_max_tilt_deg"]                            # one number, or one per sign
    return bool(min(tilt, 360 - tilt) <= (limit[label] if isinstance(limit, dict) else limit))


def live_checks(label: str, lm, distance: float, threshold, cfg: dict) -> tuple[str, str]:
    """The model's answer after the landmark checks, as (answer, why rejected or ''). Used live and by step 5.

    1. ok_sign: thumb tip on the index tip with the other three fingers straight is three.
    2. open_hand: all four fingers straight is palm or four, whatever else the model read.
       number_shape: index straight with the rest folded is one; index and middle straight is two
       (thumb tucked in both).
    3. Unlike training (Rejector): rejected, unless the landmarks alone show the sign (shape_confirms).
    4. Thumb sideways, fingers not matching the answer: rejected.
    5. palm_or_four: the thumb decides palm or four."""
    label = number_shape(open_hand(ok_sign(label, lm, cfg), lm, cfg), lm, cfg)
    if threshold is not None and distance > threshold and not shape_confirms(label, lm, cfg):
        return "no_gesture", "unlike training"
    if not thumb_direction_ok(label, lm, cfg):              # thumb sideways: between up and down
        return "no_gesture", "thumb sideways"
    if not fingers_match(label, lm, cfg):                   # e.g. L read as one, a relaxed hand read as a number
        return "no_gesture", "fingers do not match"
    return palm_or_four(label, lm, cfg), ""                 # thumb open = palm, folded = four


def ok_sign(label: str, lm, cfg: dict) -> str:
    """'three' for the OK-sign three (three_v5): middle, ring and little finger straight and the thumb tip
    within finger_check.thumb_touch_at palm widths of the index tip, whatever the model read
    (finger_check.ok_sign). The OK-sign photos show one hand at one angle, so the other hand or a
    tilted hand was read as thumbs up / down or not at all. No other sign has this shape: with those
    three fingers straight, training palms and fours keep the thumb at least 0.82 palm widths away."""
    rule = cfg.get("finger_check") or {}
    if not rule.get("ok_sign"):
        return label
    fingers, thumb = finger_states(lm, rule)
    return "three" if fingers[1:] == "111" and thumb["touch"] else label


def open_hand(label: str, lm, cfg: dict) -> str:
    """'palm' when all four fingers are straight and the thumb is not on the index tip, and the model said
    one of finger_check.open_hand_from; otherwise the model's answer. The training palms mostly have the
    fingers together, so a palm spread wide was read as three or four, or not at all (spread 20 degrees
    more per gap: 27% read). palm_or_four then makes it four if the thumb is folded."""
    rule = cfg.get("finger_check") or {}
    if label not in rule.get("open_hand_from", []):
        return label
    fingers, thumb = finger_states(lm, rule)
    return "palm" if fingers == "1111" and not thumb["touch"] else label


def number_shape(label: str, lm, cfg: dict) -> str:
    """'one' or 'two' when the fingers show that number's finger_check pattern (one: index straight, the
    rest folded; two: index and middle straight; thumb tucked in both) and the model said one of the signs
    listed for it in finger_check.number_from; otherwise the model's answer. Seen from the back of the hand
    the CNN gets knuckles and nails, not the palm it was trained on, and read a 1 or a 2 as another sign.
    In the training hands the one shape is 979 of 1,000 ones and 3 of 7,000 others (all thumbs down, which
    is never changed); the two shape is 994 of 1,000 twos and 1 of 7,000 others."""
    rule = cfg.get("finger_check") or {}
    for sign, sources in (rule.get("number_from") or {}).items():
        if label in sources and fingers_match(sign, lm, cfg):
            return sign
    return label


def thumb_lead(lm, direction: str) -> float:
    """How far the thumb tip sticks out above (up) or below (down) every finger joint, in palm lengths."""
    p = np.asarray(lm, np.float32)[:, :2]
    beyond = p[5:, 1].min() - p[4, 1] if direction == "up" else p[4, 1] - p[5:, 1].max()
    return float(beyond) / max(float(np.linalg.norm(p[9] - p[0])), 1e-6)


def shape_confirms(label: str, lm, cfg: dict) -> bool:
    """True when the landmarks alone clearly show this sign, so 'unlike training' is overruled
    (rejection.confirm_by_shape). A sign held at a new angle or with the fingers spread wider has CNN
    features unlike every training hand although the hand plainly makes it.
    Numbers, palm, fist: the finger check passes. Thumb signs in confirm_thumb_signs: the thumb points
    within thumb_max_tilt_deg of up / down and sticks out at least thumb_confirm_lead palm lengths beyond
    the folded fingers (training thumbs: 0.47 and more; fists: under 0.1). Thumbs up is left out: a few
    thumbs downs with a hidden thumb have landmarks pointing up, and a wrong 'confirm' is worse than none."""
    r = cfg.get("rejection") or {}
    if not r.get("confirm_by_shape"):
        return False
    direction = (r.get("thumb_classes") or {}).get(label)
    if direction:
        return (label in r.get("confirm_thumb_signs", []) and thumb_direction_ok(label, lm, cfg)
                and thumb_lead(lm, direction) >= r["thumb_confirm_lead"])
    return label in (cfg.get("finger_check") or {}).get("patterns", {}) and fingers_match(label, lm, cfg)


def palm_or_four(label: str, lm, cfg: dict) -> str:
    """Palm (5) and four differ only by the thumb: open (palm) or folded into the hand (four).
    The CNN mixes them up, so the thumb decides: how far its tip is from the little-finger knuckle,
    in palm widths (index to little-finger knuckle). Folded across the palm it is close (training
    fours: median 0.7); open, even pressed against the index finger, it is far (palms: 1.3 and up).
    Finger gaps, hand size and left or right hand do not change this distance."""
    rule = cfg.get("palm_or_four")
    if not rule or label not in ("palm", "four"):
        return label
    return "palm" if thumb_reach(lm) >= rule["thumb_reach"] else "four"


def thumb_reach(lm) -> float:
    """Thumb tip to little-finger knuckle, in palm widths (index to little-finger knuckle)."""
    p = np.asarray(lm, np.float32)[:, :2]
    return float(np.linalg.norm(p[4] - p[17])) / max(float(np.linalg.norm(p[5] - p[17])), 1e-6)


FINGER_JOINTS = [(8, 6), (12, 10), (16, 14), (20, 18)]   # (tip, middle joint) of index, middle, ring, little


def fingers_match(label: str, lm, cfg: dict) -> bool:
    """True when the fingers agree with the model's answer (finger_check in config.yaml).
    The model always names one of its gestures, so an L (thumb out, index up) or a relaxed, half-bent
    hand came out as "one". Each finger is open, folded or unclear (?) by how much further its tip is
    from the wrist than its middle joint; the thumb is in, out or touching the index tip. Only distance
    ratios are used, so hand size, rotation and left or right hand do not change the answer."""
    rule = cfg.get("finger_check")
    patterns = (rule or {}).get("patterns", {}).get(label)
    if not patterns:
        return True
    fingers, thumb = finger_states(lm, rule)
    return any(thumb[want] and all(w in (".", f) for w, f in zip(shape, fingers))
               for shape, want in (pat.split() for pat in patterns))


def finger_states(lm, rule: dict):
    """('1000', thumb) for index, middle, ring, little: 1 open, 0 folded, ? unclear; thumb says which of
    in / out / touch / any hold. Used by fingers_match and written to the server log (gesture_server.py --log)."""
    p = np.asarray(lm, np.float32)[:, :2]
    dist = lambda a, b: float(np.linalg.norm(p[a] - p[b]))  # noqa: E731
    ratios = [dist(0, tip) / max(dist(0, mid), 1e-6) for tip, mid in FINGER_JOINTS]
    fingers = "".join("1" if r >= rule["open_at"] else "0" if r <= rule["folded_at"] else "?" for r in ratios)
    palm = max(dist(5, 17), 1e-6)
    out = dist(4, 17) / palm >= rule["thumb_out_at"]
    return fingers, {"any": True, "in": not out, "out": out, "touch": dist(4, 8) / palm <= rule["thumb_touch_at"]}


def full_proba(model, X, n) -> np.ndarray:
    """Probabilities for all n classes; a class the tree never saw in training gets 0."""
    out = np.zeros((len(X), n), np.float32)
    out[:, model.classes_.astype(int)] = model.predict_proba(X)
    return out


# --------------------------------------------------------------------------- decision tree
def tune_decision_tree(X, y, groups, cfg: dict, grid: dict | None = None):
    """Grid search with user-grouped, stratified cross-validation.

    Grouping by user stops the search from rewarding trees that memorise a
    person's hand instead of the gesture (risk table: cross-validation and
    hyperparameter tuning instead of a single run).
    """
    from sklearn.model_selection import GridSearchCV, StratifiedGroupKFold
    from sklearn.tree import DecisionTreeClassifier

    d = cfg["decision_tree"]
    cv = StratifiedGroupKFold(n_splits=d["cv_folds"], shuffle=True, random_state=cfg["seed"])
    search = GridSearchCV(DecisionTreeClassifier(random_state=cfg["seed"], class_weight="balanced"),
                          grid or d["grid"], scoring=d["scoring"], cv=cv, n_jobs=-1,
                          refit=True, return_train_score=True)
    search.fit(X, y, groups=groups)
    return search


def tune_random_forest(X, y, groups, cfg: dict):
    """Random forest of Decision Trees, tuned exactly like the single tree: grid search with
    user-grouped, stratified cross-validation and the same scoring (config.yaml: random_forest).
    n_jobs=1 inside the forest keeps a one-hand prediction single-threaded and fast at the kiosk."""
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.model_selection import GridSearchCV, StratifiedGroupKFold

    d = cfg["random_forest"]
    cv = StratifiedGroupKFold(n_splits=d["cv_folds"], shuffle=True, random_state=cfg["seed"])
    search = GridSearchCV(RandomForestClassifier(random_state=cfg["seed"], class_weight="balanced", n_jobs=1),
                          d["grid"], scoring=d["scoring"], cv=cv, n_jobs=-1, refit=True, return_train_score=True)
    search.fit(X, y, groups=groups)
    return search


def classification_summary(y_true, y_pred, labels: list[str], label_ids=None) -> dict:
    """Accuracy plus macro precision / recall / F1 (macro over label_ids, default all classes)."""
    from sklearn.metrics import accuracy_score, precision_recall_fscore_support
    ids = list(range(len(labels))) if label_ids is None else list(label_ids)
    p, r, f, _ = precision_recall_fscore_support(y_true, y_pred, labels=ids,
                                                 average="macro", zero_division=0)
    return {"accuracy": float(accuracy_score(y_true, y_pred)), "precision_macro": float(p),
            "recall_macro": float(r), "f1_macro": float(f)}


# --------------------------------------------------------------------------- figures
def pyplot():
    """matplotlib.pyplot with the file-only backend (no window needed)."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    return plt


def contact_sheet(images_bgr: list[np.ndarray], captions: list[str], cols: int = 8, cell: int = 128) -> np.ndarray:
    rows = max(1, int(np.ceil(len(images_bgr) / cols)))
    sheet = np.full((rows * (cell + 18), cols * cell, 3), 255, np.uint8)
    for i, (img, cap) in enumerate(zip(images_bgr, captions)):
        r, c = divmod(i, cols)
        y, x = r * (cell + 18), c * cell
        sheet[y:y + cell, x:x + cell] = cv2.resize(img, (cell, cell))
        cv2.putText(sheet, cap[:22], (x + 2, y + cell + 13), cv2.FONT_HERSHEY_SIMPLEX, 0.36, (30, 30, 30), 1, cv2.LINE_AA)
    return sheet


def plot_confusion(cm: np.ndarray, labels: list[str], title: str, path: Path, normalize: bool = True) -> None:
    plt = pyplot()
    data = cm.astype(float)
    if normalize:
        data = data / np.maximum(data.sum(axis=1, keepdims=True), 1)
    fig, ax = plt.subplots(figsize=(1.1 * len(labels) + 2.5, 1.0 * len(labels) + 2))
    im = ax.imshow(data, cmap="Blues", vmin=0, vmax=1 if normalize else None)
    ax.set_xticks(range(len(labels)), labels, rotation=35, ha="right")
    ax.set_yticks(range(len(labels)), labels)
    ax.set_xlabel("Predicted")
    ax.set_ylabel("True")
    ax.set_title(title)
    for i in range(len(labels)):
        for j in range(len(labels)):
            txt = f"{data[i, j]:.2f}" if normalize else f"{int(cm[i, j])}"
            ax.text(j, i, txt, ha="center", va="center", fontsize=8,
                    color="white" if data[i, j] > (0.6 if normalize else data.max() * 0.6) else "black")
    fig.colorbar(im, ax=ax, fraction=0.046)
    fig.tight_layout()
    fig.savefig(path, dpi=160)
    plt.close(fig)
