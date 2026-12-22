"""Shared code for the training steps (1 to 5) and the live gesture server.

Both prepare a hand in the same way:
photo -> MediaPipe landmarks -> square crop -> background mask -> CNN and tree inputs

Sections: config, MediaPipe, low light, dataset photos, pre-processing,
prediction, live checks, tree training, figures.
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

# Lines between the 21 MediaPipe hand landmarks (0 is the wrist).
HAND_CONNECTIONS = [
    (0, 1), (1, 2), (2, 3), (3, 4),            # thumb
    (0, 5), (5, 6), (6, 7), (7, 8),            # index
    (5, 9), (9, 10), (10, 11), (11, 12),       # middle
    (9, 13), (13, 14), (14, 15), (15, 16),     # ring
    (13, 17), (17, 18), (18, 19), (19, 20),    # little
    (0, 17),
]
PALM_POINTS = [0, 1, 2, 5, 9, 13, 17]                        # landmarks around the palm
LM_COLS = [f"lm{i}_{a}" for i in range(21) for a in "xyz"]   # landmark columns in manifest.csv
IMG_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}

HAND_MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
                  "hand_landmarker/float16/latest/hand_landmarker.task")


# ---------- config ----------
def load_config(path: str | os.PathLike = "config.yaml") -> dict:
    """Read config.yaml. Also stores its folder and a short hash that identifies the settings used."""
    path = Path(path).resolve()
    with open(path, "r", encoding="utf-8") as f:
        cfg = yaml.safe_load(f)
    cfg["_root"] = str(path.parent)
    cfg["_hash"] = hashlib.sha1(path.read_bytes()).hexdigest()[:10]
    return cfg


def cfg_path(cfg: dict, key: str, mkdir: bool = False) -> Path:
    """Full path of a setting under `paths` in config.yaml."""
    value = cfg["paths"].get(key)
    if not value:
        return None
    p = Path(cfg["_root"], value)
    if mkdir:
        p.mkdir(parents=True, exist_ok=True)
    return p


def report_dir(cfg: dict, name: str) -> Path:
    """Folder for one step's reports, created if needed."""
    d = cfg_path(cfg, "reports_dir") / name
    d.mkdir(parents=True, exist_ok=True)
    return d


def class_names(cfg: dict) -> list[str]:
    """The gesture classes, in the order of config.yaml."""
    return list(cfg["classes"])


def source_to_class(cfg: dict) -> dict[str, str]:
    """Map each dataset folder name to its gesture class."""
    mapping = {}
    for kiosk_cls, sources in cfg["classes"].items():
        for s in sources:
            if s in mapping:
                raise ValueError(f"Source label '{s}' is mapped twice in config.yaml")
            mapping[s] = kiosk_cls
    return mapping


def kiosk_label(cfg: dict, model_class: str) -> str:
    """The name the kiosk uses for a class, e.g. palm -> open_palm."""
    return (cfg.get("kiosk_labels") or {}).get(model_class, model_class)


def set_seed(seed: int) -> None:
    """Fix the random seeds so results can be repeated."""
    random.seed(seed)
    np.random.seed(seed)
    os.environ["PYTHONHASHSEED"] = str(seed)


def save_json(obj, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=2, default=_json_default)


def _json_default(o):
    """Convert numpy values and paths so they can be saved as JSON."""
    if isinstance(o, (np.generic, np.ndarray)):
        return o.tolist()
    if isinstance(o, Path):
        return str(o)
    raise TypeError(type(o))


class Progress:
    """Prints progress, speed and time left."""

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


# ---------- MediaPipe ----------
@dataclass
class Hand:
    """One hand found by MediaPipe."""
    landmarks: np.ndarray   # (21, 3): x, y in pixels, z is depth
    handedness: str         # "Left" or "Right"
    score: float            # confidence, 0 to 1

    def bbox(self) -> np.ndarray:
        """Box around the hand: [x0, y0, x1, y1]."""
        xy = self.landmarks[:, :2]
        return np.array([*xy.min(0), *xy.max(0)], dtype=np.float32)


