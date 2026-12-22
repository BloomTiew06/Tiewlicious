import { useCallback, useEffect, useRef, useState } from 'react';
import { CONFIG } from './kiosk.js';

// Turns the gestures seen by the Python server (gesture_server.py) into kiosk actions.
//
// The server sends two messages:
//   { type: 'frame', hands: [{ label: 'three', confidence: 0.94, box: [x, y, w, h] }] }
//   { type: 'preview', jpeg: '...' }   camera picture for the screen
//
// A sign acts once it has been held long enough (timings are in CONFIG, kiosk.js):
//   number 1 to 4   presses the box with that number
//   thumbs up       presses the main button
//   thumbs down     goes back
//   fist            moves the numbers to the food categories, and back
//   open palm       next page, or 5 in the food categories

// Gesture names from the server, and what each one is for
export const GESTURES = {
  thumbs_up: 'confirm',
  thumbs_down: 'back',
  fist: 'zone',
  open_palm: 'page',
};

// Number signs. The server sends "two" as "peace".
export const NUMBERS = { one: 1, peace: 2, three: 3, four: 4 };

// Gestures that repeat while held. Numbers repeat only on + and −.
const REPEATS = new Set(['thumbs_up', 'thumbs_down', 'open_palm']);

// Tells whether a button was pressed by a gesture or by touch
let viaGesture = false;
export const inputSource = () => (viaGesture ? 'gesture' : 'touch');

// Read one frame. token is the gesture name, "n3" for the number 3, or null.
function readFrame(msg) {
  const hands = msg.hands ?? [];
  const ok = hands.filter(
    (h) => (h.confidence ?? 1) >= CONFIG.MIN_CONFIDENCE && (GESTURES[h.label] || NUMBERS[h.label]),
  );
  // no hand, or no clear gesture
  if (!ok.length) return { seen: hands.length > 0, token: null };
  const command = ok.find((h) => GESTURES[h.label]);
  if (command) return { seen: true, token: command.label };
  return { seen: true, token: `n${NUMBERS[ok[0].label]}` };
}

// Position of the hand in the camera picture
const boxOf = (msg) => (msg.hands ?? []).find((h) => Array.isArray(h.box))?.box ?? null;
// "n3" -> 3, or null if it is not a number
const numberOf = (token) => (token && token[0] === 'n' ? Number(token.slice(1)) : null);
// How long this sign must be held
const holdTime = (s, token) => (token === s.lastFired ? CONFIG.SAME_AGAIN_MS : CONFIG.HOLD_MS);
// Find box number n on the screen. zone is "main", "cat" (food categories) or "dialog".
const boxEl = (kiosk, zone, n) => kiosk?.querySelector(`[data-zone="${zone}"][data-num="${n}"]`);

// Press a button by gesture
function press(el) {
  viaGesture = true;
  try {
    el.click();
  } finally {
    viaGesture = false;
  }
}

// Starting values for the hold timer
const fresh = () => ({
  hold: { token: null, start: 0, last: 0, fired: false, firedAt: 0 },
  seen: 0, // last time a hand was seen
  read: null, // the last sign read, or "unclear"
  lastFired: null, // the last sign that acted
  box: null,
  boxAt: 0,
  active: Date.now(), // last time a gesture was seen
  timedOut: false,
});

// zoneLock: limits the numbers to one zone, e.g. 'dialog' while the cancel box is open
export function useGestures({ on, dispatch, kioskRef, screenKey, zoneLock = null }) {
  const lockRef = useRef(zoneLock);
  lockRef.current = zoneLock;
  const r = useRef(fresh());
  const [view, setView] = useState({});
  const [connected, setConnected] = useState(false);
  const [preview, setPreview] = useState(null); // latest camera picture

  // The zone the numbers point at: "main", or "cat" after a fist
  const [sel, setSel] = useState({ zone: 'main' });
  const selRef = useRef(sel);
  const select = useCallback((next) => {
    selRef.current = next;
    setSel(next);
  }, []);
  useEffect(() => select({ zone: 'main' }), [screenKey, on, select]);

  // Time until a held sign repeats (null = it does not repeat)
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

  // Do what the gesture means on the current screen
  const act = useCallback(
    (token) => {
      const zone = lockRef.current ?? selRef.current.zone;
      const kiosk = kioskRef.current;
      const box = (n) => boxEl(kiosk, zone, n);
      const gesture = (type, payload) => dispatch({ type, payload, source: 'gesture' });

      // the open palm is 5 in the food categories
      const n = token === 'open_palm' && zone === 'cat' ? 5 : numberOf(token);
      if (n) {
        const el = box(n);
        if (!el) return gesture('notice', { key: 'noNumber', vars: { n } });
        if (el.disabled) return gesture('notice', { key: 'notAvailable' });
        press(el);
        // after choosing a category, the numbers go back to the food
        if (zone === 'cat') select({ zone: 'main' });
        return;
      }
      if (token === 'fist') {
        if (lockRef.current) return; // the cancel box is open
        if (!kiosk?.querySelector('[data-zone="cat"]'))
          return gesture('notice', { key: 'fistOnMenu' });
        return select({ zone: zone === 'cat' ? 'main' : 'cat' });
      }
      if (token === 'thumbs_up') return gesture('confirm');
      if (token === 'thumbs_down') {
        if (zone === 'cat') return select({ zone: 'main' });
        return gesture('back');
      }
      if (token === 'open_palm') return gesture('nextPage');
    },
    [dispatch, kioskRef, select],
  );

  // Handle one message from the server: time the hold, then act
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
        s.read = token ?? 'unclear';
      }
      const box = boxOf(msg);
      if (box) {
        s.box = box;
        s.boxAt = now;
      }
      if (!token) return;
      s.active = Date.now();
      // a new sign, or a gap, starts a new hold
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
        const again = repeatAfter(token); // still held: repeat
        if (again != null && now - s.hold.firedAt >= again) {
          s.hold.firedAt = now;
          act(token);
        }
      }
    },
    [on, act, repeatAfter],
  );

  // Update the progress ring, camera view and inactivity timer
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
      // after acting, the ring refills for the next repeat
      const again = holding && s.hold.fired ? repeatAfter(s.hold.token) : null;
      const filled =
        again != null
          ? (now - s.hold.firedAt) / again
          : s.hold.fired
            ? 1
            : (now - s.hold.start) / need;

      // no gesture for too long: turn the camera off
      const left = CONFIG.INACTIVITY_MS - (Date.now() - s.active);
      if (left <= 0 && !s.timedOut) {
        s.timedOut = true;
        dispatch({ type: 'timeout', source: 'system' });
      }

      const hand = now - s.seen < 600;
      const next = {
        hand,
        seenAs: hand ? s.read : null, // the sign named on the camera view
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

  // Connect to the Python server. The camera is on only while gestures are on.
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
          /* ignore a broken message */
        }
      };
      ws.onclose = () => {
        setConnected(false);
        setPreview(null);
        if (!stop) retry = setTimeout(connect, 5000); // try again in 5 s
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
