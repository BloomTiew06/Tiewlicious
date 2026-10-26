# Tiewlicious Kiosk

Fast food ordering kiosk where touch and hand gestures both work on every screen.

## Run

1. Start the Python gesture server (MediaPipe, CNN, Decision Tree) so it listens on `ws://localhost:8765`.
2. Start the kiosk from the `gesture-kiosk` folder:

```bash
cd gesture-kiosk
npm install
npm run dev
```

Open http://localhost:5173, tap the screen, choose a language (English, Bahasa Melayu or 中文), then say "Yes, use gestures" on the next screen. The kiosk tells the server to turn the camera on, and the camera view at the bottom shows what the server sees. Until the server connects, the camera view says "Connecting to camera…" and the kiosk keeps working by touch.

`npm run build` makes the production files in `dist/`.

## Languages

After the welcome screen the customer picks English, Bahasa Melayu or 中文. Every screen, menu name, description and pop-up message after that uses the chosen language. All text is in `src/i18n.js`: add a line there to change wording, and anything missing falls back to English. The welcome screen shows its main lines in all three languages because no language has been chosen yet. Chinese uses the Noto Sans SC font.

## How selection works

- Every box you can choose shows a number in its top-left corner. Numbers restart on every page.
- The menu shows 4 food boxes per page (2 x 2), so any box can be picked with one hand. Hold an open palm for 1 second for the next page.
- A fist switches the numbers to the category rail. The rail is outlined and the categories show 1 to 5; the open palm counts as 5 here. Show a number, then thumbs up, and the menu jumps to that category with numbers back on the food.
- The review screen pages its order lines the same way.
- Cancel order: the top bar has a **Cancel order** button, and a thumbs down on the menu does the same. A box asks first (1 = yes, cancel; 2 = no, keep ordering; thumbs down also keeps ordering). Cancelling clears the order, turns the camera off and goes back to the welcome screen, where the language can be chosen again.
- Change language: the language button in the top bar (EN, BM or 中文) opens the language screen mid-order. The order is kept and the kiosk returns to the same screen in the new language.
- While gestures are on, the bottom bar shows a small camera view and a reference of all five gestures (numbers, thumbs up, thumbs down, fist, open palm) with what each does on the current screen. Gestures that do nothing on a screen are faded. The camera view's border and label turn green when a hand is seen.

## Files

```
index.html
.prettierrc      code formatting settings (used by the Prettier extension)
src/
  main.jsx         starts React
  App.jsx          all screens and UI pieces
  App.css          styles (1080 x 1920 kiosk, scaled to fit)
  FoodArt.jsx      one drawing per menu item
  i18n.js          all customer text in English, Bahasa Melayu and Chinese
  kiosk.js         settings, menu data, session reducer (no UI)
  useGestures.js   gesture rules and the WebSocket link to the Python server
```

Touch buttons and gestures dispatch the same actions into the reducer in `kiosk.js`. For example the Review order button and a held thumbs up both send `confirm`.
