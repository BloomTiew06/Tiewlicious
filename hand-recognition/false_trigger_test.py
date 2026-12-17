"""False trigger test (Section 3.5.3; Table 3.9 target: 5% or less with no gesture shown).

The dataset has no "no gesture" class, so step 5 cannot measure false triggers and
reports them as n/a. This script measures them in two ways. Run either or both.

1. Still photos of hands that are NOT kiosk commands
       python false_trigger_test.py --images data/negatives
   Put any photos of hands that are not one of the eight gestures in data/negatives
   (subfolders are fine): relaxed hands, hands holding a phone or a card, waving,
   pointing at the screen, other sign-language letters that are not used by the kiosk.
   A photo counts as a false trigger when the live pipeline would pass it to the kiosk:
   MediaPipe finds a hand, the live checks do not answer no_gesture, and the confidence
   is at least the kiosk's MIN_CONFIDENCE (0.8). A single photo has no vote and no hold
   time, so this is the strict, worst-case figure.

2. Live camera, with the kiosk's hold rules
       python false_trigger_test.py --live --seconds 120
   Runs the same pipeline as gesture_server.py (live checks and five-frame vote) on the
   webcam. During the test, move your hands naturally in front of the camera WITHOUT
   making any of the eight gestures: rest them, scratch your face, wave, reach for a card,
   hold a phone. The kiosk's hold rules (kiosk.js and useGestures.js) are replayed on every
   frame, and every action the kiosk would have fired is counted and listed.
   Add --preview to watch the camera and the running count.

Frames are processed in memory and never saved (Section 3.6). Only the labels, confidences
and timings are written to the report.

Outputs
  reports/false_trigger/images.csv, images_summary.json      (option 1)
  reports/false_trigger/live_actions.csv, live_summary.json  (option 2)
"""
from __future__ import annotations

import argparse
import datetime as dt
import time
from collections import Counter
from pathlib import Path

import cv2
import pandas as pd

from common import (GesturePredictor, HandDetector, detect_annotated_hand, kiosk_label, load_config,
                    make_hand_sample, report_dir, save_json)

IMAGE_TYPES = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}

# Copied from gesture-kiosk/src/kiosk.js (CONFIG) and useGestures.js. Keep them in step.
KIOSK = {
    "MIN_CONFIDENCE": 0.8,
    "HOLD_MS": 1000,         # thumbs up, thumbs down, fist, open palm
    "NUMBER_MS": 500,        # number signs
    "FRAME_GAP_MS": 250,     # a hold ends if no matching frame arrives within this gap
    "SAME_AGAIN_MS": 2000,   # the same sign as the last action needs a longer hold
    "REPEAT_MS": 2000,       # thumbs up, thumbs down and open palm fire again while held
}
GESTURES = {"thumbs_up", "thumbs_down", "fist", "open_palm"}
NUMBERS = {"one": 1, "peace": 2, "three": 3, "four": 4}
REPEATS = {"thumbs_up", "thumbs_down", "open_palm"}


class KioskHold:
    """The hold logic of useGestures.js (onFrame), replayed on the server's frame messages."""

    def __init__(self):
        self.token = None
        self.start = self.last = self.fired_at = 0.0
        self.fired = False
        self.last_fired = None

    @staticmethod
    def read(label, conf):
        """readFrame(): one frame -> a token, or None for a weak prediction or a reject label."""
        if label is None or conf < KIOSK["MIN_CONFIDENCE"]:
            return None
        if label in GESTURES:
            return label
        if label in NUMBERS:
            return f"n{NUMBERS[label]}"
        return None

    def hold_time(self, token):
        if token.startswith("n"):
            return KIOSK["NUMBER_MS"]
        return KIOSK["SAME_AGAIN_MS"] if token == self.last_fired else KIOSK["HOLD_MS"]

    def step(self, label, conf, now_ms):
        """Returns the token that fires on this frame, or None."""
        token = self.read(label, conf)
        if token is None:
            return None
        if token != self.token or now_ms - self.last > KIOSK["FRAME_GAP_MS"]:
            self.token, self.start, self.last, self.fired = token, now_ms, now_ms, False
        else:
            self.last = now_ms
        if not self.fired and now_ms - self.start >= self.hold_time(token):
            self.fired, self.fired_at, self.last_fired = True, now_ms, token
            return token
        if self.fired and token in REPEATS and now_ms - self.fired_at >= KIOSK["REPEAT_MS"]:
            self.fired_at = now_ms
            return token
        return None


