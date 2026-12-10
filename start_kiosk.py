"""Start the whole Tiewlicious kiosk with one command (or double-click start_kiosk.bat).

What it starts, in one window:
  1. the gesture recogniser, hand-recognition/gesture_server.py (MediaPipe, CNN, Decision Tree).
     Its camera stays OFF until the customer says "Yes, use gestures" (proposal 3.2 and 3.6).
  2. the kiosk screens, served from gesture-kiosk/dist at http://localhost:8080.
     They are rebuilt first if anything in gesture-kiosk/src changed since the last build.
  3. the kiosk in its own desktop app window ("Tiewlicious Kiosk"), with no browser tabs or address bar.
     This uses pywebview (Microsoft Edge WebView2, built into Windows). Without pywebview it falls
     back to an Edge or Chrome app window.
Closing the kiosk window, or Ctrl+C in the terminal, stops everything and releases the camera.

  python start_kiosk.py                     normal window (development, demos)
  python start_kiosk.py --kiosk             full screen, no browser bars (UAT). Alt+F4 to leave.
  python start_kiosk.py --touch-only        screens only, no camera or recogniser
  python start_kiosk.py --log reports/live_latency.csv     any other option goes to gesture_server.py

The recogniser always runs with hand-recognition/.venv, where TensorFlow and MediaPipe are
installed. pywebview is in hand-recognition/requirements.txt (pip install pywebview).
"""
from __future__ import annotations

import argparse
import functools
import http.server
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
KIOSK = ROOT / "gesture-kiosk"
RECOGNISER = ROOT / "hand-recognition"


def needs_build(kiosk: Path) -> bool:
    """True when dist/ is missing or older than any file the build uses."""
    built = kiosk / "dist" / "index.html"
    if not built.exists():
        return True
    sources = [*(kiosk / "src").rglob("*"), kiosk / "index.html", kiosk / "package.json", kiosk / "vite.config.js"]
    newest = max((p.stat().st_mtime for p in sources if p.is_file()), default=0)
    return newest > built.stat().st_mtime


def packages_installed(kiosk: Path) -> bool:
    """True when the kiosk's packages are really installed (Vite is there), not just a node_modules folder."""
    tools = kiosk / "node_modules" / ".bin"
    return (tools / "vite.cmd").exists() or (tools / "vite").exists()


def use_last_build(kiosk: Path, why: str) -> None:
    if (kiosk / "dist" / "index.html").exists():
        print(f"{why}\nUsing the last working build in gesture-kiosk/dist (your newest screen changes are not in it).")
        return
    raise SystemExit(why)


def build(kiosk: Path) -> None:
    npm = shutil.which("npm.cmd") or shutil.which("npm")
    if npm is None:
        use_last_build(kiosk, "Node.js was not found, so the kiosk screens could not be rebuilt (install Node.js).")
        return
    if not packages_installed(kiosk):
        print("Installing the kiosk's packages (first run, or the last install was incomplete)...")
        if subprocess.run([npm, "ci"], cwd=kiosk).returncode != 0:
            use_last_build(kiosk, "Installing the packages failed (message above). Check the internet connection, "
                                  "close any other window using gesture-kiosk, then run this again.")
            return
    print("Building the kiosk screens...")
    if subprocess.run([npm, "run", "build"], cwd=kiosk, stdout=subprocess.DEVNULL).returncode != 0:
        use_last_build(kiosk, "Building the kiosk screens failed (message above).")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):          # one line per file request would bury the recogniser's messages
        pass


def serve(directory: Path, port: int) -> http.server.ThreadingHTTPServer:
    handler = functools.partial(QuietHandler, directory=str(directory))
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    except OSError:
        raise SystemExit(f"Port {port} is already in use. Close the other kiosk window, or use --port.")
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def recogniser_python(recogniser: Path) -> str:
    """The venv's Python (has TensorFlow and MediaPipe); falls back to the Python running this file."""
    for exe in (recogniser / ".venv" / "Scripts" / "python.exe", recogniser / ".venv" / "bin" / "python"):
        if exe.exists():
            return str(exe)
    return sys.executable


