# Tiewlicious Kiosk (React)

Fast food ordering kiosk where touch and hand gestures both work on every screen.

## Run

1. Start the Python gesture server (MediaPipe, CNN, Decision Tree) so it listens on `ws://localhost:8765`.
2. Start the kiosk:

```bash
npm install
npm run dev
```

Open http://localhost:5173 and say "Yes, use gestures" on the consent screen. The kiosk tells the server to turn the camera on, and the camera view at the bottom shows what the server sees. Until the server connects, the camera view says "Connecting to camera…" and the kiosk keeps working by touch.

`npm run build` makes the production files in `dist/`.

## How selection works

- Every box you can choose shows a number in its top-left corner. Numbers restart on every page.
- The menu shows 4 food boxes per page (2 x 2), so any box can be picked with one hand. Hold an open palm for 1 second for the next page.
- A fist switches the numbers to the category rail. The rail is outlined and the categories show 1 to 5; the open palm counts as 5 here. Show a number, then thumbs up, and the menu jumps to that category with numbers back on the food.
- The review screen pages its order lines the same way.
- While gestures are on, the bottom bar shows a small camera view and a reference of all five gestures (numbers, thumbs up, thumbs down, fist, open palm) with what each does on the current screen. Gestures that do nothing on a screen are faded. The camera view's border and label turn green when a hand is seen.

## Files

```
index.html
.prettierrc      code formatting settings (used by the Prettier extension)
src/
  main.jsx         starts React
  App.jsx          all screens and UI pieces
  App.css          styles (1080 x 1920 kiosk, scaled to fit)
  FoodArt.jsx      one drawing per menu item (swap for real photos later)
  kiosk.js         settings, menu data, session reducer (no UI)
  useGestures.js   gesture rules and the WebSocket link to the Python server
```

Touch buttons and gestures dispatch the same actions into the reducer in `kiosk.js`. For example the Review order button and a held thumbs up both send `confirm`.

## Connecting the recogniser

Run a WebSocket server on `ws://localhost:8765` that sends one message per camera frame:

```json
{ "type": "frame", "hands": [{ "label": "three", "confidence": 0.94 }] }
```

For the camera view at the bottom of the kiosk, also send a small picture a few times a second (about 10 per second is enough), and optionally the hand box so the kiosk can outline the hand:

```json
{ "type": "preview", "jpeg": "<base64 JPEG, about 320 x 240>" }
{ "type": "frame", "hands": [{ "label": "three", "confidence": 0.94, "box": [0.40, 0.30, 0.20, 0.30] }] }
```

`box` is `[x, y, width, height]` from 0 to 1 in the camera picture (for example from the MediaPipe landmarks). Send the picture unflipped; the kiosk mirrors it. The picture is only shown on the kiosk screen and is never stored.

```python
small = cv2.resize(frame, (320, 240))
ok, buf = cv2.imencode('.jpg', small, [cv2.IMWRITE_JPEG_QUALITY, 60])
await ws.send(json.dumps({"type": "preview", "jpeg": base64.b64encode(buf).decode()}))
```

Labels use the HaGRID class names: `one`, `peace` or `two_up` (2), `three` or `three2` (3), `four`, `open_palm`, `thumbs_up`, `thumbs_down`, `fist`, `no_gesture` or `other`. No swipe detection is needed. A single-hand message `{ "type": "frame", "hand": true, "label": "three", "confidence": 0.93 }` also works. The kiosk sends `{ "type": "camera", "on": true/false }` so the camera only runs while gestures are on.

Timings and the confidence threshold are in `CONFIG` at the top of `kiosk.js`.

## Keeping the code tidy

The code is formatted with Prettier using the settings in `.prettierrc`. In VS Code, install the **Prettier - Code formatter** extension, then press **Shift+Alt+F** in a file to format it (or turn on **Format On Save** in Settings).
