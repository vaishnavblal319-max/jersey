@echo off
cd /d "%~dp0"
echo Starting Atelier Pitch Jersey Studio...
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 http://127.0.0.1:3456/api/health; exit 0 } catch { exit 1 }"
if %errorlevel% neq 0 (
  start "Atelier Pitch Jersey Studio" cmd /k "node server.mjs"
  timeout /t 2 /nobreak >nul
)
start "" "http://127.0.0.1:3456"
echo Opened http://127.0.0.1:3456 in your browser.
