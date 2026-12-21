param([switch]$SkipFrontendBuild)
$ErrorActionPreference='Stop'
$repoRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$dotnet=Join-Path $repoRoot '.tools\dotnet\dotnet.exe'
if(-not (Test-Path $dotnet)){$dotnet='dotnet'}
$env:DOTNET_CLI_HOME=Join-Path $repoRoot '.tools'
$env:NUGET_PACKAGES=Join-Path $repoRoot '.tools\nuget'
$env:DOTNET_CLI_TELEMETRY_OPTOUT='1'
$env:DOTNET_SKIP_FIRST_TIME_EXPERIENCE='1'
$stage=Join-Path $repoRoot '.tools\publish\win-x64'
$outputDir=Join-Path $repoRoot '..\..\outputs'
New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
$outputDir=(Resolve-Path $outputDir).Path
$archive=Join-Path $outputDir 'StockDisplay-Portable-win-x64.zip'
$installer=Join-Path $outputDir 'StockDisplay-Setup-win-x64.exe'
$makensis=Join-Path $repoRoot '.tools\nsis\nsis-3.12\Bin\makensis.exe'
if(-not $SkipFrontendBuild){
  & npm.cmd run build --prefix (Join-Path $repoRoot 'frontend\web')
  if($LASTEXITCODE -ne 0){throw 'Frontend build failed'}
}
if(Test-Path $stage){Remove-Item -LiteralPath $stage -Recurse -Force}
New-Item -ItemType Directory -Path $stage -Force | Out-Null
& $dotnet publish (Join-Path $repoRoot 'backend\StockDisplay.Api\StockDisplay.Api.csproj') -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -o $stage
if($LASTEXITCODE -ne 0){throw '.NET self-contained publish failed'}
Copy-Item (Join-Path $PSScriptRoot 'Start-StockDisplay.ps1') $stage
Copy-Item (Join-Path $PSScriptRoot 'Stop-StockDisplay.ps1') $stage
Copy-Item (Join-Path $PSScriptRoot 'Launch-Admin.cmd') $stage
Copy-Item (Join-Path $PSScriptRoot 'Launch-TV-LAN.cmd') $stage
Copy-Item (Join-Path $PSScriptRoot 'Stop-StockDisplay.cmd') $stage
Copy-Item (Join-Path $repoRoot 'packaging\CLIENT-SETUP.txt') $stage
Copy-Item (Join-Path $repoRoot 'packaging\install-client.ps1') $stage
New-Item -ItemType Directory -Path (Split-Path $archive -Parent) -Force | Out-Null
if(Test-Path $archive){Remove-Item -LiteralPath $archive -Force}
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $archive -CompressionLevel Optimal
try {
  & $makensis "/DStageDir=$stage" "/DInstallerOut=$installer" (Join-Path $repoRoot 'packaging\stockdisplay.nsi')
  if($LASTEXITCODE -ne 0){throw 'NSIS installer build failed'}
} catch {
  Write-Warning "NSIS could not start; building a self-contained setup launcher instead: $($_.Exception.Message)"
  $setupOut=Join-Path $repoRoot '.tools\setup-publish'
  if(Test-Path $setupOut){Remove-Item -LiteralPath $setupOut -Recurse -Force}
  & $dotnet publish (Join-Path $repoRoot 'packaging\bootstrapper\StockDisplay.Setup.csproj') -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true "-p:PayloadZip=$archive" -o $setupOut
  if($LASTEXITCODE -ne 0){throw 'Self-contained Windows setup build failed'}
  Copy-Item (Join-Path $setupOut 'StockDisplay-Setup.exe') $installer -Force
}
Get-Item $installer | Select-Object FullName,Length
Get-Item $archive | Select-Object FullName,Length
