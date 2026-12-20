param([int]$Port=8080,[string]$BindAddress='127.0.0.1',[switch]$SkipBuild)
$repoRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$localDotnet=Join-Path $repoRoot '.tools\dotnet\dotnet.exe'
$localNode=Join-Path $repoRoot '.tools\node-v26.15.1-win-x64'
$dotnet=if(Test-Path $localDotnet){$localDotnet}else{'dotnet'}
if(Test-Path $localNode){$env:PATH="$localNode;$env:PATH"}
$env:DOTNET_CLI_HOME=Join-Path $repoRoot '.tools'
$env:NUGET_PACKAGES=Join-Path $repoRoot '.tools\nuget'
$env:DOTNET_CLI_TELEMETRY_OPTOUT='1'
$env:ASPNETCORE_ENVIRONMENT='Production'
$env:STOCKDISPLAY_URL="http://${BindAddress}:$Port"
if(-not $env:STOCKDISPLAY_DATA){$env:STOCKDISPLAY_DATA=Join-Path $env:LOCALAPPDATA 'StockDisplay'}
if(-not $SkipBuild){
  & npm.cmd run build --prefix (Join-Path $repoRoot 'frontend\web')
  if($LASTEXITCODE -ne 0){throw 'React build failed'}
  & $dotnet build (Join-Path $repoRoot 'backend\StockDisplay.Api\StockDisplay.Api.csproj') -c Release
  if($LASTEXITCODE -ne 0){throw '.NET build failed'}
}
& $dotnet (Join-Path $repoRoot 'backend\StockDisplay.Api\bin\Release\net10.0\StockDisplay.Api.dll')
