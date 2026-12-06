@echo off
setlocal
cd /d "%~dp0"

echo This fetches an EXPERIMENT: Path of Building's own numbers for an item you copy.
echo It goes in its own folder, "rook-pob", beside this one. Your usual Rook is not changed.
echo Close Rook first if he is running. It is a bigger download than usual (about 40 MB),
echo and the first time it downloads Electron again: a few minutes.
echo.
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\update.ps1" -Branch experiment-pob -Target "%~dp0..\rook-pob"
if errorlevel 1 (
  echo.
  echo The experiment was not fetched. The lines above say why. Your usual Rook is as he was.
  echo.
  pause
  exit /b 1
)

echo.
call "%~dp0..\rook-pob\start.bat"
