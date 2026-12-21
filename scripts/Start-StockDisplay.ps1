param([switch]$OpenAdmin,[switch]$LanMode)
$ErrorActionPreference='Stop'
$installDir=Split-Path -Parent $MyInvocation.MyCommand.Path
$server=Join-Path $installDir 'StockDisplay.Api.exe'
if(-not (Test-Path -LiteralPath $server)){throw "StockDisplay server not found: $server"}
$listenUrl=if($LanMode){'http://0.0.0.0:8080'}else{'http://127.0.0.1:8080'}
$adminUrl='http://127.0.0.1:8080/admin'
$healthUrl='http://127.0.0.1:8080/api/health'
$dataDir=if($env:STOCKDISPLAY_DATA){[IO.Path]::GetFullPath($env:STOCKDISPLAY_DATA)}else{Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'StockDisplay'}
$modeFile=Join-Path $dataDir 'server-bind-url.txt'
$healthy=$false
try{$health=Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2;$healthy=$health.platform -eq '.NET 10'}catch{}
if(-not $healthy){
  $listener=Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue
  if($listener){throw 'Port 8080 is already used by another app. Close that app, then start StockDisplay again.'}
  New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
  $env:STOCKDISPLAY_URL=$listenUrl
  Start-Process -FilePath $server -WorkingDirectory $installDir -WindowStyle Hidden
  for($i=0;$i -lt 30;$i++){
    Start-Sleep -Seconds 1
    try{$health=Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2;if($health.platform -eq '.NET 10'){$healthy=$true;break}}catch{}
  }
  if($healthy){Set-Content -LiteralPath $modeFile -Value $listenUrl -Encoding ascii}
}
elseif($LanMode -and ((-not (Test-Path -LiteralPath $modeFile)) -or ((Get-Content -LiteralPath $modeFile -Raw).Trim() -ne $listenUrl))){
  throw 'StockDisplay is already running in a different or unknown network mode. Stop it first with Stop-StockDisplay.cmd, then launch with the TV LAN option.'
}
if(-not $healthy){throw 'StockDisplay did not start. Check that port 8080 is available.'}
if($OpenAdmin){Start-Process $adminUrl}
