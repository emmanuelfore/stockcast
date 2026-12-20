param([int]$Port = 8080, [string]$HostAddress = '127.0.0.1')
$env:STOCKDISPLAY_PORT = "$Port"
$env:STOCKDISPLAY_HOST = $HostAddress
node (Join-Path $PSScriptRoot '..\backend\server.mjs')
