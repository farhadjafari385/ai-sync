# Single-command bootstrap for ai-sync (Windows PowerShell 5.1 / 7+).
# Usage:
#   irm https://raw.githubusercontent.com/farhadjafari385/ai-sync/main/bootstrap.ps1 | iex
$ErrorActionPreference = "Stop"

$RepoSlug = if ($env:AI_SYNC_REPO) { $env:AI_SYNC_REPO } else { "farhadjafari385/ai-sync" }
$RepoUrl = "https://github.com/$RepoSlug.git"
$BaseHome = if ($env:USERPROFILE) { $env:USERPROFILE } else { $HOME }
$InstallDir = if ($env:AI_SYNC_HOME) { $env:AI_SYNC_HOME } else { Join-Path $BaseHome ".ai-sync\repo" }

if (-not (Get-Command "git" -ErrorAction SilentlyContinue)) {
  throw "git is required to bootstrap ai-sync on Windows."
}

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $InstallDir) | Out-Null

if (Test-Path (Join-Path $InstallDir ".git")) {
  Write-Host "[ai-sync] Updating existing install in $InstallDir..."
  & git -C $InstallDir pull --ff-only
} else {
  Write-Host "[ai-sync] Cloning $RepoUrl -> $InstallDir..."
  & git clone --depth 1 $RepoUrl $InstallDir
}

Write-Host "[ai-sync] Launching ai-sync..."
& (Join-Path $InstallDir "ai-sync.ps1")
