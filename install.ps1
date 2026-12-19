#requires -Version 5.1
<#
.SYNOPSIS
  One-command local installer for the Avatar studio on Windows.

.DESCRIPTION
  Creates backend/.venv, installs the backend package, installs and builds the web studio,
  creates .env from .env.example when missing, and prints how to start the studio.

.PARAMETER NoWeb
  Skip the web studio build (API only).

.PARAMETER Force
  Recreate backend/.venv before installing.
#>
[CmdletBinding()]
param(
  [switch]$NoWeb,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

function Require-Command([string]$name, [string]$hint) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
    throw "Missing '$name'. $hint"
  }
}

Require-Command 'python' 'Install Python 3.11+ from https://www.python.org/downloads/ and reopen the terminal.'
$pythonVersion = & python -c "import sys; print('.'.join(map(str, sys.version_info[:2])))"
$parts = $pythonVersion.Split('.')
if ([int]$parts[0] -lt 3 -or ([int]$parts[0] -eq 3 -and [int]$parts[1] -lt 11)) {
  throw "Python 3.11+ is required (found $pythonVersion)."
}

$venv = Join-Path $root 'backend\.venv'
if ($Force -and (Test-Path $venv)) {
  Remove-Item -Recurse -Force $venv
}
if (-not (Test-Path $venv)) {
  Write-Host "Creating backend virtual environment..."
  & python -m venv $venv
}
$python = Join-Path $venv 'Scripts\python.exe'
Write-Host "Installing the Avatar backend..."
& $python -m pip install --upgrade pip --quiet
& $python -m pip install -e "$root\backend[dev]"
if ($LASTEXITCODE -ne 0) { throw 'Backend install failed.' }

if (-not $NoWeb) {
  Require-Command 'node' 'Install Node.js 20+ from https://nodejs.org/ and reopen the terminal.'
  Require-Command 'npm' 'npm ships with Node.js 20+.'
  Push-Location (Join-Path $root 'web')
  try {
    Write-Host 'Installing web studio dependencies...'
    & npm ci
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
    Write-Host 'Building the web studio...'
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Web build failed.' }
  } finally {
    Pop-Location
  }
}

$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) {
  Copy-Item (Join-Path $root '.env.example') $envFile
  Write-Host 'Created .env from .env.example — edit it to add an LLM key or GPU worker.'
}

Write-Host ''
Write-Host 'Avatar is ready. Start it with:' -ForegroundColor Green
Write-Host "  cd `"$root`""
if (Test-Path (Join-Path $root 'web\dist')) {
  Write-Host "  .\backend\.venv\Scripts\avatar.exe serve --web-dist `"$root\web\dist`""
} else {
  Write-Host '  .\backend\.venv\Scripts\avatar.exe serve'
}
Write-Host 'Then open http://127.0.0.1:8787 (or run `npm run dev` in web/ for hot reload on :5173).'
Write-Host "Health check: .\backend\.venv\Scripts\avatar.exe doctor"
