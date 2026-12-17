"""Real-time gesture pipeline for the Tiewlicious kiosk (Section 3.2, Figure 2; Table 6).

  RGB camera -> MediaPipe -> crop + landmarks -> CNN features -> tree classifier
  (random forest or single Decision Tree, chosen by `classifier` in config.yaml)
  -> gesture message -> React kiosk (useGestures.js: hold timers, number highlight,
     shared action mapping, inactivity timer, screens)

The React kiosk owns the session: consent, gesture guide, the inactivity timer,
the Activate Gesture button and the mapping from gesture to kiosk action. This
server only recognises hands and controls the camera.

Camera control (Sections 3.2 and 3.6)
  The camera starts OFF. It opens only when the kiosk sends
      {"type": "camera", "on": true}     after consent or Activate Gesture
  and it is released on
      {"type": "camera", "on": false}    at the inactivity timeout, cancel or end of order
  It is also released if the kiosk page closes or crashes while it is on.
  The server answers with the same message so the kiosk shows the real state.
  Frames stay in memory and are never saved.

Messages to the kiosk (the contract in useGestures.js)
  {"type": "frame", "hands": [{"label": "three", "confidence": 0.93, "box": [x, y, w, h]}]}
  {"type": "frame", "hands": []}                         no hand in view
  {"type": "preview", "jpeg": "<base64 JPEG, about 320 x 240>"}   camera picture for the bottom dock
  Labels: thumbs_up, thumbs_down, fist, open_palm, one, peace, three, four, no_gesture.
  box is the hand's position in the camera picture, each value from 0 to 1, not mirrored
  (the kiosk mirrors the picture itself).

Run:   python gesture_server.py                         normal use with the kiosk
       python gesture_server.py --camera-on --preview   test without the kiosk, with a preview window
       python gesture_server.py --camera-on --preview --mediapipe-only
                                                        MediaPipe alone, before any model is trained
                                                        (Section 3.5 stage 1 tested on its own)
       python gesture_server.py --log reports/live_latency.csv   also save per-frame timings (Table 9)
       python gesture_server.py --camera-on --preview --log reports/live_debug.csv --snap reports/live_debug
                                                                 why a gesture fails: per-frame reading and
                                                                 a hand photo every 0.5 s (hand only, kept local)
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import csv
import json
import threading
import time
from collections import Counter, deque
from pathlib import Path

import cv2
import numpy as np

from common import (HAND_CONNECTIONS, GesturePredictor, HandDetector, enhance_low_light, finger_states, kiosk_label,
                    load_config, thumb_reach,
                    make_hand_sample)


class Smoother:
    """Majority vote over the last few frames. The kiosk resets a 0.5 s number hold
    or a 1 s thumbs hold when a frame is missing or different, so one misread frame
    would otherwise restart the hold (Table 9: weak detections rejected)."""

    def __init__(self, n: int):
        self.buf = deque(maxlen=n)

    def reset(self):
        self.buf.clear()

    def __call__(self, label: str, conf: float):
        self.buf.append((label, conf))
        top, k = Counter(l for l, _ in self.buf).most_common(1)[0]
        if k * 2 <= len(self.buf):
            return "no_gesture", 0.0
        return top, float(np.mean([c for l, c in self.buf if l == top]))


def hand_box(landmarks: np.ndarray, w: int, h: int) -> list[float]:
    """[x, y, width, height] of the hand in the camera picture, 0 to 1, with a small margin."""
    x0, y0 = (float(v) for v in landmarks[:, :2].min(0))   # plain floats so the message can be sent as JSON
    x1, y1 = (float(v) for v in landmarks[:, :2].max(0))
    m = 0.15 * max(x1 - x0, y1 - y0)
    x0, y0 = max(0.0, x0 - m), max(0.0, y0 - m)
    x1, y1 = min(float(w), x1 + m), min(float(h), y1 + m)
    return [round(x0 / w, 3), round(y0 / h, 3), round((x1 - x0) / w, 3), round((y1 - y0) / h, 3)]


class Pipeline:
    def __init__(self, cfg, detector=None, predictor=None, mediapipe_only=False):
        self.cfg = cfg
        self.mediapipe_only = mediapipe_only
        self.detector = detector or HandDetector.from_config(cfg, mode="video", num_hands=1)  # single user (Section 1.5)
        self.predictor = None if mediapipe_only else (predictor or GesturePredictor(cfg))
        self.smooth = Smoother(cfg["server"]["smoothing_frames"])

    def reset(self):
        self.smooth.reset()

    def process(self, frame_bgr, ts_ms: int):
        """Returns (frame message, info) for one camera frame."""
        h, w = frame_bgr.shape[:2]
        t0 = time.perf_counter()
        frame_bgr, dark = enhance_low_light(frame_bgr, self.cfg)     # dim room: denoise and brighten first
        hands = self.detector.detect(frame_bgr, timestamp_ms=ts_ms)
        info = {"mp_ms": (time.perf_counter() - t0) * 1e3, "cnn_ms": 0.0, "tree_ms": 0.0, "low_light": dark,
                "hand": False, "label": None, "conf": 0.0, "landmarks": None, "crop": None}

        def done(found):
            info["total_ms"] = (time.perf_counter() - t0) * 1e3
            return {"type": "frame", "hands": found}, info

        if not hands:
            self.reset()
            return done([])
        hand = max(hands, key=lambda hd: hd.score)
        box = hand_box(hand.landmarks, w, h)
        crop, lmc = make_hand_sample(frame_bgr, hand.landmarks, self.cfg)
        info.update(hand=True, landmarks=hand.landmarks, crop=crop)
        if self.mediapipe_only:
            # Stage 1 check: the kiosk shows "Hand seen" and the box; "hand" is not a gesture label, so nothing fires
            info["conf"] = hand.score
            return done([{"label": "hand", "confidence": round(hand.score, 3), "box": box}])
        raw, conf, full, tm = self.predictor.predict_sample(crop, lmc)
        label, sconf = self.smooth(raw, conf)
        first, second = np.argsort(full)[::-1][:2]                      # the model's top two, before the checks
        labels = self.predictor.labels
        info.update(label=label, raw_label=raw, conf=sconf, **tm,      # raw: this frame alone, before the vote
                    model_1=labels[first], model_1_p=float(full[first]),
                    model_2=labels[second], model_2_p=float(full[second]),
                    thumb_reach=round(thumb_reach(lmc), 2), lm=json.dumps(np.round(lmc[:, :2].astype(float), 1).tolist()))
        if self.cfg.get("finger_check"):                                # index to little: 1 open, 0 folded, ? unclear
            info["fingers"] = finger_states(lmc, self.cfg["finger_check"])[0]
        return done([{"label": kiosk_label(self.cfg, label), "confidence": round(sconf, 3), "box": box}])


def preview_message(frame_bgr, width: int) -> dict:
    """Small JPEG of the camera picture for the kiosk's bottom dock. Sent over localhost only, never saved."""
    h, w = frame_bgr.shape[:2]
    small = cv2.resize(frame_bgr, (width, int(round(h * width / w))), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 70])
    return {"type": "preview", "jpeg": base64.b64encode(buf.tobytes()).decode("ascii")} if ok else None