def ensure_hand_model(path: Path) -> Path:
    """Download the MediaPipe hand model the first time it is needed."""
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
    """MediaPipe hand detection.

    mode="image" is for dataset photos. mode="video" is for the webcam and is
    faster, because it tracks the hand between frames.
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
        """Find the hands in a photo or frame. Returns a list of Hand."""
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
    """Move (N, 2) points with a 2x3 matrix."""
    return pts @ M[:, :2].T + M[:, 2]


def square_warp(image, cx, cy, side, out):
    """Cut a square around (cx, cy) and resize it to out x out. Returns (crop, matrix)."""
    s = out / side
    M = np.array([[s, 0, out / 2 - s * cx], [0, s, out / 2 - s * cy]], np.float32)
    crop = cv2.warpAffine(image, M, (out, out), flags=cv2.INTER_LINEAR,
                          borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0))
    return crop, M


def box_iou(a, b) -> float:
    """How much two boxes overlap, from 0 to 1."""
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return float(inter / union) if union > 0 else 0.0


# ---------- low light ----------
def brighten(image, gamma: float):
    """Brighten a photo. A gamma below 1 lifts the dark areas most."""
    lut = np.clip(255 * (np.arange(256) / 255.0) ** gamma, 0, 255).astype(np.uint8)
    return cv2.LUT(image, lut)


def enhance_low_light(image, cfg):
    """Clean and brighten a dark camera frame before MediaPipe sees it.

    Normal and bright frames are not changed. Returns (image, True if changed).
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


