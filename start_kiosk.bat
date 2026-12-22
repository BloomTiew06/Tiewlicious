@echo off
rem Double-click to start the whole kiosk. Options are listed in start_kiosk.py.
cd /d "%~dp0"
if exist "hand-recognition\.venv\Scripts\python.exe" (
  "hand-recognition\.venv\Scripts\python.exe" start_kiosk.py %*
) else (
  python start_kiosk.py %*
)
pause
