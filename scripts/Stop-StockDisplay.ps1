$ErrorActionPreference='Stop'
$server=(Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) 'StockDisplay.Api.exe')
Get-CimInstance Win32_Process -Filter "Name='StockDisplay.Api.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.ExecutablePath -eq $server } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
$dataDir=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'StockDisplay'
Remove-Item -LiteralPath (Join-Path $dataDir 'server-bind-url.txt') -Force -ErrorAction SilentlyContinue