# ---------- dataset photos ----------
def detect_whole_image(detector, image, min_side: int = 256, pad_frac: float = 0.25):
    """Find hands in a dataset photo that has no hand box.

    MediaPipe misses hands that touch the edges or are very small, so the photo
    first gets a border and is enlarged. Landmarks are mapped back to the original.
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
    """Find the labelled hand in a dataset photo.

    With a hand box, zoom in on the box and keep the hand that overlaps it most.
    Without one, search the whole photo.
    Returns (Hand or None, time in ms, overlap with the box).
    """
    H, W = image.shape[:2]
    m = cfg["mediapipe"]
    t0 = time.perf_counter()
    if box_norm is None:
        # Retry with wider borders for close-ups, then on a brightened copy for dark photos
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
    for ctx in m["detect_context"]:                # try each zoom level until a hand matches the box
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


# ---------- pre-processing ----------
def make_hand_sample(image_bgr: np.ndarray, landmarks: np.ndarray, cfg: dict):
    """Cut out one hand: a square crop with the background removed.

    Used for both dataset photos and live frames.
    Returns (crop, 21 landmarks in crop pixels).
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
    """Mask of the hand, drawn from its landmarks (1 = hand, 0 = background).

    width: finger thickness, as a share of the palm length.
    grow:  extra margin around the hand; 0 gives a tight mask.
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
    """Black out everything except the hand."""
    m = hand_mask(lm, crop.shape[0])[..., None]
    return np.clip(crop.astype(np.float32) * m, 0, 255).astype(np.uint8)


def normalize_landmarks(lm: np.ndarray) -> np.ndarray:
    """Turn 21 landmarks into 63 numbers, with the wrist at 0 and the hand scaled to size 1.

    The same hand gives the same numbers near or far from the camera.
    """
    p = lm.astype(np.float32) - lm[0:1].astype(np.float32)
    scale = float(np.max(np.linalg.norm(p[:, :2], axis=1)))
    if scale < 1e-6:
        scale = 1.0
    return (p / scale).reshape(-1)


def landmark_features(lms) -> np.ndarray:
    """Normalise many hands: (N, 21, 3) -> (N, 63)."""
    return np.stack([normalize_landmarks(x) for x in lms])


def crop_landmarks(df) -> np.ndarray:
    """Read the landmarks from the manifest table, as (N, 21, 3)."""
    return df[LM_COLS].to_numpy(np.float32).reshape(-1, 21, 3)


def load_crops(paths, base: Path) -> np.ndarray:
    """Load the saved hand crops as RGB images."""
    out = []
    for p in paths:
        img = cv2.imread(str(base / p), cv2.IMREAD_COLOR)
        if img is None:
            raise FileNotFoundError(base / p)
        out.append(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    return np.stack(out)


def colour_free(crop: np.ndarray, lm: np.ndarray, width: float) -> np.ndarray:
    """Turn a crop into a grey hand on black, with the same brightness for everyone.

    This makes the CNN learn the finger shape, not skin tone or lighting.
    """
    m = hand_mask(lm, crop.shape[0], width=width, grow=0) > 0.99
    g = cv2.cvtColor(crop, cv2.COLOR_RGB2GRAY).astype(np.float32)
    if m.any():
        g = (g - g[m].mean()) / max(float(g[m].std()), 1.0) * 40.0 + 128.0
    g = np.where(m, np.clip(g, 0, 255), 0).astype(np.uint8)
    return np.repeat(g[..., None], 3, axis=2)


def cnn_images(crops: np.ndarray, lms: np.ndarray, cfg: dict) -> np.ndarray:
    """The crops as the CNN sees them, in training, testing and live use."""
    p = cfg["preprocess"]
    if not p.get("colour_free"):
        return crops
    return np.stack([colour_free(c, lm, p.get("hand_width", 0.18)) for c, lm in zip(crops, lms)])


def model_inputs(images_rgb_uint8, lm_feats) -> dict:
    """The two CNN inputs: the hand crop and the 63 landmark values."""
    return {"image": images_rgb_uint8.astype(np.float32) / 255.0, "landmarks": lm_feats.astype(np.float32)}


# ---------- prediction ----------
class GesturePredictor:
    """Names the gesture: CNN features -> tree classifier -> live checks.

    `classifier` in config.yaml picks the random forest or the single Decision Tree.
    """

    def __init__(self, cfg: dict):
        import joblib
        import keras

        models = cfg_path(cfg, "models_dir")
        meta = json.loads((models / "labels.json").read_text())
        self.labels = meta["classes"]
        self.extractor = keras.models.load_model(models / "feature_extractor.keras", compile=False)
        self.classifier = cfg.get("classifier", "decision_tree")
        self.tree = joblib.load(models / f"{self.classifier}.joblib")
        self.cfg = cfg
        ref = models / "rejection.npz"
        self.rejector = Rejector.load(ref) if cfg.get("rejection") and ref.exists() else None

    def embed(self, crops_rgb: np.ndarray, lms: np.ndarray) -> np.ndarray:
        """Run the CNN: hand crops and landmarks -> 128 features per hand."""
        x = model_inputs(cnn_images(crops_rgb, lms, self.cfg), landmark_features(lms))
        return np.asarray(self.extractor(x, training=False))

    def predict_sample(self, crop_bgr: np.ndarray, lm_crop: np.ndarray):
        """Name one hand. Returns (label, confidence, all probabilities, timings)."""
        t0 = time.perf_counter()
        emb = self.embed(cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)[None], lm_crop[None])
        t1 = time.perf_counter()
        full = full_proba(self.tree, emb, len(self.labels))[0]
        t2 = time.perf_counter()
        k = int(np.argmax(full))
        label, conf = self.labels[k], float(full[k])
        tm = {"cnn_ms": (t1 - t0) * 1e3, "tree_ms": (t2 - t1) * 1e3}
        # The tree always picks one of its classes, so the live checks decide if it is really a gesture
        threshold = None
        if self.rejector is not None:
            tm["distance"], threshold = float(self.rejector.distance(emb)[0]), self.rejector.threshold
        answer, why = live_checks(label, lm_crop, tm.get("distance", 0.0), threshold, self.cfg)
        if why:
            return "no_gesture", 0.0, full, {**tm, "rejected": why}
        # A sign confirmed by the finger shape gets full confidence, so a held sign does not
        # flicker around the kiosk's 0.8 limit
        full_conf = (self.cfg.get("rejection") or {}).get("confirmed_confidence")
        if full_conf and shape_confirms(answer, lm_crop, self.cfg):
            conf = max(conf, float(full_conf))
        return answer, conf, full, tm


class Rejector:
    """Detects hands that are unlike anything in training.

    It measures the distance to the nearest training hands, using the CNN features.
    A hand beyond the threshold is treated as "none of the gestures".
    """

    def __init__(self, mean, scale, reference, neighbours, threshold):
        self.mean, self.scale = np.asarray(mean, np.float32), np.asarray(scale, np.float32)
        self.reference = np.asarray(reference, np.float32)
        self.ref_sq = (self.reference ** 2).sum(1)
        self.neighbours, self.threshold = int(neighbours), float(threshold)

    @classmethod
    def fit(cls, train_X, val_X, neighbours=5, percentile=99):
        """Store the training hands and set the threshold from the validation hands."""
        mean, scale = train_X.mean(0), train_X.std(0) + 1e-6
        rej = cls(mean, scale, (train_X - mean) / scale, neighbours, 0.0)
        rej.threshold = float(np.percentile(rej.distance(val_X), percentile))
        return rej

    def distance(self, X) -> np.ndarray:
        """Mean distance from each hand to its nearest training hands."""
        Z = (np.asarray(X, np.float32) - self.mean) / self.scale
        d = np.sqrt(np.maximum((Z ** 2).sum(1)[:, None] + self.ref_sq[None] - 2 * Z @ self.reference.T, 0))
        k = min(self.neighbours, d.shape[1])
        return np.partition(d, k - 1, axis=1)[:, :k].mean(1)

    def is_far(self, X) -> np.ndarray:
        """True for hands beyond the threshold."""
        return self.distance(X) > self.threshold

    def save(self, path: Path) -> None:
        np.savez_compressed(path, mean=self.mean, scale=self.scale, reference=self.reference,
                            neighbours=self.neighbours, threshold=self.threshold)

    @classmethod
    def load(cls, path: Path) -> "Rejector":
        z = np.load(path)
        return cls(z["mean"], z["scale"], z["reference"], z["neighbours"], z["threshold"])


# ---------- live checks ----------
# Rules on the 21 landmarks that correct or reject the model's answer.
# Their settings are under rejection, palm_or_four and finger_check in config.yaml.

def thumb_direction_ok(label: str, lm, cfg: dict) -> bool:
    """True if a thumbs up / down points close enough to straight up / down."""
    r = cfg.get("rejection") or {}
    want = (r.get("thumb_classes") or {}).get(label)
    if not want:
        return True
    v = np.asarray(lm)[4, :2] - np.asarray(lm)[2, :2]
    angle = np.degrees(np.arctan2(-v[1], v[0]))               # 90 = up, -90 = down
    tilt = abs(angle - (90 if want == "up" else -90)) % 360
    limit = r["thumb_max_tilt_deg"]                            # one limit, or one per sign
    return bool(min(tilt, 360 - tilt) <= (limit[label] if isinstance(limit, dict) else limit))


def live_checks(label: str, lm, distance: float, threshold, cfg: dict) -> tuple[str, str]:
    """Check the model's answer against the hand's landmarks.

    1. Correct the answer when the finger shape is clear (three, open hand, one, two).
    2. Reject a hand that is unlike training, unless its shape clearly shows the sign.
    3. Reject a sideways thumb.
    4. Reject fingers that do not match the answer.
    5. Use the thumb to decide between palm and four.

    Returns (answer, reason if rejected or "").
    """
    label = number_shape(open_hand(ok_sign(label, lm, cfg), lm, cfg), lm, cfg)
    if threshold is not None and distance > threshold and not shape_confirms(label, lm, cfg):
        return "no_gesture", "unlike training"
    if not thumb_direction_ok(label, lm, cfg):
        return "no_gesture", "thumb sideways"
    if not fingers_match(label, lm, cfg):
        return "no_gesture", "fingers do not match"
    return palm_or_four(label, lm, cfg), ""


def ok_sign(label: str, lm, cfg: dict) -> str:
    """Thumb touching the index finger with the other three fingers straight is always "three"."""
    rule = cfg.get("finger_check") or {}
    if not rule.get("ok_sign"):
        return label
    fingers, thumb = finger_states(lm, rule)
    return "three" if fingers[1:] == "111" and thumb["touch"] else label


def open_hand(label: str, lm, cfg: dict) -> str:
    """Four straight fingers is "palm" (palm_or_four then checks if it is a four)."""
    rule = cfg.get("finger_check") or {}
    if label not in rule.get("open_hand_from", []):
        return label
    fingers, thumb = finger_states(lm, rule)
    return "palm" if fingers == "1111" and not thumb["touch"] else label


def number_shape(label: str, lm, cfg: dict) -> str:
    """Correct the answer to "one" or "two" when the fingers clearly show it.

    Helps when the back of the hand faces the camera, which the CNN reads less well.
    """
    rule = cfg.get("finger_check") or {}
    for sign, sources in (rule.get("number_from") or {}).items():
        if label in sources and fingers_match(sign, lm, cfg):
            return sign
    return label


def thumb_lead(lm, direction: str) -> float:
    """How far the thumb sticks out past the fingers, in palm lengths."""
    p = np.asarray(lm, np.float32)[:, :2]
    beyond = p[5:, 1].min() - p[4, 1] if direction == "up" else p[4, 1] - p[5:, 1].max()
    return float(beyond) / max(float(np.linalg.norm(p[9] - p[0])), 1e-6)


def shape_confirms(label: str, lm, cfg: dict) -> bool:
    """True if the landmarks alone clearly show this sign.

    Keeps a correct sign that looks unlike training, such as one held at a new angle.
    Thumbs up is left out in config.yaml, because some thumbs downs can look like it.
    """
    r = cfg.get("rejection") or {}
    if not r.get("confirm_by_shape"):
        return False
    direction = (r.get("thumb_classes") or {}).get(label)
    if direction:
        return (label in r.get("confirm_thumb_signs", []) and thumb_direction_ok(label, lm, cfg)
                and thumb_lead(lm, direction) >= r["thumb_confirm_lead"])
    return label in (cfg.get("finger_check") or {}).get("patterns", {}) and fingers_match(label, lm, cfg)


def palm_or_four(label: str, lm, cfg: dict) -> str:
    """Decide palm or four by the thumb: open is palm, folded in is four."""
    rule = cfg.get("palm_or_four")
    if not rule or label not in ("palm", "four"):
        return label
    return "palm" if thumb_reach(lm) >= rule["thumb_reach"] else "four"


def thumb_reach(lm) -> float:
    """Distance from the thumb tip to the little-finger knuckle, in palm widths."""
    p = np.asarray(lm, np.float32)[:, :2]
    return float(np.linalg.norm(p[4] - p[17])) / max(float(np.linalg.norm(p[5] - p[17])), 1e-6)


# (tip, middle joint) of the index, middle, ring and little finger
FINGER_JOINTS = [(8, 6), (12, 10), (16, 14), (20, 18)]


def fingers_match(label: str, lm, cfg: dict) -> bool:
    """True if the open and folded fingers fit the answer (`patterns` in config.yaml)."""
    rule = cfg.get("finger_check")
    patterns = (rule or {}).get("patterns", {}).get(label)
    if not patterns:
        return True
    fingers, thumb = finger_states(lm, rule)
    return any(thumb[want] and all(w in (".", f) for w, f in zip(shape, fingers))
               for shape, want in (pat.split() for pat in patterns))


def finger_states(lm, rule: dict):
    """Read which fingers are open.

    Returns the index, middle, ring and little finger as text (1 open, 0 folded,
    ? unclear), e.g. "1100", and the state of the thumb (in, out, touch).
    """
    p = np.asarray(lm, np.float32)[:, :2]
    dist = lambda a, b: float(np.linalg.norm(p[a] - p[b]))  # noqa: E731
    # A finger is open when its tip is further from the wrist than its middle joint
    ratios = [dist(0, tip) / max(dist(0, mid), 1e-6) for tip, mid in FINGER_JOINTS]
    fingers = "".join("1" if r >= rule["open_at"] else "0" if r <= rule["folded_at"] else "?" for r in ratios)
    palm = max(dist(5, 17), 1e-6)
    out = dist(4, 17) / palm >= rule["thumb_out_at"]
    return fingers, {"any": True, "in": not out, "out": out, "touch": dist(4, 8) / palm <= rule["thumb_touch_at"]}


def full_proba(model, X, n) -> np.ndarray:
    """Probabilities for all n classes (0 for a class the tree never saw)."""
    out = np.zeros((len(X), n), np.float32)
    out[:, model.classes_.astype(int)] = model.predict_proba(X)
    return out


# ---------- tree training ----------
def tune_decision_tree(X, y, groups, cfg: dict, grid: dict | None = None):
    """Find the best Decision Tree settings with cross-validation.

    Images from the same group stay together, so near-identical photos cannot
    make a setting look better than it is.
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
    """Find the best random forest settings, in the same way as the single tree."""
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.model_selection import GridSearchCV, StratifiedGroupKFold

    d = cfg["random_forest"]
    cv = StratifiedGroupKFold(n_splits=d["cv_folds"], shuffle=True, random_state=cfg["seed"])
    search = GridSearchCV(RandomForestClassifier(random_state=cfg["seed"], class_weight="balanced", n_jobs=1),
                          d["grid"], scoring=d["scoring"], cv=cv, n_jobs=-1, refit=True, return_train_score=True)
    search.fit(X, y, groups=groups)
    return search