def find_browser() -> str | None:
    """Edge or Chrome, for a clean app window or full-screen kiosk mode."""
    names = ["msedge", "chrome", "google-chrome", "chromium", "chromium-browser"]
    known = [Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
             Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
             Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")]
    found = [shutil.which(n) for n in names] + [str(p) for p in known if p.exists()]
    return next((f for f in found if f), None)


def screen_size(webview) -> tuple[float, float] | None:
    """The screen size in the same units as window sizes (Windows display scaling applied, so a
    1920 x 1080 laptop at 150% gives 1280 x 720). Reading it in real pixels instead made the window
    bigger than the screen, so Windows showed it as if maximised."""
    if sys.platform == "win32":
        try:
            import ctypes
            user32, gdi32 = ctypes.windll.user32, ctypes.windll.gdi32
            dc = user32.GetDC(0)
            width, height = gdi32.GetDeviceCaps(dc, 118), gdi32.GetDeviceCaps(dc, 117)  # real pixels
            user32.ReleaseDC(0, dc)
            scale = ctypes.windll.shcore.GetScaleFactorForDevice(0) / 100 or 1.0   # e.g. 1.5 at 150%
            return width / scale, height / scale
        except Exception:
            pass
    try:
        screen = webview.screens[0]
        return screen.width, screen.height
    except Exception:
        return None


# ---- window size and position: change these to try other sizes --------------------------------
WINDOW_HEIGHT = 0.9      # window height as a share of the screen height
WINDOW_SHAPE = 0.62      # window width / height (the kiosk itself is 9:16 = 0.5625, so a bit of side space)
WINDOW_FALLBACK = (600, 960)   # used only if the screen size cannot be read


def window_place(webview) -> tuple[int, int, int | None, int | None]:
    """Window width, height and top-left corner (x, y), so it opens in the middle of the screen.
    x and y are worked out here instead of left to the window library: its own centring is
    done before Windows display scaling resizes the window, which left it off centre."""
    size = screen_size(webview)
    if size is None:
        return (*WINDOW_FALLBACK, None, None)
    screen_w, screen_h = size
    h = int(min(screen_h * WINDOW_HEIGHT, screen_w * WINDOW_HEIGHT / WINDOW_SHAPE))
    w = round(h * WINDOW_SHAPE)
    return w, h, max(0, int((screen_w - w) / 2)), max(0, int((screen_h - h) / 2))


def app_window(url: str, full_screen: bool):
    """The kiosk as a desktop app window. Returns a function that shows it and waits until it is
    closed, or None when pywebview is not installed."""
    try:
        import webview
    except ImportError:
        return None
    width, height, x, y = window_place(webview)
    webview.create_window("Tiewlicious Kiosk", url, width=width, height=height, x=x, y=y,
                          fullscreen=full_screen, background_color="#1f1c19")
    return webview.start


def open_browser(url: str, full_screen: bool) -> subprocess.Popen | None:
    exe = find_browser()
    if exe is None:
        webbrowser.open(url)
        return None
    # Own profile, so the window opens as its own app even if the browser is already running
    profile = Path(tempfile.gettempdir()) / "tiewlicious-kiosk-browser"
    args = [exe, f"--user-data-dir={profile}", "--no-first-run", "--no-default-browser-check"]
    width, height, x, y = window_place(None)
    place = [f"--window-size={width},{height}"] + ([f"--window-position={x},{y}"] if x is not None else [])
    args += ["--kiosk", url, "--edge-kiosk-type=fullscreen"] if full_screen else [f"--app={url}", *place]
    return subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--kiosk", action="store_true", help="full screen with no browser bars (Alt+F4 to leave)")
    ap.add_argument("--touch-only", action="store_true", help="screens only: no recogniser, no camera")
    ap.add_argument("--no-browser", action="store_true", help="open no window (open the address yourself)")
    ap.add_argument("--browser", action="store_true", help="use an Edge or Chrome window instead of the app window")
    ap.add_argument("--port", type=int, default=8080, help="port for the kiosk screens (default 8080)")
    args, recogniser_args = ap.parse_known_args(argv)

    if needs_build(KIOSK):
        build(KIOSK)
    web = serve(KIOSK / "dist", args.port)
    url = f"http://localhost:{args.port}"

    server = None
    if not args.touch_only:
        server = subprocess.Popen([recogniser_python(RECOGNISER), "gesture_server.py", *recogniser_args],
                                  cwd=RECOGNISER)
    app = None if args.no_browser or args.browser else app_window(url, args.kiosk)
    if app is None and not args.no_browser and not args.browser:
        print("pywebview is not installed, so the kiosk opens in a browser window instead "
              "(pip install pywebview for the app window).")
    browser = None if app or args.no_browser else open_browser(url, args.kiosk)
    print(f"\nKiosk running at {url}" + ("" if server else " (touch only)"))
    print("The camera turns on only after 'Yes, use gestures'. Close the kiosk window or press Ctrl+C "
          "here to stop everything.\n")
    try:
        if app:
            app()                          # shows the app window and waits until it is closed
            return
        while server is None or server.poll() is None:
            time.sleep(0.5)
        print("\nThe gesture recogniser stopped (see its message above). Touch still works in the kiosk window.")
        while True:
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        print("Stopping...")
        for proc in (server, browser):
            if proc is not None and proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
        web.shutdown()


if __name__ == "__main__":
    main()
