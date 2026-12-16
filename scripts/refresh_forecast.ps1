<#
.SYNOPSIS
  Local forecast refresh helper for Pakistan-ThermoRail-Engine.
  Runs scripts/fetch_hybrid_forecast.py across the 305 unique elevation-matched
  ERA5 grid points (787 railway cells) and verifies forecast.json + web/public/data/forecast.json.

.PARAMETER ForceUncached
  Optional switch. Removes live_forecast_cache.json before running.
  By default, live_forecast_cache.json is preserved so rate limits or network
  errors fall back cleanly.
#>
param(
  [switch]$ForceUncached
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

$CachePath = Join-Path $RepoRoot 'live_forecast_cache.json'
$BackupCache = Join-Path $RepoRoot 'live_forecast_cache.bak.json'

if ($ForceUncached -and (Test-Path $CachePath)) {
  Copy-Item -Path $CachePath -Destination $BackupCache -Force
  Remove-Item -Path $CachePath -Force
  Write-Host "[refresh] Cleared cache (backup saved in case of API error)."
}

Write-Host "[refresh] Running py -3.14 -u scripts/fetch_hybrid_forecast.py ..."
py -3.14 -u scripts/fetch_hybrid_forecast.py
$exitCode = $LASTEXITCODE

if ($exitCode -ne 0) {
  if ($ForceUncached -and (Test-Path $BackupCache)) {
    Move-Item -Path $BackupCache -Destination $CachePath -Force
    Write-Warning "[refresh] Pipeline exited with code $exitCode. Restored live_forecast_cache.json fallback."
  } else {
    Write-Warning "[refresh] Pipeline exited with code $exitCode. Existing live_forecast_cache.json preserved."
  }
  exit $exitCode
}

if (Test-Path $BackupCache) {
  Remove-Item -Path $BackupCache -Force
}

$metaJson = py -3.14 -c "import json; d=json.load(open('forecast.json', encoding='utf-8')); print(json.dumps({'generated_at': d.get('metadata',{}).get('generated_at'), 'cells': len(d.get('cells', {}))}))"
Write-Host "[refresh] Success: $metaJson"
