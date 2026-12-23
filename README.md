# Tiewlicious: Gesture-Based Self-Service Kiosk

A fast food ordering kiosk prototype that customers can use **by touch or by static hand gestures** on every screen. It is designed to make self-service kiosks easier to use for people with accessibility challenges, and for anyone who cannot or prefers not to touch a shared screen.

> **Capstone Project:** *Gesture-Based Interaction System for Accessible Self-Service Kiosks*  
> **Author:** Tiew Ying Er (23008444)  
> Bachelor of Science (Honours) in Computer Science, School of Computing and Artificial Intelligence, Faculty of Engineering and Technology, Sunway University  

## Contents

**Try it**

1. [Quick start](#quick-start)
2. [Your first order by gesture](#your-first-order-by-gesture)
3. [Troubleshooting](#troubleshooting)

**Read about it**

4. [About the project](#about-the-project)
5. [Features](#features)
6. [How it works](#how-it-works)
7. [Gestures](#gestures)
8. [Ordering flow](#ordering-flow)
9. [Tech stack](#tech-stack)
10. [Repository structure](#repository-structure)
11. [Running options](#running-options)
12. [Training the gesture model](#training-the-gesture-model)
13. [Results](#results)
14. [Key design decisions](#key-design-decisions)
15. [Configuration](#configuration)
16. [Privacy](#privacy)
17. [Known limitations](#known-limitations)
18. [Future work](#future-work)
19. [Acknowledgements](#acknowledgements)

---

## Quick start

The trained model is included, so you can run the kiosk without training anything or downloading the dataset.

### What you need

| Need | Notes |
|---|---|
| Windows 10 or 11 | The launcher and app window are written for Windows |
| [Python 3.12](https://www.python.org/downloads/), 64-bit | Python 3.14 does not work yet, because TensorFlow has no stable build for it |
| [Node.js](https://nodejs.org/) 20 or later | Builds the kiosk screens the first time you start the kiosk |
| A webcam | Only for gestures; touch works without one |
| Internet | For the installation and the first start |

No GPU is needed.

### 1. Download

With Git:

```powershell
git clone https://github.com/BloomTiew06/Tiewlicious.git
cd Tiewlicious
```

Without Git: press **Code > Download ZIP** on the GitHub page, extract it, and open PowerShell in the folder that contains `start_kiosk.bat`.

Use a short folder path such as `C:\Tiewlicious`. TensorFlow has long file names, and Windows can refuse to install it in a deep folder.

### 2. Install the Python packages (once)

Run these from the `Tiewlicious` folder:

```powershell
py -3.12 -m venv hand-recognition\.venv
.\hand-recognition\.venv\Scripts\python.exe -m pip install --upgrade pip
.\hand-recognition\.venv\Scripts\python.exe -m pip install -r hand-recognition\requirements.txt
```

This can take several minutes, because TensorFlow is large. Keep scikit-learn at 1.9.1, the version set in `requirements.txt`, because the Random Forest was saved with it and another version may not load it correctly. The CNN was saved with Keras 3.15.1.

### 3. Start the kiosk

Double-click `start_kiosk.bat`, or run:

```powershell
.\start_kiosk.bat
```

The first start takes longer: it installs the kiosk's own packages, builds the screens and downloads the MediaPipe hand model. After that, one window opens with the kiosk in it. Until the recogniser has loaded, the camera view says "Connecting to camera…" and touch already works.

Close the kiosk window, or press Ctrl+C in the terminal, to stop everything and release the camera.

**Only want to see the screens?** Skip step 2 and run `.\start_kiosk.bat --touch-only`. It still needs Python and Node.js, but no camera or Python packages. Without the packages, the kiosk opens in an Edge or Chrome window.

## Your first order by gesture

Sit facing the webcam in a well-lit room and show **one hand** inside the box in the camera view. Hold each sign still until its ring fills (0.8 s).

1. Tap **Order with Gestures**, then tap **Yes** to the camera question. These are the only two touches.
2. Read the gesture guide, then show a **thumbs up** to continue.
3. Show **1**, **2** or **3** to choose a language.
4. Show the number on a food box to open it. An **open palm** turns the page, and a **fist** moves the numbers to the food categories.
5. Show a **thumbs up** to add the item to the order.
6. Show a **thumbs up** to review the order, and again on each screen until payment.
7. Show the number of a payment way. Payment is simulated, so no money or card is involved.

A **thumbs down** goes back one step. If the same sign is needed twice in a row, lower your hand in between or hold it for 1.6 s. The full list is under [Gestures](#gestures).

## Troubleshooting

| What you see | What to do |
|---|---|
| `py` is not recognised, or Python 3.12 is not found | Install Python 3.12 from python.org, then open a new PowerShell window |
| "Node.js was not found" | Install Node.js, then open a new PowerShell window and start again |
| `No module named ...` | The Python packages are missing or went to another Python. Repeat step 2 from the `Tiewlicious` folder |
| Installing TensorFlow fails with a long path or "No such file" error | Move the project to a short path such as `C:\Tiewlicious`, delete `hand-recognition\.venv` and repeat step 2 |
| "DLL load failed" when TensorFlow starts | Install the [Microsoft Visual C++ Redistributable](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist) (x64) and restart the computer |
| `labels.json`, `feature_extractor.keras` or `random_forest.joblib` not found | The model files are missing. Check `hand-recognition/models/` against the [model files](#model-files), then download the project again |
| "Could not download hand_landmarker.task" | Check the internet connection, or download it from the link in the message and save it in `hand-recognition/models/` |
| "Camera could not be opened" | Close other apps using the webcam (Zoom, Teams, a browser), and allow desktop apps to use the camera in Windows Settings > Privacy & security > Camera |
| The wrong webcam opens | Set `camera_index: 1` under `server` in `hand-recognition/config.yaml` |
| "Port 8080 is already in use" | Close the other kiosk window, or run `.\start_kiosk.bat --port 8081` |
| The camera view stays on "Connecting to camera…" | Read the terminal: the recogniser prints its error there. Touch still works |
| Signs are not recognised | Use more light, keep one hand inside the box, face the palm to the camera for numbers, and keep the thumb tucked in for 1 and 2 |

## About the project

### The problem

Self-service kiosks are now the main way to order in many fast food restaurants. They are fast for most people, but they assume every customer can see the screen, reach it and comfortably tap it. For people with accessibility challenges, a touchscreen kiosk can be hard to use on their own, and ordering at the counter is not always easier when communicating with staff is difficult. Kiosks offer few other ways to order, and shared touchscreens that hundreds of people tap each day also raise hygiene concerns.

### The idea

Tiewlicious is a working kiosk for a fictional fast food shop that adds a second, touch-free way to order. A webcam watches for a small set of static hand signs, and **every action that can be done by touch can also be done by gesture**. Customers do not need to learn sign language or wave their hands in the air: they show a number to pick a numbered box, a thumbs up to confirm, a thumbs down to go back, a fist to switch to the food categories and an open palm to turn the page.

Touch always keeps working, so the kiosk serves everyone. Customers who prefer gestures can choose them at the start or switch them on mid-order.

### Objectives

1. To identify and evaluate the gesture-based interaction system with a diverse range of users, including the general public and individuals with accessibility challenges.
2. To design and develop a gesture-based interaction system for self-service kiosks in fast food restaurants that every individual can use, whether through gesture or touchscreen interaction.
3. To evaluate and implement suitable technology for the development of a gesture-based interaction system for a self-service kiosk at fast food restaurants.

The project sits in Human-Computer Interaction, covering gesture recognition, kiosk usability and accessibility, and supports UN Sustainable Development Goals 3 (good health and well-being), 9 (industry, innovation and infrastructure) and 10 (reduced inequalities).

### The system

The system has two parts in one repository:

| Part | Folder | What it does |
|---|---|---|
| Kiosk app | `gesture-kiosk/` | React app: every screen, the ordering session, the gesture rules and the on-screen camera view |
| Gesture recogniser | `hand-recognition/` | Python: MediaPipe finds the hand, a CNN turns it into features, a Random Forest names the gesture, and a WebSocket server sends the answer to the kiosk |

A launcher, `start_kiosk.py`, starts both and opens the kiosk in its own app window. Everything runs on one computer with a standard RGB webcam and no GPU. The kiosk screens are built for a 1080 x 1920 portrait display, the format of a typical fast food ordering kiosk.

The system was built with an Agile approach over seven development cycles (dataset, interface, CNN, tree classifiers, server integration, session logic, evaluation), each ending with its own test before the next part was added.

## Features

- **Touch and gestures on every screen.** Both send the same actions into the kiosk, so nothing is gesture-only or touch-only.
- **Number-based selection.** Every choosable box shows a number badge. Showing that number picks the box, so no pointing cursor is needed.
- **Hold to act.** A sign must be held for 0.8 s, with a progress ring, so a passing hand does not trigger anything.
- **Three languages:** English, Bahasa Melayu and 中文. The order is kept if the language is changed mid-order.
- **Live gesture help.** While gestures are on, the bottom bar shows a mirrored camera view and all five gestures with what each one does on the current screen.
- **Cancel order** from the top bar or with thumbs down on the menu, behind a confirmation box.
- **Clear visual feedback.** A status line names the sign being read ("3", "Thumbs up"), or shows "Sign not clear" or "Hold your hand in the box". All feedback is visual.
- **Camera privacy.** The camera stays off until the customer agrees, and turns off at timeout, on cancel, after payment and if the kiosk disconnects.
- **Touch-only fallback.** If the camera or the model fails, the kiosk still takes orders by touch.
- **Full flow:** welcome, camera question, gesture guide, language, menu (5 categories, 25 items), item options, order review, payment (simulated) and order number.

## How it works

1. **Detect.** OpenCV reads each camera frame. Dark frames are denoised and brightened, then MediaPipe finds one hand and its 21 landmarks.
2. **Pre-process.** The hand is cropped to 128 x 128, the background is masked out using the landmarks, and the crop is turned grey and contrast-normalised, so the model learns finger shape rather than skin tone, lighting or background.
3. **Extract features.** A two-branch TensorFlow/Keras CNN outputs 128 numbers that describe the hand. The image branch passes the crop through four convolution blocks (32, 64, 128 and 128 filters); the landmark branch takes the 63 landmark values (21 points x 3), normalised so the same hand gives the same values near or far from the camera. The network has 642,984 parameters, small enough to run without a GPU.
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
    ├── requirements.txt         Python packages
    ├── data/                    Gesture photos and processed crops (not in Git)
    ├── models/                  Trained models (included)
    └── reports/                 Results behind the numbers in this README
        ├── step1/               Hand detection rates (sheets of hand photos not in Git)
        ├── step2/               Dataset sources, counts and split
        ├── step3/               CNN training curves and validation check
        ├── step4/               Tree tuning, tree rules and validation scores
        ├── step5/               Final test results
        └── false_trigger/       False trigger test results
```

## Running options

| Command | Use |
|---|---|
| `.\start_kiosk.bat` | Normal window, for development and demos |
| `.\start_kiosk.bat --kiosk` | Full screen, for user testing (Alt+F4 to leave) |
| `.\start_kiosk.bat --touch-only` | Screens only, no camera or recogniser |
| `.\start_kiosk.bat --browser` | An Edge or Chrome window instead of the app window |
| `.\start_kiosk.bat --port 8081` | Serve the screens on another port |
| `.\start_kiosk.bat --log reports/live_debug.csv` | Also save a per-frame record in `hand-recognition/reports` (stays on your computer, not in Git) |

Any option the launcher does not know is passed on to `gesture_server.py`. The recogniser runs on `ws://localhost:8765` and the screens on `http://localhost:8080`; the screens are rebuilt whenever something in `gesture-kiosk/src` has changed.

### Model files

These are in `hand-recognition/models/`:

| File | Needed to run? | Made by | Purpose |
|---|---|---|---|
| `feature_extractor.keras` | Yes, included | step 3 | The trained CNN |
| `labels.json` | Yes, included | step 3 | The class list |
| `random_forest.joblib` | Yes, included | step 4 | The live classifier |
| `rejection.npz` | Yes, included | step 4 | The "unlike any training hand" check |
| `hand_landmarker.task` | Yes, downloads on the first start | Google | MediaPipe hand model |
| `cnn.keras` | No, but included | step 3 | The full CNN with its softmax layer |
| `decision_tree.joblib` | No, but included | step 4 | Single tree, for comparison (or live, with `classifier: decision_tree`) |

### Development mode

For instant reloads while editing the screens, run the two parts in separate terminals:

```powershell
# Terminal 1
cd hand-recognition
.\.venv\Scripts\python.exe gesture_server.py

# Terminal 2
cd gesture-kiosk
npm.cmd ci               # first time only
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

You only need this section to retrain or change the model. The photos are not in this repository, because they come from several sources with different licences and include the author's own photos. To retrain, download the source datasets (see [Acknowledgements](#acknowledgements)) or use your own photos. The sources, counts and split of the photos that were used are recorded in [`dataset_lineage.md`](hand-recognition/reports/step2/dataset_lineage.md). Retraining replaces the included model files and reports, so keep a copy of them.

All scripts read `hand-recognition/config.yaml` and run from the `hand-recognition` folder with `.venv` active:

```powershell
cd hand-recognition
.\.venv\Scripts\Activate.ps1
```

If activation says "running scripts is disabled", run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` and activate again.

### Dataset

8 classes x 1,000 images = 8,000 images, taken from 12,454 available images in 22 version folders. No single public dataset had all eight gestures, so the images come from four Kaggle datasets (see [Acknowledgements](#acknowledgements)). Suitable thumbs photos were scarce online, so the author photographed thumbs up (661 images) and thumbs down (764 images) with a laptop webcam.

Each class keeps its different ways of making the sign in separate version folders (for example three fingers raised, or the thumb and index touching for "three"), all sharing one label. Step 1 gives every version an equal share of the 1,000.

| Split | Images |
|---|---|
| Training | 5,653 (71%) |
| Validation | 1,180 (15%) |
| Test | 1,167 (15%) |

Put the images in:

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
| 5 | `python step5_evaluate.py` (run once, at the end) | Test accuracy, precision, recall, F1, confusion matrices, the 0.8 rule, time per stage, normal / dim / bright light | Results in [`reports/step5/summary.md`](hand-recognition/reports/step5/summary.md) |
| 6 | `python false_trigger_test.py --live --seconds 300 --preview` | Moves relaxed hands in front of the camera and counts every action the kiosk would have fired | False triggers 5% or less; rerun step 5 so its summary quotes the result |

If step 4 shows two gestures badly confused, merge or drop one in `config.yaml` and rerun from step 1, before step 5.

## Results

All training and testing ran on one laptop (AMD Ryzen 5, 16 GB RAM, CPU only).

### Recognition (test set)

1,167 test images (from 51 groups of people or runs of frames) that were not used in training or tuning.

| Model | Accuracy | Precision | Recall | F1 | Wrong label at 0.8 |
|---|---|---|---|---|---|
| **CNN + Random Forest (live)** | **99.3%** | **99.3%** | **99.2%** | **0.993** | **0.1%** |
| CNN + Decision Tree | 98.6% | 98.6% | 98.6% | 0.985 | 1.4% |
| CNN softmax layer alone | 99.0% | 99.0% | 98.9% | 0.989 | 0.2% |

- **With the live checks:** 1.5% of test hands become `no_gesture`; 99.7% of the accepted hands are correct.
- **Other hand (mirrored test):** 99.1% before the checks, 99.7% of accepted hands with them.
- **Weakest gestures:** thumbs down (97.2% recall) and three (97.5%); every other gesture is 99.3% or above. The weakest version folders are thumbs_down_v2 (90.5%) and three_v5, the thumb-and-index three (92.0%).
- **Lighting (simulated):** hands found and correctly classified in 97.5% of normal, 93.8% of bright and 74.7% of dim photos. The low-light step raised dim detection from 35.6% to 87.5%.

### Live system

- **Speed:** median 74.5 ms per frame over 1,864 live frames (MediaPipe 16.6 ms, CNN 53.0 ms, Random Forest 2.4 ms); 95% of frames took 88.0 ms or less.
- **False triggers:** in a 300 s live test with no intended commands, 15.5% of hand frames would have been accepted as a command, and 4 unintended actions would have occurred (0.8 per minute), mostly fist and open palm.
- **Functional tests:** all 14 passed.

### User acceptance test

Nine participants from the general public (classmates and friends of the author) used the kiosk in a classroom between 9 and 15 December 2026. After two touches to start (Order with Gestures, then Yes to the camera), they did all five tasks by gesture: start an order, add an item, add a burger as a set, change a quantity and remove an item, then check out and pay.

- All nine completed all five tasks; 82.2% of the 45 attempts needed no help.
- Three of the five tasks met the 80% independent completion target (Task 4, changing the cart, was lowest at 66.7%).
- Mean System Usability Scale (SUS) score: **76.1**, above the benchmark of 68.
- "The hand gestures were easy to learn" was the highest-rated acceptance statement (4.44 out of 5). Recognition accuracy was the main concern after use, but still below neutral on average.

### Against the targets

| Metric | Target | Result | Status |
|---|---|---|---|
| Test accuracy | 90% or more | 99.3% | Met |
| Macro F1 | 0.88 or more | 0.993 | Met |
| Wrong label at the 0.8 threshold | 3% or less | 0.1% | Met |
| Hybrid vs CNN softmax baseline | Equal or higher | 99.3% vs 99.0% | Met |
| False triggers (live) | 5% or less of hand frames | 15.5% | Not met |
| Median time per frame (live) | 100 ms or less | 74.5 ms | Met |
| Found and correct in dim light | 70% or more | 74.7% | Met |
| Functional tests | All pass | 14 of 14 | Met |
| Tasks completed without help | 80% per task | 3 of 5 tasks | Partly met |
| SUS score | 68 or more | 76.1 | Met |

### Where the evidence is

The scripts wrote these files, and they are in `hand-recognition/reports/`:

| Folder | What it shows | Start with |
|---|---|---|
| `step1/` | How often MediaPipe found the hand, per gesture and version folder | [`detection_report.csv`](hand-recognition/reports/step1/detection_report.csv) |
| `step2/` | Dataset sources, licences, class counts and the train / validation / test split | [`dataset_lineage.md`](hand-recognition/reports/step2/dataset_lineage.md) |
| `step3/` | CNN structure, training curves and validation check | [`training_curves.png`](hand-recognition/reports/step3/training_curves.png) |
| `step4/` | Cross-validation results, chosen settings, readable tree rules and validation scores | [`val_metrics.json`](hand-recognition/reports/step4/val_metrics.json) |
| `step5/` | Test scores, confusion matrices, version folder accuracy and the lighting test | [`summary.md`](hand-recognition/reports/step5/summary.md) |
| `false_trigger/` | The 300 s live test, with every unintended action | [`live_summary.json`](hand-recognition/reports/false_trigger/live_summary.json) |

Three things are kept out of the repository on purpose: sheets of sample hand photos from step 1, live camera logs and hand snapshots (`--log`, `--snap`), and the individual user test responses. The live speed figures come from one of those logs.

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
- The repository holds no gesture photos, camera logs or individual user test responses, only code, trained models and summary results.

## Known limitations

- **False triggers.** The kiosk accepted 15.5% of hand frames when no command was intended, above the 5% target.
- **Target users not yet tested.** No participants with accessibility challenges could be recruited, so the user test covers the general public only.
- **Small, controlled user test.** Nine participants in a quiet classroom, using gesture mode only, so the results cannot be generalised to all kiosk users or compared with touch.
- **Optimistic test split.** The public datasets have no person labels, so the same people can appear in train and test (see [Results](#results)).
- **Dim light.** Lighting was only simulated; 74.7% of dim-light hands were found and correctly classified, and real dim rooms may be harder.
- **Single user, laptop hardware.** Live tests were run by one person on a development laptop, not on kiosk hardware or with other people in view.
- **Static signs only.** Swipes, pointing and sign language are not supported, and customers cannot choose their own gestures.
- **Windows only.** The launcher and app window are written for Windows.

## Future work

- Test the kiosk with people who have accessibility challenges, ideally with a Malaysian Sign Language (BIM) interpreter present.
- Reduce false triggers: a longer hold for fist and open palm, accepting confirmed signs only inside the guide box, and ignoring hands in the background.
- Rebuild the dataset from many people of different ages, skin tones and hand sizes, with a person label on every image and real low-light photos.
- Move to kiosk hardware and convert the CNN to TensorFlow Lite, and review hold times to balance safety and speed.
- Make removing an item clearer, highlight the active gesture in the reference strip, and repeat the user test with more varied participants and both touch and gesture.

## Acknowledgements

- [MediaPipe](https://ai.google.dev/edge/mediapipe) by Google, for hand landmark detection
- [Tabler Icons](https://tabler.io/icons) (MIT licence)
- [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute, and Noto Sans SC by Google Fonts
- Gesture images from four Kaggle datasets, plus the author's own webcam photos for thumbs up and thumbs down:

  | Dataset | Author | Licence on Kaggle |
  |---|---|---|
  | [Hands and palm images dataset](https://www.kaggle.com/datasets/shyambhu/hands-and-palm-images-dataset), a copy of 11K Hands ([Afifi, 2019](https://doi.org/10.1007/s11042-019-7424-8)) | Shyambhu Mukherjee, 2020 | Open Database |
  | [Hand Gesture Detection System](https://www.kaggle.com/datasets/marusagar/hand-gesture-detection-system) | Sagar Maru, 2024 | Other (specified in description) |
  | [Hand Gesture Recognition Dataset (0-9, a-z)](https://www.kaggle.com/datasets/sravanacharan/hand-gesture-recognition-dataset-0-9a-z) | Sravana Charan, 2025 | CC BY-SA 4.0 |
  | [Hand Sign Gesture Dataset (A-Z and 0-9)](https://www.kaggle.com/datasets/debabratakuiry/hand-sign-gesture-dataset-az-and-09-25k-images) | Debabrata Kuiry, 2026 | MIT |

---

© 2026 Tiew Ying Er. Submitted for academic assessment at Sunway University. All rights reserved.