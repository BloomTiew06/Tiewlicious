# Tiewlicious: Gesture-Based Self-Service Kiosk

A fast food ordering kiosk that customers can use **by touch or by static hand gestures** on every screen. It is designed to make self-service kiosks easier to use for people with accessibility challenges, and for anyone who cannot or prefers not to touch a shared screen.

> **Capstone Project:** *Gesture-Based Interaction System for Accessible Self-Service Kiosks*  
> Bachelor of Science (Honours) in Computer Science, School of Computing and Artificial Intelligence, Faculty of Engineering and Technology, Sunway University  
> **Author:** Tiew Ying Er (23008444)  
> **Supervisor:** Dr Azizzeanna Hassan

## Contents

1. [About the project](#about-the-project)
2. [Features](#features)
3. [How it works](#how-it-works)
4. [Gestures](#gestures)
5. [Ordering flow](#ordering-flow)
6. [Tech stack](#tech-stack)
7. [Repository structure](#repository-structure)
8. [Setup](#setup)
9. [Running the kiosk](#running-the-kiosk)
10. [Training the gesture model](#training-the-gesture-model)
11. [Results](#results)
12. [Key design decisions](#key-design-decisions)
13. [Configuration](#configuration)
14. [Privacy](#privacy)
15. [Known limitations](#known-limitations)
16. [Acknowledgements](#acknowledgements)

---

## About the project

### The problem

Self-service kiosks are now the main way to order in many fast food restaurants. They are fast for most people, but they assume every customer can see the screen, reach it and comfortably tap it. For people with accessibility challenges, a touchscreen kiosk can be hard to use on their own, and ordering at the counter is not always easier when communicating with staff is difficult. Kiosks offer few other ways to order, and shared touchscreens that hundreds of people tap each day also raise hygiene concerns.

### The idea

Tiewlicious is a working kiosk for a fictional fast food shop that adds a second, touch-free way to order. A webcam watches for a small set of static hand signs, and **every action that can be done by touch can also be done by gesture**. Customers do not need to learn sign language or wave their hands in the air: they show a number to pick a numbered box, a thumbs up to confirm, a thumbs down to go back, a fist to switch to the food categories and an open palm to turn the page.

Touch always keeps working, so the kiosk serves everyone. Customers who prefer gestures can choose them at the start or switch them on mid-order.

### Aim

To design, build and evaluate a gesture-based self-service kiosk that:

- recognises static hand gestures from an ordinary webcam accurately and fast enough for real-time use,
- lets a customer complete a whole order (choose food, change options, review, pay) by gesture alone,
- guards against accidental actions, with hold timers, a confidence threshold and checks that reject hands that are not making a sign,
- respects privacy, with the camera off until the customer agrees and no images saved, and
- is tested for accuracy, speed, false triggers, lighting and user acceptance.

The project sits in Human-Computer Interaction, covering gesture recognition, kiosk usability and accessibility, and supports UN Sustainable Development Goals 3 (good health and well-being), 9 (industry, innovation and infrastructure) and 10 (reduced inequalities).

### The system

The system has two parts in one repository:

| Part | Folder | What it does |
|---|---|---|
| Kiosk app | `gesture-kiosk/` | React app: every screen, the ordering session, the gesture rules and the on-screen camera view |
| Gesture recogniser | `hand-recognition/` | Python: MediaPipe finds the hand, a CNN turns it into features, a Random Forest names the gesture, and a WebSocket server sends the answer to the kiosk |

A launcher, `start_kiosk.py`, starts both and opens the kiosk in its own app window.

## Features

- **Touch and gestures on every screen.** Both send the same actions into the kiosk, so nothing is gesture-only or touch-only.
- **Number-based selection.** Every choosable box shows a number badge. Showing that number picks the box, so no pointing cursor is needed.
- **Hold to act.** A sign must be held for 0.8 s, with a progress ring, so a passing hand does not trigger anything.
- **Three languages:** English, Bahasa Melayu and 中文. The order is kept if the language is changed mid-order.
- **Live gesture help.** While gestures are on, the bottom bar shows a mirrored camera view and all five gestures with what each one does on the current screen.
- **Cancel order** from the top bar or with thumbs down on the menu, behind a confirmation box.
- **Camera privacy.** The camera stays off until the customer agrees, and turns off at timeout, cancel and the end of the order.
- **Full flow:** welcome, camera question, gesture guide, language, menu (5 categories, 25 items), item options, order review, payment (simulated) and order number.

## How it works

1. **Detect.** OpenCV reads each camera frame. Dark frames are denoised and brightened, then MediaPipe finds one hand and its 21 landmarks.
2. **Pre-process.** The hand is cropped to 128 x 128, the background is masked out using the landmarks, and the crop is turned grey and contrast-normalised, so the model learns finger shape rather than skin tone, lighting or background.
3. **Extract features.** A TensorFlow/Keras CNN takes the crop and the landmark values and outputs 128 numbers that describe the hand.
4. **Classify.** A scikit-learn Random Forest of 25 Decision Trees names the gesture from those features. A single Decision Tree is also trained for comparison and for its readable rules.
5. **Check.** The answer becomes `no_gesture` if the hand is unlike anything in training, a thumb sign is tilted too far, or the fingers do not match the sign. The thumb's reach decides palm (5) or four.
6. **Smooth.** A 5-frame majority vote steadies the answer. The server sends it about 15 times a second, plus a small camera preview about 10 times a second.
7. **Act.** The kiosk ignores answers under 0.8 confidence, runs the hold timers and dispatches the same action a touch would.

The kiosk owns the session (consent, timers, gesture-to-action mapping). The Python server only recognises hands and opens or closes the camera when the kiosk asks.

### Messages between the kiosk and the server

| Direction | Message | When |
|---|---|---|
| kiosk to server | `{"type": "camera", "on": true}` | the customer agrees to the camera, or presses Activate Gesture |
| kiosk to server | `{"type": "camera", "on": false}` | inactivity timeout, cancel, or order finished |
| server to kiosk | `{"type": "camera", "on": true/false}` | the camera really opened or closed |
| server to kiosk | `{"type": "frame", "hands": [{"label": "three", "confidence": 0.93, "box": [x, y, w, h]}]}` | about 15 per second (`"hands": []` when no hand is seen) |
| server to kiosk | `{"type": "preview", "jpeg": "<base64>"}` | about 10 per second, 320 x 240 |

## Gestures

| Gesture | Model class | Sent to the kiosk as | What it does |
|---|---|---|---|
| Number 1 to 4 | `one`, `two`, `three`, `four` | `one`, `peace`, `three`, `four` | Picks the box with that number (a food, category, option, + or −, payment way, or yes / no) |
| Thumbs up | `thumbs_up` | `thumbs_up` | Presses the main button: add to order, review, place order |
| Thumbs down | `thumbs_down` | `thumbs_down` | Goes back or leaves the categories; on the menu it opens the cancel order box |
| Fist | `fist` | `fist` | Moves the numbers to the category rail, and back |
| Open palm | `palm` | `open_palm` | Next page (wraps to page 1); counts as 5 on the category rail |

**Timing rules** (`CONFIG` in `gesture-kiosk/src/kiosk.js`):

| Rule | Value |
|---|---|
| Hold needed for any sign | 0.8 s |
| The same sign again right after its action | 1.6 s |
| Keep holding thumbs up, thumbs down or open palm to repeat | every 1.6 s |
| Keep holding the number of + or − | first step at 0.8 s, then every 1.6 s |
| Lowest confidence the kiosk accepts | 0.8 |
| No recognised gesture before the camera turns off | 60 s, with a warning in the last 10 s |
| Order number screen returns to the welcome screen | 20 s |

## Ordering flow

Welcome → (camera question → gesture guide, for gestures) → language → menu → item and options → review order → place order → payment (simulated) → order number → back to welcome.

- **Order by Touch** never turns the camera on. A touch customer can still press **Activate Gesture** mid-order: the kiosk asks about the camera in their language, shows the guide and returns to the order.
- **Order with Gestures** turns the camera on at the camera question, so the guide and the language screen already work by gesture.
- The menu shows 4 food boxes per page (2 x 2), so any box can be picked with one hand. A fist moves the numbers to the 5 categories; showing a number jumps to that category.
- Back (or thumbs down) goes one step back on each set-up screen. Going back from the guide to the camera question turns the camera off again.
- **Cancel order** opens a box: 1 cancels (clears the order, turns the camera off, returns to welcome), 2 or thumbs down keeps ordering.
- The welcome screen, camera question and first gesture guide show every line in all three languages, because no language has been chosen yet.

## Tech stack

| Area | Tools |
|---|---|
| Hand detection | MediaPipe Hand Landmarker (Tasks API), OpenCV |
| Model | TensorFlow / Keras (CNN), scikit-learn (Random Forest, Decision Tree) |
| Data and reports | NumPy, pandas, Matplotlib, PyYAML, joblib |
| Kiosk link | Python `websockets` and the browser WebSocket API |
| Kiosk app | React 18, Vite 5, Tabler Icons |
| App window | pywebview (Microsoft Edge WebView2) |
| Fonts | Atkinson Hyperlegible Next, Noto Sans SC |
| Design | Figma |

## Repository structure

```text
Tiewlicious/
├── README.md
├── start_kiosk.bat              Double-click launcher (Windows)
├── start_kiosk.py               Starts the recogniser, builds and serves the kiosk, opens the app window
├── gesture-kiosk/               Kiosk app (React + Vite)
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── main.jsx             Starts React
│       ├── App.jsx              Every screen and UI piece
│       ├── App.css              All styles; colours and sizes in :root
│       ├── kiosk.js             CONFIG (timings, page sizes), menu and prices, session reducer
│       ├── useGestures.js       Gesture rules and the WebSocket link to the recogniser
│       ├── i18n.js              All customer text in English, Bahasa Melayu and Chinese
│       └── FoodArt.jsx          One drawing per menu item
└── hand-recognition/            Gesture recogniser (Python)
    ├── config.yaml              Every setting: classes, paths, model, checks, server
    ├── common.py                Shared code: MediaPipe, crop, masks, predictor and every live check
    ├── step1_extract_landmarks.py
    ├── step2_split_dataset.py
    ├── step3_train_cnn.py
    ├── step4_train_decision_tree.py
    ├── step5_evaluate.py
    ├── false_trigger_test.py    Counts false actions from hands that are not making a sign
    ├── gesture_server.py        Runs the trained model on the camera for the kiosk
    ├── requirements.txt
    ├── data/                    Gesture photos and processed crops (not in Git)
    ├── models/                  Trained models (made by steps 3 and 4, not in Git)
    └── reports/                 Results of every step (not in Git)
```

## Setup

### Requirements

- Windows 10 or 11 (the launcher and app window are written for Windows)
- Python 3.12 (3.10 to 3.13 work; TensorFlow has no stable build for 3.14 yet)
- Node.js 18 or later, only needed to rebuild the kiosk screens
- A webcam

### 1. Clone

```powershell
git clone https://github.com/BloomTiew06/Tiewlicious.git
cd Tiewlicious
```

### 2. Python recogniser

```powershell
cd hand-recognition
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
cd ..
```

If activation says "running scripts is disabled", run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` and activate again.

### 3. Kiosk app

```powershell
cd gesture-kiosk
npm.cmd install
cd ..
```

### 4. Models

The trained models are not stored in Git. Train them (see [Training the gesture model](#training-the-gesture-model)) or copy a trained set into `hand-recognition/models/`:

| File | Made by | Purpose |
|---|---|---|
| `hand_landmarker.task` | downloads on the first run | MediaPipe hand model |
| `feature_extractor.keras`, `cnn.keras`, `labels.json` | step 3 | The CNN and its class list |
| `random_forest.joblib` | step 4 | The live classifier |
| `decision_tree.joblib` | step 4 | Single tree, for comparison and readable rules |
| `rejection.npz` | step 4 | The "unlike any training hand" check |

## Running the kiosk

Double-click `start_kiosk.bat`, or run `python start_kiosk.py`. One window starts everything:

1. the gesture recogniser on `ws://localhost:8765`, using `hand-recognition/.venv`
2. the kiosk screens at `http://localhost:8080`, rebuilt first if anything in `gesture-kiosk/src` changed
3. the kiosk in its own app window, "Tiewlicious Kiosk"

Until the recogniser has loaded (a few seconds) the camera view says "Connecting to camera…" and touch keeps working. Close the window or press Ctrl+C to stop everything and release the camera.

| Command | Use |
|---|---|
| `start_kiosk.bat` | Normal window, for development and demos |
| `start_kiosk.bat --kiosk` | Full screen, for user testing (Alt+F4 to leave) |
| `start_kiosk.bat --touch-only` | Screens only, no camera or recogniser |
| `start_kiosk.bat --browser` | An Edge or Chrome window instead of the app window |
| `start_kiosk.bat --port 8081` | Serve the screens on another port |
| `start_kiosk.bat --log reports/live_debug.csv` | Also save a per-frame record (lands in `hand-recognition/reports`) |

Any option the launcher does not know is passed on to `gesture_server.py`.

### Development mode

For instant reloads while editing the screens, run the two parts in separate terminals:

```powershell
# Terminal 1: hand-recognition, with .venv active
python gesture_server.py

# Terminal 2: gesture-kiosk
npm.cmd run dev          # http://localhost:5173
```

### Recogniser options

| Option | What it does |
|---|---|
| `--camera-on --preview` | Opens the camera at once with a developer preview window (testing without the kiosk) |
| `--mediapipe-only` | Runs detection and pre-processing only; no trained model needed |
| `--log FILE.csv` | One row per frame: what the kiosk was sent, the model's top two answers, why a frame was turned away, finger readings, timings and the 21 landmarks |
| `--snap FOLDER` | Saves a picture of the hand every 0.5 s, to see why a gesture fails (delete it after use) |

## Training the gesture model

All scripts read `hand-recognition/config.yaml` and run from the `hand-recognition` folder with `.venv` active.

### Dataset

8 classes x 1,000 images = 8,000 images. Each class is built from several version folders (different ways of making the sign, from different sources). Put them in:

```text
hand-recognition/data/gestures/<class>/<version folder>/*.jpg
e.g. data/gestures/three/three_v1/, data/gestures/three/three_v5/
```

Class folder names must match `classes` in `config.yaml`. Step 1 takes an equal share from each version folder. Use photos with one clear hand: if a photo shows two, step 1 uses the hand MediaPipe is most sure of.

### Steps

| Step | Command | What it does | Check before moving on |
|---|---|---|---|
| 0 | `python gesture_server.py --camera-on --preview --mediapipe-only` | Tests MediaPipe on the real webcam, before any model exists | Landmarks follow the hand near, far, dim and bright |
| 1 | `python step1_extract_landmarks.py` (`--limit 300` for a trial) | MediaPipe on every photo; saves the crop and 21 landmarks | MediaPipe finds 90% or more of each gesture |
| 2 | `python step2_split_dataset.py` | Splits each version folder 70 / 15 / 15 in blocks of 25 files, so near-identical frames never sit in both train and test | Counts per class and split look right |
| 3 | `python step3_train_cnn.py` (`--epochs 3` for a trial) | Trains the CNN and tests its features on their own | Validation F1 of 0.85 or more |
| 4 | `python step4_train_decision_tree.py` | Tunes the Decision Tree and Random Forest by 5-fold cross-validation; builds the "unlike training" check | Forest at or above the CNN's own softmax layer |
| 5 | `python step5_evaluate.py` (run once, at the end) | Test accuracy, precision, recall, F1, confusion matrices, the 0.8 rule, time per stage, normal / dim / bright light | Results in `reports/step5/summary.md` |
| 6 | `python false_trigger_test.py --live --seconds 120 --preview` | Moves relaxed hands in front of the camera and counts every action the kiosk would have fired | False triggers 5% or less; rerun step 5 so its summary quotes the result |

If step 4 shows two gestures badly confused, merge or drop one in `config.yaml` and rerun from step 1, before step 5.

## Results

From `hand-recognition/reports/step5/summary.md`: 1,167 test hands (from 51 groups of people or runs of frames) that were not used in training.

| Model | Accuracy | Precision | Recall | F1 | Wrong action at 0.8 |
|---|---|---|---|---|---|
| **CNN + Random Forest (live)** | **99.3%** | **99.3%** | **99.2%** | **99.3%** | **0.1%** |
| CNN + Decision Tree | 98.6% | 98.6% | 98.6% | 98.5% | 1.4% |
| CNN softmax layer alone | 99.0% | 99.0% | 98.9% | 98.9% | 0.2% |

- **With the live checks:** 1.5% of test hands become `no_gesture`; the rest are 99.7% correct, with 0.3% wrong actions.
- **Other hand (mirrored test):** 99.1% before the checks, 99.7% of accepted hands with them.
- **Speed (median per hand, dataset run):** MediaPipe 65.8 ms, CNN 52.1 ms, Random Forest 1.9 ms.
- **Lighting:** MediaPipe found the hand in 100% of normal, 96.2% of bright and 87.5% of dim photos. The low-light step raised dim detection from 35.6% to 87.5%.
- **False triggers (live, 120 s of relaxed hands):** 1 false action, 0.5 per minute; 1.1% of hand frames were accepted as a command. This was measured on 23 Nov 2026 with the earlier hold times (1 s and 2 s).
- **Weakest version folders:** thumbs_down_v2 (90.5%) and three_v5, the thumb-and-index three (92.0%).

The same people can appear in both train and test, because the photos have no person labels, so these scores are optimistic for new users. User acceptance testing with real participants covers that.

## Key design decisions

| Decision | Why |
|---|---|
| Number signs and holds, no pointing cursor or swipes | One static sign picks a box directly, with no cursor to steer and no movement to time, which is easier to learn and harder to trigger by accident |
| Hybrid CNN + Random Forest | The CNN learns what a hand looks like; the forest of 25 Decision Trees makes the final call. It scored higher than a single tree and the CNN's own softmax layer, and takes about 2 ms per hand (50 trees gave the same accuracy but pushed frame time to 99 ms) |
| Background removed with a hand outline | Photos have no empty background frame to subtract, so the background is masked out using a hand outline built from the 21 landmarks |
| Grey, contrast-normalised hand crop | A model trained on colour photos learned skin tone and background instead of finger shape (accuracy fell from 100% to under 50% when only those changed). A grey crop makes it learn the shape of the hand |
| Finger-spread augmentation | The photos only showed narrow Vs, so a wide "two" was rejected. During training the fingers are fanned apart and together so the spread stops mattering |
| Finger check and landmark rules | A classifier always names one of its gestures, so an L shape or a relaxed hand could come out as "one". An answer only counts when each finger's open or folded state agrees with it |
| Full confidence for shape-confirmed answers | A held palm hovered around 0.8 confidence and kept restarting its hold. A sign the finger check confirms is sent at 1.0 (palm frames acted on: 86 to 89% → 100%) |
| Low-light step | In dim light the camera's grain stopped MediaPipe finding the hand, so dark frames are denoised and brightened first |
| Each version folder split on its own | Every way of making a sign appears in training, validation and test, so a weak version cannot hide in the class average |
| Kiosk controls the camera | The camera belongs to the Python process, so the kiosk sends camera on and off messages to match the customer's consent and the timeout |
| 5-frame majority vote | One misread frame would otherwise restart the 0.8 s hold |
| A separate false trigger test | The dataset has no photos of non-command hands, so `false_trigger_test.py` measures false actions live, with the kiosk's own hold rules |

## Configuration

| File | What to change there |
|---|---|
| `hand-recognition/config.yaml` | Classes, dataset paths, CNN and tree settings, live checks, low-light step, camera index, server port, live classifier (`classifier: random_forest` or `decision_tree`) |
| `gesture-kiosk/src/kiosk.js` | `CONFIG` (hold times, timeout, confidence, page sizes), menu items and prices |
| `gesture-kiosk/src/i18n.js` | Any text the customer sees, in all three languages; missing text falls back to English |
| `gesture-kiosk/src/App.css` | Colours and sizes (`:root`) |
| `start_kiosk.py` | App window size (`WINDOW_HEIGHT`, `WINDOW_SHAPE`) |

## Privacy

- The camera is **off** until the customer chooses gestures and agrees on the camera question.
- It is released at the inactivity timeout, on cancel, at the end of the order, and if the kiosk window closes or crashes.
- Frames are processed in memory only. The preview picture goes to the kiosk on the same computer and is never saved; the camera view is marked "Not recorded".
- `--log` writes numbers and labels, not images. Only `--snap`, a debugging option, saves pictures of the hand; never use it with participants unless they agree.

## Known limitations

- **No "no gesture" training class.** Relaxed or random hands are filtered by the live checks, not by a class of their own.
- **Dim light.** Detection drops to 87.5% and correct answers to 74.7% in dim light, even with the low-light step.
- **Optimistic test split.** The same people can appear in train and test (see [Results](#results)).
- **Static signs only.** Swipes and pointing were left out.
- **Payment is simulated.** No real payment is taken.
- **Windows only.** The launcher and app window are written for Windows.

## Acknowledgements

- [MediaPipe](https://ai.google.dev/edge/mediapipe) by Google, for hand landmark detection
- [Tabler Icons](https://tabler.io/icons) (MIT licence)
- [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute, and Noto Sans SC by Google Fonts
- Gesture images: public hand gesture datasets from Kaggle, plus the author's own webcam photos for thumbs up and thumbs down
- Dr Azizzeanna Hassan for supervision, and everyone who took part in the survey and user testing

---

© 2026 Tiew Ying Er. Submitted for academic assessment at Sunway University. All rights reserved.
