Unicode True
RequestExecutionLevel user
Name "StockDisplay"
OutFile "${InstallerOut}"
InstallDir "$LOCALAPPDATA\Programs\StockDisplay"
SetCompressor /SOLID lzma
SetCompressorDictSize 64
ShowInstDetails show
ShowUninstDetails show

Page directory
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Section "Install"
  IfFileExists "$INSTDIR\Stop-StockDisplay.ps1" 0 +2
    ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\Stop-StockDisplay.ps1"'
  SetOutPath "$INSTDIR"
  File /r "${StageDir}\*"
  CreateDirectory "$SMPROGRAMS\StockDisplay"
  CreateShortCut "$SMPROGRAMS\StockDisplay\Open Admin.lnk" "$INSTDIR\Launch-Admin.cmd" "" "$INSTDIR\StockDisplay.Api.exe"
  CreateShortCut "$SMPROGRAMS\StockDisplay\Start for TV LAN (private network only).lnk" "$INSTDIR\Launch-TV-LAN.cmd" "" "$INSTDIR\StockDisplay.Api.exe"
  CreateShortCut "$SMPROGRAMS\StockDisplay\Stop server.lnk" "$INSTDIR\Stop-StockDisplay.cmd"
  CreateShortCut "$SMPROGRAMS\StockDisplay\Client setup notes.lnk" "$INSTDIR\CLIENT-SETUP.txt"
  CreateShortCut "$SMPROGRAMS\StockDisplay\Uninstall.lnk" "$INSTDIR\Uninstall.exe"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
SectionEnd

Section "Uninstall"
  IfFileExists "$INSTDIR\Stop-StockDisplay.ps1" 0 +2
    ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\Stop-StockDisplay.ps1"'
  Delete "$SMPROGRAMS\StockDisplay\Open Admin.lnk"
  Delete "$SMPROGRAMS\StockDisplay\Start for TV LAN (private network only).lnk"
  Delete "$SMPROGRAMS\StockDisplay\Stop server.lnk"
  Delete "$SMPROGRAMS\StockDisplay\Client setup notes.lnk"
  Delete "$SMPROGRAMS\StockDisplay\Uninstall.lnk"
  RMDir "$SMPROGRAMS\StockDisplay"
  RMDir /r "$INSTDIR"
SectionEnd
