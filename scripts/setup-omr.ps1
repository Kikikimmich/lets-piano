$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$omrRoot = Join-Path $projectRoot '.omr'
New-Item -ItemType Directory -Path $omrRoot -Force | Out-Null
$installer = Join-Path $omrRoot 'Audiveris-5.11.0.msi'
$expectedHash = '5F1B4E96A12C53C7DA426814B76E599363C4181E291855996E0A6878DDA95F71'
if (!(Test-Path -LiteralPath $installer)) {
    Write-Host 'Downloading Audiveris 5.11.0 from its official GitHub release...'
    Invoke-WebRequest -Uri 'https://github.com/Audiveris/audiveris/releases/download/5.11.0/Audiveris-5.11.0-windowsConsole-x86_64.msi' -OutFile $installer
}
$hashStream = [System.IO.File]::OpenRead($installer)
try { $actualHash = [BitConverter]::ToString([System.Security.Cryptography.SHA256]::Create().ComputeHash($hashStream)).Replace('-', '') }
finally { $hashStream.Dispose() }
if ($actualHash -ne $expectedHash) {
    throw 'Installer SHA-256 mismatch. Delete .omr/Audiveris-5.11.0.msi and retry.'
}
Write-Host 'Extracting locally (no system-wide installation)...'
$extractRoot = Join-Path $omrRoot 'engine'
$process = Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/a', ('"' + $installer + '"'), '/qn', ('TARGETDIR="' + $extractRoot + '"')) -WindowStyle Hidden -Wait -PassThru
if ($process.ExitCode -ne 0) { throw "MSI extraction failed: $($process.ExitCode)" }
$binary = Get-ChildItem -LiteralPath $extractRoot -Filter Audiveris.exe -Recurse | Select-Object -First 1
if (!$binary) { throw 'Audiveris.exe not found after extraction.' }
Write-Host "Ready: $($binary.FullName)"
Write-Host 'Refresh P&NO to start importing PDF scores.'
