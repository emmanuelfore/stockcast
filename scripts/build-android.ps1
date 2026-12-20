$repoRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$tools=Join-Path $repoRoot '.tools'
$jdk=Get-ChildItem $tools -Directory -Filter 'jdk-17*' | Select-Object -First 1
if(-not $jdk){throw 'JDK 17 not installed in .tools'}
$env:JAVA_HOME=$jdk.FullName
$env:ANDROID_HOME=Join-Path $tools 'android-sdk'
$env:ANDROID_SDK_ROOT=$env:ANDROID_HOME
$gradle=Join-Path $tools 'gradle-8.9\bin\gradle.bat'
if(-not (Test-Path $gradle)){throw 'Gradle 8.9 not installed in .tools'}
$env:GRADLE_USER_HOME=Join-Path $tools 'gradle-home'
Push-Location (Join-Path $repoRoot 'android-tv')
try{& $gradle assembleDebug --no-daemon;if($LASTEXITCODE -ne 0){throw 'Android build failed'}}finally{Pop-Location}
