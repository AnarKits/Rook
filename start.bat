@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Rook needs Node.js to start.
  echo Install the LTS version from https://nodejs.org and run this file again.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\electron" (
  echo First run: downloading Electron. This takes a minute or two.
  call npm install
  if errorlevel 1 (
    echo.
    echo The download failed. Check your internet connection and run this file again.
    echo.
    pause
    exit /b 1
  )
)

echo Starting Rook. Close this window, or use the tray icon, to quit.
call npm start
if errorlevel 1 (
  echo.
  echo Rook stopped with an error. The lines above say why.
  echo.
  pause
)
