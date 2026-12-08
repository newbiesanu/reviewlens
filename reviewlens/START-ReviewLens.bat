@echo off
REM ReviewLens one-click backend starter - handles the nested folder from the zip
REM Put this file in C:\Users\Sanu\Downloads\reviewlens  (or Downloads) and double-click it.
REM Success line: ReviewLens backend listening on http://localhost:8787
REM Keep this window OPEN while you use ReviewLens. Close it to stop the backend.

setlocal
set "BACKEND="

if exist "%~dp0reviewlens\backend\server.js" set "BACKEND=%~dp0reviewlens\backend"
if not defined BACKEND if exist "%~dp0backend\server.js" set "BACKEND=%~dp0backend"
if not defined BACKEND if exist "%~dp0reviewlens\reviewlens\backend\server.js" set "BACKEND=%~dp0reviewlens\reviewlens\backend"
if not defined BACKEND if exist "C:\Users\Sanu\Downloads\reviewlens\reviewlens\backend\server.js" set "BACKEND=C:\Users\Sanu\Downloads\reviewlens\reviewlens\backend"
if not defined BACKEND if exist "C:\Users\Sanu\Downloads\reviewlens\backend\server.js" set "BACKEND=C:\Users\Sanu\Downloads\reviewlens\backend"

if not defined BACKEND (
  echo Could not find server.js. 
  echo Please put this file inside C:\Users\Sanu\Downloads\reviewlens and try again.
  echo Or send MARKI a screenshot of this window.
  pause
  exit /b 1
)

echo Found backend: %BACKEND%
cd /d "%BACKEND%"
echo Starting ReviewLens backend...
echo After it starts, test in Chrome: http://localhost:8787/health
echo.
node server.js
pause
