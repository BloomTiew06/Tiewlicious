@echo off
rem Double-click to start the whole kiosk: gesture recogniser + kiosk screens + browser.
rem Add --kiosk for full screen (UAT), or --touch-only for no camera. See start_kiosk.py.
cd /d "%~dp0"
if exist "hand-recognition\.venv\Scripts\python.exe" (
  "hand-recognition\.venv\Scripts\python.exe" start_kiosk.py %*
) else (
  python start_kiosk.py %*
)
pause
