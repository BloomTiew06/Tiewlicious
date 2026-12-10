import { useCallback, useEffect, useRef, useState } from 'react';
import { CONFIG } from './kiosk.js';

// Turns recogniser output into kiosk actions.
//
// The Python pipeline sends JSON over a WebSocket, one message per camera frame:
//   { "type": "frame",
//     "hands": [{ "label": "three", "confidence": 0.94, "box": [0.4, 0.3, 0.2, 0.3] }] }
// plus a small camera picture a few times a second for the on-screen preview:
//   { "type": "preview", "jpeg": "<base64 JPEG, about 320 x 240>" }
//
// How selection works (every sign is held CONFIG.HOLD_MS, 0.8 s):
//   number sign 1 to 4 -> presses the box with that number straight away (a category, a food, a meal
//                         option, + or −, a payment way, yes or no in the cancel box). There is no
//                         second step: thumbs down goes back if it was the wrong one, and the cancel
//                         box and the order check before payment are the checks for the big steps.
//   thumbs up          -> the main button (add to order, review, place order)
//   thumbs down        -> goes back (or leaves category mode)
//   fist               -> moves the numbers to the food categories (fist again to come back)
//   open palm          -> next page (wraps to page 1); in category mode it is the number 5
// Keep holding thumbs up, thumbs down or open palm to do it again (CONFIG.REPEAT_MS): the ring
// refills, and the gesture fires again when it is full. Holding the number of + or − repeats it
// every CONFIG.STEP_REPEAT_MS. The same sign as the last action (category 2, then food 2) needs
// CONFIG.SAME_AGAIN_MS, so a hand still up after one action does not set off the next by mistake.

export const GESTURES = {
  thumbs_up: 'confirm',
  thumbs_down: 'back',
  fist: 'zone',
  open_palm: 'page',
};

// Number signs, as the recogniser names them (gesture_server.py sends "two" as "peace").
export const NUMBERS = { one: 1, peace: 2, three: 3, four: 4 };

// Gestures that keep firing while held. Not fist (it toggles, so repeats would flip back and
// forth). Numbers repeat only on + and − (boxes marked `repeat`).
const REPEATS = new Set(['thumbs_up', 'thumbs_down', 'open_palm']);

// Lets a gesture "press" be logged as a gesture instead of a touch.
let viaGesture = false;
export const inputSource = () => (viaGesture ? 'gesture' : 'touch');

// One frame -> one token: a gesture name, or "n7" for the number 7.
function readFrame(msg) {
  const hands = msg.hands ?? [];
  const ok = hands.filter(
    (h) => (h.confidence ?? 1) >= CONFIG.MIN_CONFIDENCE && (GESTURES[h.label] || NUMBERS[h.label]),
  );
  // weak prediction or a reject class (no_gesture, other)
  if (!ok.length) return { seen: hands.length > 0, token: null };
  const command = ok.find((h) => GESTURES[h.label]);
  if (command) return { seen: true, token: command.label };
  return { seen: true, token: `n${NUMBERS[ok[0].label]}` };
}
// Hand box [x, y, w, h] from 0 to 1 in the camera picture, if the pipeline sends one.
const boxOf = (msg) => (msg.hands ?? []).find((h) => Array.isArray(h.box))?.box ?? null;
const numberOf = (token) => (token && token[0] === 'n' ? Number(token.slice(1)) : null);
// How long a new hold must last: the same sign as the last action takes longer.
const holdTime = (s, token) => (token === s.lastFired ? CONFIG.SAME_AGAIN_MS : CONFIG.HOLD_MS);
// The numbered box n in a zone ("main" or "cat"), if it is on screen.
const boxEl = (kiosk, zone, n) => kiosk?.querySelector(`[data-zone="${zone}"][data-num="${n}"]`);
// A press made by a gesture (logged as a gesture, not a touch).
function press(el) {
  viaGesture = true;
  try {
    el.click();
  } finally {
    viaGesture = false;
  }
}

const fresh = () => ({
  hold: { token: null, start: 0, last: 0, fired: false, firedAt: 0 },
  seen: 0,
  read: null, // what the last frame with a hand was read as: a token, or "unclear"
  lastFired: null, // the sign of the last action
  box: null,
  boxAt: 0,
  active: Date.now(),
  timedOut: false,
});

