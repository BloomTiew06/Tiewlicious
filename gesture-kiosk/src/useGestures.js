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
// How selection works:
//   number sign 1 to 4 -> highlights the box with that number
//   thumbs up          -> presses the highlighted box, or the main button if nothing is highlighted
//   thumbs down        -> clears the highlight, or goes back
//   fist               -> moves the numbers to the food categories (fist again to come back)
//   open palm          -> next page (wraps to page 1); in category mode it is the number 5

export const GESTURES = {
  thumbs_up: 'confirm',
  thumbs_down: 'back',
  fist: 'zone',
  open_palm: 'page',
};

// Number signs, using HaGRID class names. 2 and 3 each have two classes
// because people sign them in two ways.
export const NUMBERS = { one: 1, peace: 2, two_up: 2, three: 3, three2: 3, four: 4 };

// Lets a gesture "press" be logged as a gesture instead of a touch.
let viaGesture = false;
export const inputSource = () => (viaGesture ? 'gesture' : 'touch');

// One frame -> one token: a gesture name, or "n7" for the number 7.
function readFrame(msg) {
  const hands = msg.hands ?? (msg.hand ? [{ label: msg.label, confidence: msg.confidence }] : []);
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

const fresh = () => ({
  hold: { token: null, start: 0, last: 0, fired: false },
  seen: 0,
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
  // focus: the highlighted box number in that zone
  const [sel, setSel] = useState({ zone: 'main', focus: null });
  const selRef = useRef(sel);
  const select = useCallback((next) => {
    selRef.current = next;
    setSel(next);
  }, []);
  useEffect(() => select({ zone: 'main', focus: null }), [screenKey, on, select]);

  // What a completed gesture does on the current screen.
  const act = useCallback(
    (token) => {
      const { focus } = selRef.current;
      const zone = lockRef.current ?? selRef.current.zone;
      const kiosk = kioskRef.current;
      const box = (n) => kiosk?.querySelector(`[data-zone="${zone}"][data-num="${n}"]`);
      const gesture = (type, payload) => dispatch({ type, payload, source: 'gesture' });

      // in category mode the open palm counts as 5 (there are 5 categories)
      const n = token === 'open_palm' && zone === 'cat' ? 5 : numberOf(token);
      if (n) {
        const el = box(n);
        if (el && !el.disabled) select({ zone, focus: n });
        else gesture('notice', { key: 'noNumber', vars: { n } });
        return;
      }
      if (token === 'fist') {
        if (lockRef.current) return; // categories are not reachable while a box is open
        if (!kiosk?.querySelector('[data-zone="cat"]'))
          return gesture('notice', { key: 'fistOnMenu' });
        return select({ zone: zone === 'cat' ? 'main' : 'cat', focus: null });
      }
      if (token === 'thumbs_up') {
        if (focus == null) {
          if (zone === 'cat') return gesture('notice', { key: 'showNumberCategory' });
          return gesture('confirm');
        }
        const el = box(focus);
        if (!el || el.disabled) {
          select({ zone, focus: null });
          return gesture('notice', { key: 'notAvailable' });
        }
        // + and − stay highlighted so thumbs up can press them again
        const keep = el.hasAttribute('data-repeat');
        viaGesture = true;
        try {
          el.click();
        } finally {
          viaGesture = false;
        }
        if (!keep) select({ zone: selRef.current.zone, focus: null });
        return;
      }
      if (token === 'thumbs_down') {
        if (focus != null) return select({ zone, focus: null });
        if (zone === 'cat') return select({ zone: 'main', focus: null });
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
      if (seen) s.seen = now;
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
      const need = numberOf(token) ? CONFIG.NUMBER_MS : CONFIG.HOLD_MS;
      if (!s.hold.fired && now - s.hold.start >= need) {
        s.hold.fired = true; // one action per hold
        act(token);
      }
    },
    [on, act],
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
      const need = n ? CONFIG.NUMBER_MS : CONFIG.HOLD_MS;

      const left = CONFIG.INACTIVITY_MS - (Date.now() - s.active);
      if (left <= 0 && !s.timedOut) {
        s.timedOut = true;
        dispatch({ type: 'timeout', source: 'system' });
      }

      const next = {
        hand: now - s.seen < 600,
        hold: holding ? (n ? 'number' : s.hold.token) : null,
        shownNumber: n,
        progress: holding ? Math.round(Math.min(1, (now - s.hold.start) / need) * 40) / 40 : 0,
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
  }, [on, dispatch]);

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

  return { ...view, zone: zoneLock ?? sel.zone, focus: sel.focus, connected, preview };
}