class KioskLink:
    """WebSocket server the React kiosk connects to (Table 6: React talks to the
    Python backend through one simple API layer). Runs on its own thread so the
    camera loop is never blocked."""

    def __init__(self, host: str, port: int, camera_on: bool):
        self.host, self.port = host, port
        self.camera_wanted = camera_on
        self.camera_state = False
        self.clients, self.loop, self.error = set(), None, None
        self.ready = threading.Event()
        threading.Thread(target=self._run, daemon=True).start()
        self.ready.wait(5)
        if self.error:
            raise SystemExit(f"Could not start the kiosk link on {host}:{port}: {self.error}")

    def _run(self):
        try:
            from websockets.asyncio.server import serve
        except ImportError:  # websockets < 13
            from websockets import serve

        async def handler(ws, *_):
            self.clients.add(ws)
            try:
                await ws.send(json.dumps({"type": "camera", "on": self.camera_state}))
                async for raw in ws:
                    try:
                        msg = json.loads(raw)
                    except ValueError:
                        continue
                    if msg.get("type") == "camera":
                        self.camera_wanted = bool(msg.get("on"))
            except Exception:  # noqa: BLE001  (kiosk closed or reloaded)
                pass
            finally:
                self.clients.discard(ws)
                if not self.clients:
                    # Kiosk closed or crashed without sending "off". The camera must not keep
                    # running with nobody in a consented session (Sections 3.2 and 3.6).
                    self.camera_wanted = False

        async def main():
            async with serve(handler, self.host, self.port, max_size=2 ** 20):
                self.ready.set()
                await asyncio.Future()

        self.loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self.loop)
        try:
            self.loop.run_until_complete(main())
        except Exception as exc:  # noqa: BLE001
            self.error = exc
            self.ready.set()

    def send(self, msg: dict):
        if self.loop is None or not self.clients or msg is None:
            return
        data = json.dumps(msg)

        async def _send():
            for ws in list(self.clients):
                try:
                    await ws.send(data)
                except Exception:  # noqa: BLE001
                    self.clients.discard(ws)

        asyncio.run_coroutine_threadsafe(_send(), self.loop)