// zoneLock: when set (e.g. 'dialog' while the cancel box is open), numbers only point at that zone.
export function useGestures({ on, dispatch, kioskRef, screenKey, zoneLock = null }) {
  const lockRef = useRef(zoneLock);
  lockRef.current = zoneLock;
  const r = useRef(fresh());
  const [view, setView] = useState({});
  const [connected, setConnected] = useState(false);
  const [preview, setPreview] = useState(null); // latest camera picture from the pipeline

  // zone: which set of numbered boxes the numbers point at ("main" or "cat")
  const [sel, setSel] = useState({ zone: 'main' });
  const selRef = useRef(sel);
  const select = useCallback((next) => {
    selRef.current = next;
    setSel(next);
  }, []);
  useEffect(() => select({ zone: 'main' }), [screenKey, on, select]);

  // How long a held gesture waits after firing before it fires again (null = it does not repeat).
  const repeatAfter = useCallback(
    (token) => {
      const n = numberOf(token);
      if (n) {
        const el = boxEl(kioskRef.current, lockRef.current ?? selRef.current.zone, n);
        return el?.hasAttribute('data-repeat') ? CONFIG.STEP_REPEAT_MS : null;
      }
      return CONFIG.REPEAT_MS && REPEATS.has(token) ? CONFIG.REPEAT_MS : null;
    },
    [kioskRef],
  );

  // What a completed gesture does on the current screen.
  const act = useCallback(
    (token) => {
      const zone = lockRef.current ?? selRef.current.zone;
      const kiosk = kioskRef.current;
      const box = (n) => boxEl(kiosk, zone, n);
      const gesture = (type, payload) => dispatch({ type, payload, source: 'gesture' });

      // in category mode the open palm counts as 5 (there are 5 categories)
      const n = token === 'open_palm' && zone === 'cat' ? 5 : numberOf(token);
      if (n) {
        const el = box(n);
        if (!el) return gesture('notice', { key: 'noNumber', vars: { n } });
        if (el.disabled) return gesture('notice', { key: 'notAvailable' });
        press(el);
        // a category press always takes the numbers back to the food, even when it is the category
        // already shown (the screen does not change then, so nothing else would switch them back)
        if (zone === 'cat') select({ zone: 'main' });
        return;
      }
      if (token === 'fist') {
        if (lockRef.current) return; // categories are not reachable while a box is open
        if (!kiosk?.querySelector('[data-zone="cat"]'))
          return gesture('notice', { key: 'fistOnMenu' });
        return select({ zone: zone === 'cat' ? 'main' : 'cat' });
      }
      // the main button, in category mode too: someone done choosing goes straight to review
      if (token === 'thumbs_up') return gesture('confirm');
      if (token === 'thumbs_down') {
        if (zone === 'cat') return select({ zone: 'main' });
        return gesture('back');
      }
      if (token === 'open_palm') return gesture('nextPage');
    },
    [dispatch, kioskRef, select],
  );

  const feed = useCallback(
    (msg) => {
      if (!on) return;
      const s = r.current;
      const now = performance.now();
      if (msg.type === 'preview' && msg.jpeg) {
        setPreview(`data:image/jpeg;base64,${msg.jpeg}`);
        return;
      }
      if (msg.type !== 'frame') return;
      const { seen, token } = readFrame(msg);
      if (seen) {
        s.seen = now;
        s.read = token ?? 'unclear'; // hand in view but no gesture the kiosk knows
      }
      const box = boxOf(msg);
      if (box) {
        s.box = box;
        s.boxAt = now;
      }
      if (!token) return;
      s.active = Date.now();
      const h = s.hold;
      if (h.token !== token || now - h.last > CONFIG.FRAME_GAP_MS)
        s.hold = { token, start: now, last: now, fired: false };
      else h.last = now;
      const need = holdTime(s, token);
      if (!s.hold.fired && now - s.hold.start >= need) {
        s.hold.fired = true;
        s.hold.firedAt = now;
        s.lastFired = token;
        act(token);
      } else if (s.hold.fired) {
        const again = repeatAfter(token); // still held after firing: press again once the ring refills
        if (again != null && now - s.hold.firedAt >= again) {
          s.hold.firedAt = now;
          act(token);
        }
      }
    },
    [on, act, repeatAfter],
  );

  // Every frame: hold progress for the gesture bar and the inactivity timer.
  useEffect(() => {
    if (!on) {
      setView({});
      setPreview(null);
      return undefined;
    }
    r.current = fresh();
    let raf;
    let last = '';
    const tick = () => {
      const s = r.current;
      const now = performance.now();
      const holding = s.hold.token && now - s.hold.last < CONFIG.FRAME_GAP_MS;
      const n = holding ? numberOf(s.hold.token) : null;
      const need = holding ? holdTime(s, s.hold.token) : CONFIG.HOLD_MS;
      // after firing, the ring shows the time to the next repeat (full when it does not repeat)
      const again = holding && s.hold.fired ? repeatAfter(s.hold.token) : null;
      const filled =
        again != null
          ? (now - s.hold.firedAt) / again
          : s.hold.fired
            ? 1
            : (now - s.hold.start) / need;

      const left = CONFIG.INACTIVITY_MS - (Date.now() - s.active);
      if (left <= 0 && !s.timedOut) {
        s.timedOut = true;
        dispatch({ type: 'timeout', source: 'system' });
      }

      const hand = now - s.seen < 600;
      const next = {
        hand,
        // shown on the camera view so people can tell whether their sign is being read
        seenAs: hand ? s.read : null,
        hold: holding ? (n ? 'number' : s.hold.token) : null,
        shownNumber: n,
        progress: holding ? Math.round(Math.min(1, filled) * 40) / 40 : 0,
        warn: left <= CONFIG.WARNING_MS && left > 0 ? Math.ceil(left / 1000) : null,
        box: s.box && now - s.boxAt < 400 ? s.box.map((v) => Math.round(v * 100) / 100) : null,
      };
      const key = JSON.stringify(next);
      if (key !== last) {
        last = key;
        setView(next);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on, dispatch, repeatAfter]);

  // Connection to the Python recogniser. The camera only runs while gestures are on.
  useEffect(() => {
    if (!on || import.meta.env.VITE_DEMO) return undefined;
    let ws;
    let retry;
    let stop = false;
    const connect = () => {
      ws = new WebSocket(CONFIG.WS_URL);
      ws.onopen = () => {
        setConnected(true);
        ws.send(JSON.stringify({ type: 'camera', on: true }));
      };
      ws.onmessage = (e) => {
        try {
          feed(JSON.parse(e.data));
        } catch {
          /* ignore bad message */
        }
      };
      ws.onclose = () => {
        setConnected(false);
        setPreview(null);
        if (!stop) retry = setTimeout(connect, 5000);
      };
    };
    connect();
    return () => {
      stop = true;
      clearTimeout(retry);
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'camera', on: false }));
      ws.close();
    };
  }, [on, feed]);

  return { ...view, zone: zoneLock ?? sel.zone, connected, preview };
}
