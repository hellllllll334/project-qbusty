; Project Qbusty one-click installer (per-user, no admin needed)
Unicode true
SetCompressor /SOLID lzma
!define APPNAME "Project Qbusty"
!define EXE "Project Qbusty.exe"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ProjectQbusty"
Name "${APPNAME}"
OutFile "..\dist\Project-Qbusty-Setup.exe"
Icon "..\build\icon.ico"
UninstallIcon "..\build\icon.ico"
InstallDir "$LOCALAPPDATA\Programs\Project Qbusty"
RequestExecutionLevel user
ShowInstDetails nevershow
ShowUninstDetails nevershow
AutoCloseWindow true
BrandingText "tesco_334"
VIProductVersion "1.0.0.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "${APPNAME} installer"
VIAddVersionKey "CompanyName" "tesco_334"
VIAddVersionKey "LegalCopyright" "tesco_334"
VIAddVersionKey "FileVersion" "1.0.0"
VIAddVersionKey "ProductVersion" "1.0.0"
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Section "Install"
  ; close a running copy first so files can be replaced
  nsExec::Exec 'taskkill /F /IM "${EXE}" /T'
  Sleep 800
  SetOutPath "$INSTDIR"
  File /r "..\dist\win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Uninstall Project Qbusty.exe"
  CreateShortCut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortCut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  CreateShortCut "$SMPROGRAMS\${APPNAME}\Uninstall ${APPNAME}.lnk" "$INSTDIR\Uninstall Project Qbusty.exe"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "tesco_334"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "1.0.0"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall Project Qbusty.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  Exec '"$INSTDIR\${EXE}"'
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM "${EXE}" /T'
  Sleep 800
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
  ; your bots and settings in %APPDATA%\ProjectQbusty are kept
SectionEnd