def image_test(cfg, folder: Path, out: Path):
    files = sorted(p for p in folder.rglob("*") if p.suffix.lower() in IMAGE_TYPES)
    if not files:
        raise SystemExit(f"No photos found in {folder}. Add photos of hands that are not kiosk gestures.")
    detector = HandDetector.from_config(cfg, mode="image", num_hands=2)
    predictor = GesturePredictor(cfg)
    rows = []
    for i, path in enumerate(files, 1):
        img = cv2.imread(str(path))
        if img is None:
            continue
        hand, _, _ = detect_annotated_hand(detector, img, None, cfg)
        label, conf = None, 0.0
        if hand is not None:
            crop, lmc = make_hand_sample(img, hand.landmarks, cfg)
            label, conf = predictor.predict_sample(crop, lmc)[:2]
            label = kiosk_label(cfg, label)
        fired = KioskHold.read(label, conf) is not None
        rows.append({"file": str(path.relative_to(folder)), "hand_found": hand is not None,
                     "label": label or "", "confidence": round(float(conf), 3), "false_trigger": fired})
        if i % 50 == 0:
            print(f"  {i}/{len(files)}")
    detector.close()
    df = pd.DataFrame(rows)
    df.to_csv(out / "images.csv", index=False)
    found = df[df["hand_found"]]
    summary = {
        "created": dt.datetime.now().isoformat(timespec="seconds"), "config_hash": cfg["_hash"],
        "folder": str(folder), "photos": int(len(df)), "hands_found": int(len(found)),
        "false_triggers": int(found["false_trigger"].sum()),
        "false_trigger_rate_of_hands": float(found["false_trigger"].mean()) if len(found) else None,
        "answered_no_gesture_or_below_threshold": int((~found["false_trigger"]).sum()),
        "false_triggers_by_label": found.loc[found["false_trigger"], "label"].value_counts().to_dict(),
        "min_confidence": KIOSK["MIN_CONFIDENCE"],
        "note": "Single photos have no vote and no hold time, so this is the strict, worst-case rate.",
    }
    save_json(summary, out / "images_summary.json")
    rate = summary["false_trigger_rate_of_hands"]
    print(f"\n{summary['photos']} photos, hand found in {summary['hands_found']}.")
    print(f"False triggers: {summary['false_triggers']} "
          f"({rate * 100:.1f}% of hands found)" if rate is not None else "No hands found.")
    print(f"By label: {summary['false_triggers_by_label']}")
    print(f"Saved {out / 'images.csv'} and images_summary.json")


def live_test(cfg, seconds: float, preview: bool, out: Path):
    from gesture_server import Pipeline   # the exact live pipeline: checks + five-frame vote

    pipe = Pipeline(cfg)
    cap = cv2.VideoCapture(cfg["server"]["camera_index"])
    if not cap.isOpened():
        raise SystemExit("Camera could not be opened.")
    hold = KioskHold()
    print(f"Live false trigger test for {seconds:.0f} s. Move your hands naturally WITHOUT making any "
          "kiosk gesture (rest, scratch, wave, hold a phone). Press q in the preview to stop early.")
    for n in (3, 2, 1):
        print(f"  starting in {n}...")
        time.sleep(1)
    t0 = time.monotonic()
    frames = hand_frames = accepted_frames = 0
    actions, labels = [], Counter()
    try:
        while (now := time.monotonic() - t0) < seconds:
            ok, frame = cap.read()
            if not ok:
                continue
            now_ms = now * 1000.0
            msg, info = pipe.process(frame, int(now_ms))
            frames += 1
            hand = msg["hands"][0] if msg["hands"] else None
            label, conf = (hand["label"], hand["confidence"]) if hand else (None, 0.0)
            if hand:
                hand_frames += 1
                labels[label] += 1
                if KioskHold.read(label, conf) is not None:
                    accepted_frames += 1
            fired = hold.step(label, conf, now_ms)
            if fired:
                actions.append({"time_s": round(now, 2), "token": fired, "confidence": conf})
                print(f"  {now:6.1f} s  FALSE TRIGGER: {fired} (confidence {conf:.2f})")
            if preview:
                shown = cv2.flip(frame, 1)
                cv2.putText(shown, f"{seconds - now:4.0f} s left  label: {label or '-'} {conf:.2f}", (10, 25),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 0), 2)
                cv2.putText(shown, f"false triggers: {len(actions)}", (10, 52),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 255), 2)
                cv2.imshow("False trigger test (frames are not saved)", shown)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break
    finally:
        cap.release()
        if preview:
            cv2.destroyAllWindows()
    duration = time.monotonic() - t0
    pd.DataFrame(actions, columns=["time_s", "token", "confidence"]).to_csv(out / "live_actions.csv", index=False)
    summary = {
        "created": dt.datetime.now().isoformat(timespec="seconds"), "config_hash": cfg["_hash"],
        "seconds": round(duration, 1), "frames": frames, "frames_with_hand": hand_frames,
        "frames_accepted_by_kiosk": accepted_frames,
        "accepted_frame_rate_of_hand_frames": accepted_frames / hand_frames if hand_frames else None,
        "false_actions": len(actions), "false_actions_per_minute": len(actions) / (duration / 60) if duration else None,
        "false_actions_by_token": dict(Counter(a["token"] for a in actions)),
        "labels_sent": dict(labels), "kiosk_rules": KIOSK,
    }
    save_json(summary, out / "live_summary.json")
    rate = summary["accepted_frame_rate_of_hand_frames"]
    print(f"\n{duration:.0f} s, {frames} frames, hand in {hand_frames}.")
    if rate is not None:
        print(f"Frames the kiosk would accept as a command: {accepted_frames} ({rate * 100:.1f}% of hand frames)")
    print(f"False actions fired: {len(actions)} ({summary['false_actions_per_minute']:.2f} per minute) "
          f"{summary['false_actions_by_token']}")
    print(f"Saved {out / 'live_actions.csv'} and live_summary.json")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", default="config.yaml")
    ap.add_argument("--images", default=None, help="folder of photos of hands that are not kiosk gestures")
    ap.add_argument("--live", action="store_true", help="live camera test with the kiosk's hold rules")
    ap.add_argument("--seconds", type=float, default=120, help="length of the live test")
    ap.add_argument("--preview", action="store_true", help="show the camera during the live test")
    args = ap.parse_args()
    if not args.images and not args.live:
        ap.error("choose --images FOLDER, --live, or both")
    cfg = load_config(args.config)
    out = report_dir(cfg, "false_trigger")
    if args.images:
        image_test(cfg, Path(args.images), out)
    if args.live:
        live_test(cfg, args.seconds, args.preview, out)


if __name__ == "__main__":
    main()
