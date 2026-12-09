; Rook's setup file. Packs the Windows app that electron-builder leaves in dist\win-unpacked.
; Build: makensis -DVERSION=0.18.0 installer/rook.nsi   (from the project folder)
; Installs for the one user, in their own folder: no administrator needed.

Unicode true
!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!define APP "Rook"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rook"

Name "${APP}"
OutFile "..\dist\Rook-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\Rook"
InstallDirRegKey HKCU "${UNINSTKEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Rook ${VERSION}"

!include "MUI2.nsh"
!define MUI_ICON "..\assets\icon.ico"
!define MUI_UNICON "..\assets\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install Rook ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Rook is a companion for Path of Exile 2: a crow at the edge of your screen who checks gear and coaches crafting.$\r$\n$\r$\nHe never reads the game's memory, and the only thing he presses in the game is its own copy key, once, when you press his. He reads the game's log, what you copy, and the build you save in Path of Building.$\r$\n$\r$\nRook is a fan-made tool, not affiliated with or endorsed by Grinding Gear Games.$\r$\n$\r$\nIf Rook is running, close him from his tray icon before you go on."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Rook.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Start Rook now (he opens on Getting started)"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Rook"
VIAddVersionKey "FileDescription" "Rook setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Fan-made, not affiliated with Grinding Gear Games"

Section "Rook"
  SetOutPath "$INSTDIR"
  ; An update started from inside Rook (/S, no questions) runs while he is still closing: wait for his
  ; program file to come free, up to about fifteen seconds, before replacing anything.
  IfSilent 0 rookClosed
  StrCpy $0 0
  waitForRook:
    ClearErrors
    Delete "$INSTDIR\Rook.exe"
    IfErrors 0 rookClosed
    IntOp $0 $0 + 1
    IntCmp $0 60 rookStillOpen
    Sleep 250
    Goto waitForRook
  rookStillOpen:
    ; He never closed: change nothing rather than half-replace him.
    Abort
  rookClosed:
  ; An update replaces the program; the player's settings live in %APPDATA%\Rook and are left alone.
  RMDir /r "$INSTDIR\resources"
  File /r "..\dist\win-unpacked\*.*"
  File "..\assets\icon.ico"
  WriteUninstaller "$INSTDIR\Uninstall Rook.exe"

  CreateShortcut "$DESKTOP\Rook.lnk" "$INSTDIR\Rook.exe" "" "$INSTDIR\icon.ico"
  CreateShortcut "$SMPROGRAMS\Rook.lnk" "$INSTDIR\Rook.exe" "" "$INSTDIR\icon.ico"

  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "Rook"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "Rook"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall Rook.exe"'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  WriteRegStr HKCU "${UNINSTKEY}" "URLInfoAbout" "https://github.com/AnarKits/Rook"
  ; Installed without questions (an update from inside Rook): start the new Rook, as the last page would have.
  IfSilent 0 +2
    Exec '"$INSTDIR\Rook.exe"'
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\Rook.lnk"
  Delete "$SMPROGRAMS\Rook.lnk"
  ; "Start Rook when Windows starts", if it was switched on.
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "rook.overlay"
  ; Only the program. Settings and the log in %APPDATA%\Rook stay, in case Rook is installed again.
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
SectionEnd
