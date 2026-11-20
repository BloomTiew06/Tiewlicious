# Tiewlicious Kiosk

Fast food ordering kiosk where touch and hand gestures both work on every screen.

## Run

Double-click `start_kiosk.bat` (or run `python start_kiosk.py` in this folder). One window starts everything:

1. the gesture recogniser (`hand-recognition/gesture_server.py`: MediaPipe, CNN, Decision Tree), using `hand-recognition/.venv`
2. the kiosk screens at http://localhost:8080, rebuilt first if anything in `gesture-kiosk/src` changed
3. the kiosk in its own app window ("Tiewlicious Kiosk"), with no browser tabs or address bar. Closing it stops everything.

Tap the screen, choose a language (English, Bahasa Melayu or 中文), then "Yes, use gestures". The kiosk tells the recogniser to turn the camera on, and the camera view at the bottom shows your hand, where to hold it, and which sign it reads. Until the recogniser has loaded (a few seconds), the camera view says "Connecting to camera…" and touch keeps working. Press Ctrl+C in the window (or close it) to stop everything and release the camera.

| Command | Use |
|---|---|
| `start_kiosk.bat` | normal window, for development and demos |
| `start_kiosk.bat --kiosk` | full screen app, for UAT (Alt+F4 to leave) |
| `start_kiosk.bat --touch-only` | screens only, no camera |
| `start_kiosk.bat --browser` | open in an Edge or Chrome window instead of the app window |
| `start_kiosk.bat --log reports/live_latency.csv` | also save per-frame timings (any extra option goes to `gesture_server.py`) |

The app window needs `pywebview` (in `hand-recognition/requirements.txt`); without it the kiosk opens in a browser window instead. Node.js is only needed to rebuild the screens after changing `gesture-kiosk/src`. While editing the screens, `npm run dev` in `gesture-kiosk` (http://localhost:5173) still works for instant reloads, with `python gesture_server.py` running in `hand-recognition`.

## Languages

After the welcome screen the customer picks English, Bahasa Melayu or 中文. Every screen, menu name, description and pop-up message after that uses the chosen language. All text is in `src/i18n.js`: add a line there to change wording, and anything missing falls back to English. The welcome screen shows its main lines in all three languages because no language has been chosen yet. Chinese uses the Noto Sans SC font.

## How selection works

- Every box you can choose shows a number in its top-left corner. Numbers restart on every page.
- The menu shows 4 food boxes per page (2 x 2), so any box can be picked with one hand. Hold an open palm for 1 second for the next page.
- A fist switches the numbers to the category rail. The rail is outlined and the categories show 1 to 5; the open palm counts as 5 here. Show a number, then thumbs up, and the menu jumps to that category with numbers back on the food.
- The review screen pages its order lines the same way.
<<<<<<< HEAD
- While gestures are on, the bottom bar shows a small camera view and all five gestures (numbers, thumbs up, thumbs down, fist, open palm) with their names and what each does on the current screen. Gestures that do nothing on a screen show a faint picture and no action. The camera view's border turns green when a hand is seen, and its label says which sign it reads.
- Thumbs up, thumbs down and open palm are held for 1 second. The same sign again right after its action (or kept held to repeat it) needs 2 seconds, so a hand still up does not trigger a second action by mistake. Timings are in `CONFIG` in `gesture-kiosk/src/kiosk.js`.
=======
- Cancel order: the top bar has a **Cancel order** button, and a thumbs down on the menu does the same. A box asks first (1 = yes, cancel; 2 = no, keep ordering; thumbs down also keeps ordering). Cancelling clears the order, turns the camera off and goes back to the welcome screen, where the language can be chosen again.
- Change language: the language button in the top bar (EN, BM or 中文) opens the language screen mid-order. The order is kept and the kiosk returns to the same screen in the new language.
- While gestures are on, the bottom bar shows a small camera view and a reference of all five gestures (numbers, thumbs up, thumbs down, fist, open palm) with what each does on the current screen. Gestures that do nothing on a screen are faded. The camera view's border and label turn green when a hand is seen.
>>>>>>> 11b49e80dff32db7f80db77dfa5e3e7fb598063a

## What each file does

**Delete?** says whether the kiosk still works without the file.

| File | What it does | Delete? |
|---|---|---|
| `start_kiosk.bat` | Double-click launcher: runs `start_kiosk.py` with the recogniser's Python | Keep |
| `start_kiosk.py` | Starts the recogniser, rebuilds and serves the screens, opens the app window; window size settings at `WINDOW_HEIGHT` | Keep |
| `README.md` | This guide | Keep |
| `.gitignore` | Keeps images, models, `node_modules` and `.venv` out of Git | Keep |
| `package-lock.json` (this folder) | Empty leftover from running npm here by mistake; the real one is in `gesture-kiosk` | Yes |
| `.venv` (this folder) | Empty leftover; the real one is `hand-recognition/.venv` | Yes |
| `data/remove_copies.py` | Deletes images named "... copy". Step 1 already skips exact copies by content | Yes, optional |
| `data/rename_pics.py` | Renames photos to `<folder>_001.jpg` | Optional (tidy names only) |
| `data/split_gestures.py` | Old renamer and train / validation / test splitter. Step 2 now makes the split itself, and keeps near-identical frames together | Yes |
| **gesture-kiosk/** | **The kiosk screens (React)** | |
| `index.html`, `src/main.jsx` | Page shell and the line that starts React | Keep |
| `src/App.jsx` | Every screen and UI piece (top bar, guide, menu, item, review, payment, bottom gesture bar, camera view) | Keep |
| `src/App.css` | All styles; colours and sizes at the top (`:root`) | Keep |
| `src/kiosk.js` | Settings (`CONFIG`: timings, page sizes), the menu, prices, and what every action does (reducer). No UI | Keep |
| `src/useGestures.js` | Gesture rules: hold timers, numbers, fist and palm, repeats, and the link to the Python recogniser | Keep |
| `src/i18n.js` | Every word the customer sees, in English, Bahasa Melayu and Chinese | Keep |
| `src/FoodArt.jsx` | The drawing of each menu item | Keep |
| `package.json`, `package-lock.json`, `vite.config.js` | Packages and build settings | Keep |
| `.prettierrc` | Code formatting settings | Keep |
| `dist/` | The built screens `start_kiosk` serves; rebuilt automatically | Rebuilt, do not edit |
| **hand-recognition/** | **The gesture model (Python)**: see `hand-recognition/README.md` for each step | |
| `common.py` | Shared code: MediaPipe, crop, masks, colour-free image, predictor and its checks | Keep |
| `config.yaml` | Every setting (classes, paths, model, checks, server) | Keep |
| `step1` to `step5` | Train the model: landmarks, split, CNN, Decision Tree, evaluation | Keep |
| `gesture_server.py` | Runs the trained model on the camera for the kiosk | Keep |
| `live_check.py` | Optional camera test that writes a correct / nothing / wrong table per gesture | Optional |
| `requirements.txt` | Python packages to install | Keep |
| `kiosk_session_flow.png` | Session flow figure (report) | Optional |

Touch buttons and gestures dispatch the same actions into the reducer in `kiosk.js`. For example the Review order button and a held thumbs up both send `confirm`.
