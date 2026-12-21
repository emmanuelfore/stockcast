$ErrorActionPreference='Stop'
$source=$PSScriptRoot
$install=Join-Path $env:LOCALAPPDATA 'Programs\StockDisplay'
$startMenu=Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\StockDisplay'
New-Item -ItemType Directory -Path $install,$startMenu -Force | Out-Null
Get-ChildItem -LiteralPath $source -File | Where-Object Name -ne 'install-client.ps1' | Copy-Item -Destination $install -Force
$uninstall=@'
$ErrorActionPreference='SilentlyContinue'
Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like "$env:LOCALAPPDATA\Programs\StockDisplay\*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
$startMenu=Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\StockDisplay'
Remove-Item -LiteralPath $startMenu -Recurse -Force
Remove-Item -LiteralPath (Join-Path $PSScriptRoot 'Uninstall-StockDisplay.ps1') -Force
Remove-Item -LiteralPath $PSScriptRoot -Recurse -Force
'@
Set-Content -LiteralPath (Join-Path $install 'Uninstall-StockDisplay.ps1') -Value $uninstall -Encoding UTF8
$shell=New-Object -ComObject WScript.Shell
foreach($item in @(@('Open Admin.lnk','Launch-Admin.cmd'),@('Start for TV LAN (private network only).lnk','Launch-TV-LAN.cmd'),@('Stop server.lnk','Stop-StockDisplay.cmd'),@('Uninstall.lnk','Uninstall-StockDisplay.ps1'))){
  $shortcut=$shell.CreateShortcut((Join-Path $startMenu $item[0]))
  if($item[1] -like '*.ps1'){$shortcut.TargetPath=Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe';$shortcut.Arguments='-NoProfile -ExecutionPolicy Bypass -File "'+(Join-Path $install $item[1])+'"'}else{$shortcut.TargetPath=Join-Path $install $item[1]}
  $shortcut.WorkingDirectory=$install
  $shortcut.Save()
}
Start-Process explorer.exe $startMenu
