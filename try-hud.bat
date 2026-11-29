@echo off
setlocal
cd /d "%~dp0"

echo This fetches an EXPERIMENT: Rook as an overlay you call up and put away with one key.
echo It goes in its own folder, "rook-hud", beside this one. Your usual Rook is not changed.
echo Close Rook first if he is running. The first time, it downloads Electron again: a minute or two.
echo.
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\update.ps1" -Branch experiment-hud -Target "%~dp0..\rook-hud"
if errorlevel 1 (
  echo.
  echo The experiment was not fetched. The lines above say why. Your usual Rook is as he was.
  echo.
  pause
  exit /b 1
)

echo.
call "%~dp0..\rook-hud\start.bat"
