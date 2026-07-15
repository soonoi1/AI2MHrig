$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$entryPath = Join-Path $repoRoot 'apps\server\dist\apps\server\src\index.js'
$logDirectory = Join-Path $repoRoot 'storage\app-config'
$logPath = Join-Path $logDirectory 'lan-server.log'
$errorLogPath = Join-Path $logDirectory 'lan-server-error.log'

New-Item -ItemType Directory -Force -Path $logDirectory | Out-Null
Set-Location $repoRoot

if (-not (Test-Path -LiteralPath $entryPath)) {
  throw 'Production build is missing. Run npm run build first.'
}

$env:HOST = if ($env:HOST) { $env:HOST } else { '0.0.0.0' }
$env:PORT = if ($env:PORT) { $env:PORT } else { '8790' }

try {
  $health = Invoke-RestMethod -Uri "http://127.0.0.1:$($env:PORT)/api/health" -TimeoutSec 2
  if ($health.ok) {
    exit 0
  }
} catch {
  # No healthy server is running yet.
}

& 'C:\Program Files\nodejs\node.exe' $entryPath 1>> $logPath 2>> $errorLogPath