def draw_preview(frame, info):
    """Developer window only. Customers see the camera picture inside the React kiosk."""
    view = cv2.flip(frame, 1)  # mirror, like a selfie camera, so it matches the kiosk dock
    w = view.shape[1]
    if info["landmarks"] is not None:
        pts = info["landmarks"][:, :2].astype(int)
        pts[:, 0] = w - 1 - pts[:, 0]
        for a, b in HAND_CONNECTIONS:
            cv2.line(view, tuple(pts[a]), tuple(pts[b]), (76, 92, 15), 2, cv2.LINE_AA)
    if not info["hand"]:
        text = "no hand"
    elif info["label"] is None:
        text = f"hand found ({info['conf']:.2f})"
    else:
        text = f"{info['label']} {info['conf']:.2f}"
    cv2.putText(view, text, (12, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2, cv2.LINE_AA)
    cv2.putText(view, f"{info['total_ms']:.0f} ms per frame", (12, 60), cv2.FONT_HERSHEY_SIMPLEX, 0.5,
                (220, 220, 220), 1, cv2.LINE_AA)
    if info.get("crop") is not None:  # the 128 px masked crop the CNN receives
        h = view.shape[0]
        view[h - 138:h - 10, w - 138:w - 10] = cv2.resize(info["crop"], (128, 128))
    return view


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", default="config.yaml")
    ap.add_argument("--camera-on", action="store_true", help="open the camera at start (testing without the kiosk)")
    ap.add_argument("--preview", action="store_true", help="show the developer preview window")
    ap.add_argument("--log", default=None, help="CSV file: per-frame timings and what the model read")
    ap.add_argument("--snap", default=None, help="folder for a hand photo every 0.5 s (to see why a gesture fails)")
    ap.add_argument("--mediapipe-only", action="store_true",
                    help="run hand detection and pre-processing only (no trained model needed)")
    args = ap.parse_args()
    cfg = load_config(args.config)
    s = cfg["server"]

    pipe = Pipeline(cfg, mediapipe_only=args.mediapipe_only)
    link = KioskLink(s["host"], s["port"], camera_on=args.camera_on)
    print(f"Waiting for the kiosk on ws://{s['host']}:{s['port']} (camera {'on' if args.camera_on else 'off'})")
    log_f = log_w = None
    if args.log:
        log_f = open(args.log, "w", newline="")
        # label: what the kiosk is sent (after the 5-frame vote); raw: this frame; model_1/2: the model's top two
        # before the checks; rejected: why a frame became no_gesture; distance vs limit: the "none of these" check;
        # fingers: index to little, 1 open, 0 folded, ? unclear; thumb_reach: palm (>= 1.2) or four;
        # landmarks: the hand's 21 points in the crop, so the rules can be replayed on this hand later
        log_w = csv.DictWriter(log_f, ["frame", "hand", "label", "conf", "raw", "model_1", "model_1_p", "model_2",
                                       "model_2_p", "rejected", "distance", "limit", "fingers", "thumb_reach",
                                       "low_light", "mp_ms", "cnn_ms", "tree_ms", "total_ms", "landmarks"])
        log_w.writeheader()
    limit = round(pipe.predictor.rejector.threshold, 2) if pipe.predictor and pipe.predictor.rejector else ""
    snap_dir, last_snap = None, 0.0
    if args.snap:
        snap_dir = Path(args.snap)
        snap_dir.mkdir(parents=True, exist_ok=True)

    cap, n, t_origin = None, 0, time.monotonic()
    last_frame = last_preview = 0.0
    frame_gap, preview_gap = 1.0 / s["send_fps"], 1.0 / s["preview_fps"]
    try:
        while True:
            if link.camera_wanted and cap is None:
                cap = cv2.VideoCapture(s["camera_index"])
                if not cap.isOpened():
                    print("Camera could not be opened (is another app using it?)")
                    cap, link.camera_wanted = None, False
                    link.send({"type": "camera", "on": False, "error": "camera unavailable"})
                    continue
                pipe.reset()
                link.camera_state = True
                link.send({"type": "camera", "on": True})
                print("Camera on")
            elif not link.camera_wanted and cap is not None:
                cap.release()
                cap = None
                cv2.destroyAllWindows()
                link.camera_state = False
                link.send({"type": "camera", "on": False})
                print("Camera off")
            if cap is None:
                time.sleep(0.05)
                continue

            ok, frame = cap.read()
            if not ok:
                continue
            n += 1
            msg, info = pipe.process(frame, int((time.monotonic() - t_origin) * 1000))
            now = time.perf_counter()
            if now - last_frame >= frame_gap:
                link.send(msg)
                last_frame = now
            if now - last_preview >= preview_gap and link.clients:
                link.send(preview_message(frame, s["preview_width"]))
                last_preview = now
            if log_w:
                log_w.writerow({"frame": n, "hand": info["hand"], "label": info["label"], "conf": round(info["conf"], 3),
                                "raw": info.get("raw_label", ""), "rejected": info.get("rejected", ""),
                                **{k: info.get(k, "") for k in ("model_1", "model_2")},
                                **{k: round(info[k], 3) for k in ("model_1_p", "model_2_p") if k in info},
                                "distance": round(info["distance"], 2) if "distance" in info else "",
                                "limit": limit, "low_light": info["low_light"], "fingers": info.get("fingers", ""),
                                "thumb_reach": info.get("thumb_reach", ""), "landmarks": info.get("lm", ""),
                                **{k: round(info.get(k, 0.0), 2) for k in ("mp_ms", "cnn_ms", "tree_ms", "total_ms")}})
            if snap_dir and info["crop"] is not None and now - last_snap >= 0.5:
                cv2.imwrite(str(snap_dir / f"{n:05d}_{info.get('raw_label', 'hand')}.jpg"), info["crop"])
                last_snap = now
            if args.preview:
                cv2.imshow("Gesture pipeline preview (q to quit)", draw_preview(frame, info))
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break
    except KeyboardInterrupt:
        pass
    finally:
        if cap is not None:
            cap.release()
        cv2.destroyAllWindows()
        pipe.detector.close()
        if log_f:
            log_f.close()
            print(f"Timings saved to {args.log}")


if __name__ == "__main__":
    main()
