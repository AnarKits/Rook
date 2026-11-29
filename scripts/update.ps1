# Brings this folder up to the newest Rook: downloads the source from Rook's page on GitHub, copies it over
# what is here, and installs anything new it needs. Run by update.bat (a double-click); nothing runs by itself.
# Your settings are not in this folder (they are in %APPDATA%\Rook), so they are untouched. A file in data\
# you changed by hand is replaced by the new one.
param(
  # Which branch of Rook's repository to fetch (update.bat: main; try-hud.bat: an experiment).
  [string]$Branch = 'main',
  # Where to put it; empty means this folder. An experiment goes in a folder of its own, beside this one.
  [string]$Target = ''
)
$ErrorActionPreference = 'Stop'
if ($Branch -notmatch '^[A-Za-z0-9._-]+$') { Write-Host 'That is not a branch name.'; exit 1 }
$here = Split-Path -Parent $PSScriptRoot
if ($Target) {
  if (-not (Test-Path $Target)) { New-Item -ItemType Directory -Path $Target | Out-Null }
  $here = (Resolve-Path $Target).Path
}
$source = "https://github.com/AnarKits/rook/archive/refs/heads/$Branch.zip"
$tmp = Join-Path $env:TEMP ('rook-update-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $ProgressPreference = 'SilentlyContinue'
  Invoke-WebRequest -UseBasicParsing -Uri $source -OutFile (Join-Path $tmp 'rook.zip')
  Expand-Archive -Path (Join-Path $tmp 'rook.zip') -DestinationPath $tmp
  $new = Get-ChildItem -Path $tmp -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'package.json') } | Select-Object -First 1
  if (-not $new) { throw 'The download does not look like Rook (no package.json in it).' }
  $newPackage = Get-Content (Join-Path $new.FullName 'package.json') -Raw | ConvertFrom-Json
  if ($newPackage.name -ne 'rook-overlay') { throw 'The download does not look like Rook.' }

  $oldVersion = 'none'
  $oldNeeds = ''
  $oldFile = Join-Path $here 'package.json'
  if (Test-Path $oldFile) {
    $oldPackage = Get-Content $oldFile -Raw | ConvertFrom-Json
    $oldVersion = $oldPackage.version
    $oldNeeds = ($oldPackage.devDependencies | ConvertTo-Json -Compress) + ($oldPackage.dependencies | ConvertTo-Json -Compress)
  }
  $newNeeds = ($newPackage.devDependencies | ConvertTo-Json -Compress) + ($newPackage.dependencies | ConvertTo-Json -Compress)

  if ($oldVersion -eq $newPackage.version) {
    Write-Host "Rook $oldVersion is already the newest."
  } else {
    # Copy the new files over the old. Nothing is deleted, and node_modules is left alone.
    robocopy $new.FullName $here /E /NFL /NDL /NJH /NJS /NP /XD node_modules dist .git | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copying the new files failed (robocopy said $LASTEXITCODE). Is Rook still running?" }
    Write-Host "Rook $oldVersion is now Rook $($newPackage.version)."
    if ($oldNeeds -ne $newNeeds -and (Test-Path (Join-Path $here 'node_modules'))) {
      Write-Host 'This version needs a newer Electron. Downloading it: a minute or two.'
      Push-Location $here
      try { & npm install; if ($LASTEXITCODE -ne 0) { throw 'npm install failed. Check your internet connection and run update.bat again.' } } finally { Pop-Location }
    }
  }
  exit 0
} catch {
  Write-Host ''
  Write-Host ('Update failed: ' + $_.Exception.Message)
  exit 1
} finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
