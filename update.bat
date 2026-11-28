@echo off
setlocal
cd /d "%~dp0"

echo Fetching the newest Rook. Close Rook first if he is running.
echo.
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\update.ps1"
if errorlevel 1 (
  echo.
  echo The update did not finish. Nothing you had is lost: Rook is as he was.
  echo The lines above say why.
  echo.
  pause
  exit /b 1
)

echo.
call "%~dp0start.bat"
