<#
.SYNOPSIS
  Backward-compatible Windows installer wrapper forwarding to ai-sync.ps1 install -Yes.
#>
[CmdletBinding()]
param(
  [switch]$DryRun,
  [switch]$SkipTools,
  [switch]$SkipScheduler,
  [switch]$KeepProxy,
  [switch]$NoExtraSkills,
  [switch]$IncludeVscode,
  [switch]$IncludeOpenclaw,
  [string]$BackupDir = "",
  [string]$TargetHome = ""
)

$BundleRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$fwd = @{ Yes = $true }
if ($DryRun) { $fwd.DryRun = $true }
if ($SkipTools) { $fwd.SkipTools = $true }
if ($SkipScheduler) { $fwd.SkipScheduler = $true }
if ($KeepProxy) { $fwd.KeepProxy = $true }
if ($NoExtraSkills) { $fwd.NoExtraSkills = $true }
if ($IncludeVscode) { $fwd.IncludeVscode = $true }
if ($IncludeOpenclaw) { $fwd.IncludeOpenclaw = $true }
if ($BackupDir) { $fwd.BackupDir = $BackupDir }
if ($TargetHome) { $fwd.TargetHome = $TargetHome }

& (Join-Path $BundleRoot "ai-sync.ps1") install @fwd
exit $LASTEXITCODE