def classification_summary(y_true, y_pred, labels: list[str], label_ids=None) -> dict:
    """Accuracy, and the average precision, recall and F1 over the classes."""
    from sklearn.metrics import accuracy_score, precision_recall_fscore_support
    ids = list(range(len(labels))) if label_ids is None else list(label_ids)
    p, r, f, _ = precision_recall_fscore_support(y_true, y_pred, labels=ids,
                                                 average="macro", zero_division=0)
    return {"accuracy": float(accuracy_score(y_true, y_pred)), "precision_macro": float(p),
            "recall_macro": float(r), "f1_macro": float(f)}


# ---------- figures ----------
def pyplot():
    """matplotlib set up to save figures without opening a window."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    return plt


def contact_sheet(images_bgr: list[np.ndarray], captions: list[str], cols: int = 8, cell: int = 128) -> np.ndarray:
    """One image showing many crops in a grid, for checking them by eye."""
    rows = max(1, int(np.ceil(len(images_bgr) / cols)))
    sheet = np.full((rows * (cell + 18), cols * cell, 3), 255, np.uint8)
    for i, (img, cap) in enumerate(zip(images_bgr, captions)):
        r, c = divmod(i, cols)
        y, x = r * (cell + 18), c * cell
        sheet[y:y + cell, x:x + cell] = cv2.resize(img, (cell, cell))
        cv2.putText(sheet, cap[:22], (x + 2, y + cell + 13), cv2.FONT_HERSHEY_SIMPLEX, 0.36, (30, 30, 30), 1, cv2.LINE_AA)
    return sheet


def plot_confusion(cm: np.ndarray, labels: list[str], title: str, path: Path, normalize: bool = True) -> None:
    """Save a confusion matrix as an image."""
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
