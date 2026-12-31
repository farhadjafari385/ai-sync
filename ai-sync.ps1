<#
.SYNOPSIS
  ai-sync v2.0 - 3D-Spin Kitsune native Windows installer, updater, verifier & rollback tool
  (Windows PowerShell 5.1 & PowerShell 7+). Delegates all lossless JSON/TOML/hook/snapshot
  merges to lib\merge.py so behavior matches Linux and macOS identically.
#>
[CmdletBinding()]
param(
  [Parameter(Position = 0)]
  [ValidateSet("", "tui", "install", "sync", "update", "check-update", "verify", "status", "doctor", "rollback", "help", "version")]
  [string]$Command = "",
  [switch]$Yes,
  [switch]$DryRun,
  [switch]$SkipTools,
  [switch]$SkipScheduler,
  [switch]$KeepProxy,
  [switch]$NoExtraSkills,
  [switch]$IncludeVscode,
  [switch]$IncludeOpenclaw,
  [string]$Only = "",
  [switch]$Bundle,
  [switch]$Cli,
  [string]$Remote = "",
  [switch]$Force,
  [switch]$List,
  [string]$Snapshot = "latest",
  [string]$BackupDir = "",
  [string]$TargetHome = "",
  [ValidateSet("cobalt-rose", "rose-cobalt", "slate-duo")]
  [string]$Theme = "cobalt-rose",
  [Alias("Roll")]
  [ValidateSet("3d-spin", "static")]
  [string]$Anim = "3d-spin",
  [switch]$Ascii
)

$ErrorActionPreference = "Stop"
$AiSyncVersion = "1.0.0"
$AiSyncGithubRepo = if ($env:AI_SYNC_REPO) { $env:AI_SYNC_REPO } else { "farhadjafari385/ai-sync" }
$BundleRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$VerFile = Join-Path $BundleRoot "VERSION"
if (Test-Path $VerFile) { $AiSyncVersion = (Get-Content $VerFile -TotalCount 1).Trim() }
$MergePy = Join-Path $BundleRoot "lib\merge.py"

if ([string]::IsNullOrWhiteSpace($TargetHome)) {
  if ($env:USERPROFILE) {
    $TargetHome = $env:USERPROFILE
  } else {
    $TargetHome = $HOME
  }
}
$TargetUser = Split-Path -Leaf $TargetHome
$IsSandbox = ($env:USERPROFILE -and ($TargetHome.TrimEnd('\') -ne $env:USERPROFILE.TrimEnd('\')))

# Pure ASCII-safe Unicode codepoints (avoids PS 5.1 UTF-8 BOM issues)
$ESC = [char]27
$CH_UPPER = [char]0x2580
$CH_LOWER = [char]0x2584
$CH_RAIL = [char]0x2503
$CH_SEC = [char]0x2261
$CH_DOT = [char]0x25CF
$CH_UP = [char]0x2191
$CH_RING = [char]0x25CB
$CH_PULL = [char]0x2193
$CH_MCP = [char]0x2194
$CH_OK = [char]0x2713
$CH_SYNC = [char]0x21C4
$CH_FL = [char]0x25E4
$CH_FR = [char]0x25E5
$CH_HLINE = [char]0x2500
$CH_ARROW_R = [char]0x2192
$CH_UPDOWN = [string]([char]0x2191) + [string]([char]0x2193)
$SPIN_UTF = @([char]0x280B, [char]0x2819, [char]0x2839, [char]0x2838, [char]0x283C, [char]0x2834, [char]0x2826, [char]0x2827, [char]0x2807, [char]0x280F)
$SPIN_ASC = @("|", "/", "-", "\")

function Find-Python3 {
  foreach ($cand in @("python3", "python")) {
    $cmd = Get-Command $cand -ErrorAction SilentlyContinue
    if ($cmd) {
      $maj = & $cmd.Source -c "import sys; print(sys.version_info[0])" 2>$null
      if ($maj -eq "3") { return @{ Bin = $cmd.Source; Args = @() } }
    }
  }
  $pyCmd = Get-Command "py" -ErrorAction SilentlyContinue
  if ($pyCmd) {
    $maj = & $pyCmd.Source -3 -c "import sys; print(sys.version_info[0])" 2>$null
    if ($maj -eq "3") { return @{ Bin = $pyCmd.Source; Args = @("-3") } }
  }
  return $null
}

function Invoke-MergePy {
  param([string[]]$PyArgs)
  if (-not $script:PyInfo) {
    throw "Python 3 is required for ai-sync on Windows."
  }
  $all = @()
  $all += $script:PyInfo.Args
  $all += $MergePy
  $all += $PyArgs
  $out = & $script:PyInfo.Bin @all
  if ($LASTEXITCODE -ne 0) {
    throw "lib/merge.py failed (exit $LASTEXITCODE): $($PyArgs -join ' ')"
  }
  return $out
}

function Find-NodeBin {
  $cmd = Get-Command "node" -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return "node"
}

function Find-ChromeBin {
  if ($env:HUMAN_BROWSER_CHROME_PATH -and (Test-Path $env:HUMAN_BROWSER_CHROME_PATH)) {
    return $env:HUMAN_BROWSER_CHROME_PATH
  }
  $cands = @(
    $(if ($env:PROGRAMFILES) { Join-Path $env:PROGRAMFILES "Google\Chrome\Application\chrome.exe" }),
    $(if (${env:PROGRAMFILES(X86)}) { Join-Path ${env:PROGRAMFILES(X86)} "Google\Chrome\Application\chrome.exe" }),
    $(if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA "Google\Chrome\Application\chrome.exe" })
  )
  foreach ($c in $cands) {
    if ($c -and (Test-Path $c)) { return $c }
  }
  return "C:\Program Files\Google\Chrome\Application\chrome.exe"
}

function Get-VsCodeSettingsPath {
  if ($env:APPDATA -and (-not $IsSandbox)) {
    return Join-Path $env:APPDATA "Code\User\settings.json"
  }
  return Join-Path $TargetHome "AppData\Roaming\Code\User\settings.json"
}

# Centered Y-axis 3D turntable matrices (width progression: 8 -> 6 -> 2 -> 6 -> 8 -> 6 -> 2 -> 6)
$KITSUNE_F0 = @("c......r", "cc....rr", "cicCRrwr", "cCwCRwRr", "ccCCRRrr", ".cciwrr.", "..cCRr..", "...iw...")
$SPIN_F1    = @(".c....r.", ".cc..rr.", ".cicCRr.", ".cCwCwr.", ".ccCCRr.", "..ciwr..", "..cCRr..", "...iw...")
$SPIN_F2    = @("...cr...", "...cr...", "...iR...", "...CR...", "...cR...", "...ir...", "...CR...", "...iw...")
$SPIN_F3    = @(".r....c.", ".rr..cc.", ".rRCcic.", ".rwCwCc.", ".rRCCcc.", "..rwic..", "..rRCc..", "...wi...")
$SPIN_F4    = @("r......c", "rr....cc", "rwrRCcic", "rRwRCwCc", "rrRRCCcc", ".rrwicc.", "..rRCc..", "...wi...")
$SPIN_F5    = @(".r....c.", ".rr..cc.", ".rwrRCc.", ".rRwRwc.", ".rrRRCc.", "..rwic..", "..rRCc..", "...wi...")
$SPIN_F6    = @("...rc...", "...rc...", "...wC...", "...RC...", "...rC...", "...wc...", "...RC...", "...wi...")
$SPIN_F7    = @(".c....r.", ".cc..rr.", ".cCRrwr.", ".cwRwRr.", ".cCRRRr.", "..ciwr..", "..cCRr..", "...iw...")

function Get-Palette {
  param([string]$ThemeName, [bool]$UseAscii)
  if ($UseAscii) {
    return @{
      Ascii = $true; Pri = ""; Hot = ""; Ok = ""; Warn = ""; Dim = ""; Muted = ""; Fg = ""; Rst = ""; Bold = ""
      Key = ""; KeyHot = ""; KeyDim = ""
      Px = @{}; Badge = @{ CL="["; CX="["; AG="["; CR="["; OC="["; T3="["; VS="["; OW="["; OFF="[" }
    }
  }
  switch ($ThemeName) {
    "rose-cobalt" {
      $px = @{ C="184;41;92"; c="244;93;139"; i="255;214;229"; R="42;92;199"; r="91;155;255"; w="179;212;255" }
      $pri = "$ESC[38;2;244;93;139m"; $hot = "$ESC[38;2;91;155;255m"
      $key = "$ESC[48;2;184;41;92;38;2;248;250;252;1m"; $keyHot = "$ESC[48;2;42;92;199;38;2;248;250;252;1m"
    }
    "slate-duo" {
      $px = @{ C="61;98;150"; c="122;168;235"; i="200;222;250"; R="154;69;98"; r="227;124;157"; w="247;202;217" }
      $pri = "$ESC[38;2;122;168;235m"; $hot = "$ESC[38;2;227;124;157m"
      $key = "$ESC[48;2;61;98;150;38;2;248;250;252;1m"; $keyHot = "$ESC[48;2;154;69;98;38;2;248;250;252;1m"
    }
    default {
      $px = @{ C="42;92;199"; c="91;155;255"; i="179;212;255"; R="184;41;92"; r="244;93;139"; w="255;214;229" }
      $pri = "$ESC[38;2;91;155;255m"; $hot = "$ESC[38;2;244;93;139m"
      $key = "$ESC[48;2;42;92;199;38;2;248;250;252;1m"; $keyHot = "$ESC[48;2;184;41;92;38;2;248;250;252;1m"
    }
  }
  return @{
    Ascii = $false
    Pri = $pri; Hot = $hot
    Key = $key; KeyHot = $keyHot; KeyDim = "$ESC[48;2;51;65;85;38;2;241;245;249;1m"
    Ok = "$ESC[38;2;74;222;128m"; Warn = "$ESC[38;2;251;191;36m"
    Dim = "$ESC[38;2;148;163;184m"; Muted = "$ESC[38;2;100;116;139m"
    Fg = "$ESC[38;2;241;245;249m"; Rst = "$ESC[0m"; Bold = "$ESC[1m"
    Px = $px
    Badge = @{
      CL = "$ESC[48;2;42;92;199;38;2;248;250;252;1m"
      CX = "$ESC[48;2;29;114;96;38;2;248;250;252;1m"
      AG = "$ESC[48;2;184;41;92;38;2;248;250;252;1m"
      CR = "$ESC[48;2;91;104;148;38;2;248;250;252;1m"
      OC = "$ESC[48;2;130;74;142;38;2;248;250;252;1m"
      T3 = "$ESC[48;2;194;65;108;38;2;248;250;252;1m"
      VS = "$ESC[48;2;37;99;170;38;2;248;250;252;1m"
      OW = "$ESC[48;2;120;85;110;38;2;248;250;252;1m"
      OFF = "$ESC[48;2;51;65;85;38;2;148;163;184;1m"
    }
  }
}

function Build-KitsuneFrames {
  param([string]$AnimMode, [hashtable]$Pal)
  if ($AnimMode -eq "static") {
    $asc = @('/\', '/\', '/\', '/\', '/\', '/\', '/\', '/\')
    $grids = @($KITSUNE_F0, $KITSUNE_F0, $KITSUNE_F0, $KITSUNE_F0, $KITSUNE_F0, $KITSUNE_F0, $KITSUNE_F0, $KITSUNE_F0)
  } else {
    $asc = @('/\', '/|', '||', '|\', '\/', '\|', '||', '|/')
    $grids = @($KITSUNE_F0, $SPIN_F1, $SPIN_F2, $SPIN_F3, $SPIN_F4, $SPIN_F5, $SPIN_F6, $SPIN_F7)
  }
  $frames = @()
  for ($f = 0; $f -lt 8; $f++) {
    if ($Pal.Ascii) {
      $frames += ,@("        ", "  $($asc[$f])    ", " [FOX]  ", "        ")
      continue
    }
    $g = $grids[$f]
    $lines = @()
    for ($pair = 0; $pair -lt 4; $pair++) {
      $top = $g[$pair * 2]; $bot = $g[$pair * 2 + 1]
      $sb = New-Object System.Text.StringBuilder
      for ($x = 0; $x -lt 8; $x++) {
        $tc = $top.Substring($x, 1); $bc = $bot.Substring($x, 1)
        $tcol = $Pal.Px[$tc]; $bcol = $Pal.Px[$bc]
        if ((-not $tcol) -and (-not $bcol)) { [void]$sb.Append("$($Pal.Rst) ") }
        elseif ($tcol -and $bcol) { [void]$sb.Append("$ESC[38;2;$tcol;48;2;${bcol}m$CH_UPPER") }
        elseif ($tcol) { [void]$sb.Append("$ESC[49;38;2;${tcol}m$CH_UPPER") }
        else { [void]$sb.Append("$ESC[49;38;2;${bcol}m$CH_LOWER") }
      }
      [void]$sb.Append($Pal.Rst)
      $lines += $sb.ToString()
    }
    $frames += ,$lines
  }
  return ,$frames
}

$script:PyInfo = Find-Python3
$script:NodeBin = Find-NodeBin
$script:ChromeBin = Find-ChromeBin
$script:VsCodeSettings = Get-VsCodeSettingsPath
$script:UseAscii = [bool]($Ascii -or $env:NO_COLOR -or [Console]::IsOutputRedirected)
$script:Pal = Get-Palette -ThemeName $Theme -UseAscii $script:UseAscii

$script:Clis = @(
  @{ Id="claude";      Code="CL"; Name="Claude Code";     Desc="Rules, hooks, MCPs";   Detail="Merges ~/.claude/{CLAUDE.md,settings.json}, .claude.json, skills";  Ver="n/a";    Status="update"; StatusText="Needs setup"; Selected=$true },
  @{ Id="codex";       Code="CX"; Name="Codex / ChatGPT"; Desc="AGENTS, TOML, hooks";  Detail="Merges ~/.codex/{AGENTS.md,hooks.json,config.toml} (keeps projects)"; Ver="n/a";    Status="update"; StatusText="Needs setup"; Selected=$true },
  @{ Id="antigravity"; Code="AG"; Name="Antigravity";     Desc="GEMINI, hooks, accts"; Detail="Wires ~/.gemini/config + all T3 Antigravity accounts & MCPs";       Ver="global"; Status="update"; StatusText="Needs setup"; Selected=$true },
  @{ Id="cursor";      Code="CR"; Name="Cursor";          Desc="Rules .mdc, hooks";    Detail="Syncs ~/.cursor/{rules,hooks.json,mcp.json,agents,skills,plugins}"; Ver="n/a";    Status="update"; StatusText="Needs setup"; Selected=$true },
  @{ Id="opencode";    Code="OC"; Name="OpenCode";        Desc="AGENTS, MCP, plugin";  Detail="Merges ~/.config/opencode/{AGENTS.md,opencode.json,graphify.js}";   Ver="n/a";    Status="update"; StatusText="Needs setup"; Selected=$true },
  @{ Id="t3";          Code="T3"; Name="T3 Code";         Desc="Settings, keybinds";   Detail="Merges ~/.t3/userdata/settings.json (keeps accounts) + keybinds";   Ver="n/a";    Status="update"; StatusText="Needs setup"; Selected=$true },
  @{ Id="vscode";      Code="VS"; Name="VS Code";         Desc="User settings (opt)";  Detail="Opt-in: merges safe defaults into VS Code User/settings.json";      Ver="opt-in"; Status="opt-in"; StatusText="Optional";    Selected=[bool]$IncludeVscode },
  @{ Id="openclaw";    Code="OW"; Name="OpenClaw";        Desc="11 workspaces (opt)";  Detail="Opt-in: copies 11 sanitized workspaces + openclaw-token-guard";     Ver="11 ws";  Status="opt-in"; StatusText="Optional";    Selected=[bool]$IncludeOpenclaw }
)

if ($Only) {
  $wanted = $Only.ToLower().Split(",") | ForEach-Object { $_.Trim() }
  foreach ($c in $script:Clis) { $c.Selected = ($wanted -contains $c.Id) }
}

function Update-CliDetection {
  $probes = @{
    claude = @(".claude\settings.json", ".claude\CLAUDE.md", "claude")
    codex = @(".codex\config.toml", ".codex\hooks.json", "codex")
    antigravity = @(".gemini\config\hooks.json", ".gemini\config\mcp_config.json", "")
    cursor = @(".cursor\hooks.json", ".cursor\rules\strict-engineering-rules.mdc", "cursor")
    opencode = @(".config\opencode\opencode.json", ".config\opencode\plugins\graphify.js", "opencode")
    t3 = @(".t3\userdata\settings.json", ".t3\userdata\keybindings.json", "")
  }
  foreach ($c in $script:Clis) {
    if ($probes.ContainsKey($c.Id)) {
      $p = $probes[$c.Id]
      $f1 = Join-Path $TargetHome $p[0]; $f2 = Join-Path $TargetHome $p[1]
      if ((Test-Path $f1) -and (Test-Path $f2)) { $c.Status = "synced"; $c.StatusText = "Ready" }
      elseif ($p[2] -and (Get-Command $p[2] -ErrorAction SilentlyContinue)) { $c.Status = "update"; $c.StatusText = "Needs setup" }
      else { $c.Status = "missing"; $c.StatusText = "Not found" }
    }
  }
}
Update-CliDetection

function Show-StatusTable {
  $p = $script:Pal
  Write-Host ""
  Write-Host "$($p.Pri)$($p.Bold)ai-sync$($p.Rst) $($p.Muted)v$AiSyncVersion - windows - $Theme$($p.Rst)"
  Write-Host "  $($p.Muted)HOME:$($p.Rst) $TargetHome"
  Write-Host "  $($p.Muted)node:$($p.Rst) $($script:NodeBin)  $($p.Muted)python:$($p.Rst) $(if ($script:PyInfo) { $script:PyInfo.Bin } else { 'missing' })"
  Write-Host ""
  foreach ($c in $script:Clis) {
    $mark = if ($c.Selected) { "*" } else { " " }
    $sym = if ($c.Status -eq "synced") { if ($p.Ascii) { "+" } else { $CH_DOT } } elseif ($c.Status -eq "update") { if ($p.Ascii) { "^" } else { $CH_UP } } else { if ($p.Ascii) { "-" } else { $CH_RING } }
    if ($p.Ascii) {
      Write-Host ("  {0} [{1}] {2,-16} {3,-10} {4,-18} {5} {6}" -f $mark, $c.Code, $c.Name, $c.Ver, $c.Desc, $sym, $c.Status)
    } else {
      $bc = if ($c.Selected) { $p.Badge[$c.Code] } else { $p.Badge["OFF"] }
      $sc = if ($c.Status -eq "synced") { $p.Ok } elseif ($c.Status -eq "update") { $p.Warn } else { $p.Dim }
      Write-Host ("  {0}{1}{2} {3} {4} {2}  {5}{6,-16}{2} {7}{8,-18}{2} {9}{10} {11}{2}" -f $p.Pri, $mark, $p.Rst, $bc, $c.Code, $p.Fg, $c.Name, $p.Muted, $c.Desc, $sc, $sym, $c.Status)
    }
  }
  Write-Host ""
}

function Copy-DirSafe {
  param([string]$Src, [string]$Dst)
  if (-not (Test-Path -LiteralPath $Src)) { return }
  if ($DryRun) { Write-Host "    [dry-run] sync dir $Src -> $Dst"; return }
  New-Item -ItemType Directory -Force -Path $Dst | Out-Null
  Get-ChildItem -LiteralPath $Src -Force | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $Dst -Recurse -Force
  }
}

function Copy-FileSafe {
  param([string]$Src, [string]$Dst, [string]$SnapDir)
  if (-not (Test-Path $Src)) { throw "Missing required bundle file: $Src" }
  if ($DryRun) { Write-Host "    [dry-run] copy $Src -> $Dst"; return }
  if ($SnapDir) { Invoke-MergePy @("snapshot-backup", "--snapshot", $SnapDir, "--target-home", $TargetHome, "--path", $Dst) | Out-Null }
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Dst) | Out-Null
  Copy-Item -Path $Src -Destination $Dst -Force
}

function Is-CliSelected {
  param([string]$Id)
  foreach ($c in $script:Clis) { if ($c.Id -eq $Id) { return [bool]$c.Selected } }
  return $false
}

function Invoke-InstallPipeline {
  if (-not $script:PyInfo) { throw "Python 3 is required for ai-sync on Windows." }
  $SnapDir = ""
  if (-not $DryRun) {
    $initArgs = @("snapshot-init", "--target-home", $TargetHome, "--os", "windows")
    if ($BackupDir) { $initArgs += @("--backup-dir", $BackupDir) }
    $SnapDir = (Invoke-MergePy $initArgs).Trim()
  }

  Write-Host "ai-sync v$AiSyncVersion - installing (windows) -> $TargetHome"
  # [1/8] human-browser-mcp
  $hbDst = Join-Path $TargetHome ".local\share\human-browser-mcp"
  Copy-DirSafe (Join-Path $BundleRoot "07-runtime-tools-and-mcp\human-browser-mcp") $hbDst
  if ((-not $SkipTools) -and (-not $DryRun)) {
    $uv = Get-Command "uv" -ErrorAction SilentlyContinue
    if ($uv) { & $uv.Source tool install --force "graphifyy==0.9.132" }
    $npm = Get-Command "npm" -ErrorAction SilentlyContinue
    if ($npm -and (Test-Path (Join-Path $hbDst "package-lock.json"))) {
      Push-Location $hbDst
      try { & $npm.Source ci --no-audit --no-fund } finally { Pop-Location }
    }
  }

  # [2/8] Gates & hooks
  $gates = Join-Path $BundleRoot "02-hard-and-soft-locks-and-hooks\gates"
  Copy-FileSafe (Join-Path $gates "prod-gate\PROD_SAFETY_STANDARD.md") (Join-Path $TargetHome ".config\prod-gate\PROD_SAFETY_STANDARD.md") $SnapDir
  Copy-FileSafe (Join-Path $gates "prod-gate\prod-gate.mjs") (Join-Path $TargetHome ".config\prod-gate\prod-gate.mjs") $SnapDir
  Copy-FileSafe (Join-Path $gates "prod-gate\compaction-guard.mjs") (Join-Path $TargetHome ".config\prod-gate\compaction-guard.mjs") $SnapDir
  Copy-FileSafe (Join-Path $gates "prod-gate\sync-all-providers.mjs") (Join-Path $TargetHome ".config\prod-gate\sync-all-providers.mjs") $SnapDir
  Copy-FileSafe (Join-Path $gates "prod-gate\sync-all-providers.sh") (Join-Path $TargetHome ".config\prod-gate\sync-all-providers.sh") $SnapDir

  Copy-FileSafe (Join-Path $gates "ui-gate\DESIGN_STANDARD.md") (Join-Path $TargetHome ".config\ui-gate\DESIGN_STANDARD.md") $SnapDir
  Copy-FileSafe (Join-Path $gates "ui-gate\ui-gate.mjs") (Join-Path $TargetHome ".config\ui-gate\ui-gate.mjs") $SnapDir
  Copy-FileSafe (Join-Path $gates "ui-gate\visual-check.mjs") (Join-Path $TargetHome ".config\ui-gate\visual-check.mjs") $SnapDir
  Copy-FileSafe (Join-Path $gates "ui-gate\impeccable-bridge.mjs") (Join-Path $TargetHome ".config\ui-gate\impeccable-bridge.mjs") $SnapDir
  Copy-FileSafe (Join-Path $gates "ui-gate\ui-audit.mjs") (Join-Path $TargetHome ".config\ui-gate\ui-audit.mjs") $SnapDir
  Copy-FileSafe (Join-Path $gates "ui-gate\ui-init.mjs") (Join-Path $TargetHome ".config\ui-gate\ui-init.mjs") $SnapDir
  if (-not (Test-Path (Join-Path $TargetHome ".config\ui-gate\policy.json"))) {
    Copy-FileSafe (Join-Path $gates "ui-gate\policy.json") (Join-Path $TargetHome ".config\ui-gate\policy.json") $SnapDir
  }
  if (-not $DryRun) {
    Invoke-MergePy @("link-or-copy", "--src", (Join-Path $TargetHome ".config\ui-gate\ui-audit.mjs"), "--dst", (Join-Path $TargetHome ".local\bin\ui-audit")) | Out-Null
    Invoke-MergePy @("link-or-copy", "--src", (Join-Path $TargetHome ".config\ui-gate\ui-init.mjs"), "--dst", (Join-Path $TargetHome ".local\bin\ui-init")) | Out-Null
  }
  foreach ($hk in @("pre-commit", "pre-push", "post-commit", "post-checkout", "post-merge", "post-rewrite")) {
    Copy-FileSafe (Join-Path $gates "ui-gate\git-hooks\$hk") (Join-Path $TargetHome ".config\ui-gate\git-hooks\$hk") $SnapDir
  }

  Copy-FileSafe (Join-Path $gates "graphify-gate\GRAPHIFY_STANDARD.md") (Join-Path $TargetHome ".config\graphify-gate\GRAPHIFY_STANDARD.md") $SnapDir
  Copy-FileSafe (Join-Path $gates "graphify-gate\graphify-gate.mjs") (Join-Path $TargetHome ".config\graphify-gate\graphify-gate.mjs") $SnapDir
  Copy-FileSafe (Join-Path $gates "graphify-gate\git-post-hook.sh") (Join-Path $TargetHome ".config\graphify-gate\git-post-hook.sh") $SnapDir
  Copy-FileSafe (Join-Path $gates "graphify-gate\graphify-mcp-launcher.mjs") (Join-Path $TargetHome ".config\graphify-gate\graphify-mcp-launcher.mjs") $SnapDir
  Copy-FileSafe (Join-Path $gates "graphify-gate\graphify-mcp-launcher.sh") (Join-Path $TargetHome ".config\graphify-gate\graphify-mcp-launcher.sh") $SnapDir
  Copy-FileSafe (Join-Path $gates "claude-own-graphify-refresh.sh") (Join-Path $TargetHome ".config\graphify-gate\claude-own-graphify-refresh.sh") $SnapDir
  Copy-FileSafe (Join-Path $gates "graphify-sync-all") (Join-Path $TargetHome ".local\bin\graphify-sync-all") $SnapDir
  Copy-FileSafe (Join-Path $gates "opencode-graphify-plugin.js") (Join-Path $TargetHome ".config\opencode\plugins\graphify.js") $SnapDir
  Copy-FileSafe (Join-Path $gates "opencode-ui-gate-plugin.js") (Join-Path $TargetHome ".config\opencode\plugins\ui-gate.js") $SnapDir

  $gitCmd = Get-Command "git" -ErrorAction SilentlyContinue
  if ($gitCmd -and (-not $DryRun)) {
    $hooksWin = (Join-Path $TargetHome ".config\ui-gate\git-hooks").Replace('\', '/')
    $oldHome = $env:HOME; $env:HOME = $TargetHome
    try { & $gitCmd.Source config --global core.hooksPath $hooksWin } finally { $env:HOME = $oldHome }
    $ignoreFile = Join-Path $TargetHome ".config\git\ignore"
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $ignoreFile) | Out-Null
    $existingLines = if (Test-Path $ignoreFile) { Get-Content $ignoreFile } else { @() }
    foreach ($pat in @("**/.claude/settings.local.json", "graphify-out/")) {
      if ($existingLines -notcontains $pat) { Add-Content -Path $ignoreFile -Value $pat }
    }
  }

  # [3/8] Global Markdown rules
  $md = Join-Path $BundleRoot "01-global-md-instructions"
  Copy-FileSafe (Join-Path $md "home\AGENTS.md") (Join-Path $TargetHome "AGENTS.md") $SnapDir
  Copy-FileSafe (Join-Path $md "claude\CLAUDE.md") (Join-Path $TargetHome ".claude\CLAUDE.md") $SnapDir
  Copy-FileSafe (Join-Path $md "codex\AGENTS.md") (Join-Path $TargetHome ".codex\AGENTS.md") $SnapDir
  Copy-FileSafe (Join-Path $md "antigravity-gemini\GEMINI.md") (Join-Path $TargetHome ".gemini\config\GEMINI.md") $SnapDir
  Copy-FileSafe (Join-Path $md "cursor\strict-engineering-rules.mdc") (Join-Path $TargetHome ".cursor\rules\strict-engineering-rules.mdc") $SnapDir
  if (-not $DryRun) {
    Invoke-MergePy @("link-or-copy", "--src", (Join-Path $TargetHome ".gemini\config\GEMINI.md"), "--dst", (Join-Path $TargetHome ".gemini\GEMINI.md")) | Out-Null
    if (Test-Path (Join-Path $TargetHome ".claude_own")) {
      Invoke-MergePy @("link-or-copy", "--src", (Join-Path $TargetHome ".claude\CLAUDE.md"), "--dst", (Join-Path $TargetHome ".claude_own\CLAUDE.md")) | Out-Null
    }
  }

  # [4/8] Original canonical skills, provider symlinks, and opt-in OpenClaw
  $sk = Join-Path $BundleRoot "03-skills"
  Copy-DirSafe (Join-Path $sk "canonical-agents-skills") (Join-Path $TargetHome ".agents\skills")
  if (Test-Path (Join-Path $sk "agents-skill-lock.json")) {
    Copy-FileSafe (Join-Path $sk "agents-skill-lock.json") (Join-Path $TargetHome ".agents\.skill-lock.json") $SnapDir
  }
  # Third-party vendor skills/plugin caches are intentionally not redistributed (see 03-skills/UPSTREAM_SKILLS.md).

  $providerDirs = @(
    (Join-Path $TargetHome ".claude\skills"),
    (Join-Path $TargetHome ".codex\skills"),
    (Join-Path $TargetHome ".gemini\config\skills"),
    (Join-Path $TargetHome ".gemini\skills"),
    (Join-Path $TargetHome ".cursor\skills"),
    (Join-Path $TargetHome ".config\opencode\skills")
  )
  if (Test-Path (Join-Path $TargetHome ".claude_own")) {
    $providerDirs += (Join-Path $TargetHome ".claude_own\skills")
  }
  if (-not $DryRun) {
    foreach ($pd in $providerDirs) {
      New-Item -ItemType Directory -Force -Path $pd | Out-Null
      $legacyUiSkill = Join-Path $pd "product-design-ui-ux"
      if (Test-Path $legacyUiSkill) {
        $item = Get-Item -LiteralPath $legacyUiSkill -Force
        if (-not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
          Remove-Item -LiteralPath $legacyUiSkill -Recurse -Force -ErrorAction SilentlyContinue
        }
      }
    }
    $canonSkills = Get-ChildItem -Path (Join-Path $TargetHome ".agents\skills") -Directory -ErrorAction SilentlyContinue
    foreach ($s in $canonSkills) {
      foreach ($pd in $providerDirs) {
        Invoke-MergePy @("link-or-copy", "--src", $s.FullName, "--dst", (Join-Path $pd $s.Name)) | Out-Null
      }
    }
  }

  $sa = Join-Path $BundleRoot "04-subagents-and-personas"
  if ((Is-CliSelected "openclaw") -or (Test-Path (Join-Path $TargetHome ".openclaw\skills"))) {
    if (Is-CliSelected "openclaw") {
      Copy-DirSafe (Join-Path $sa "openclaw-workspaces") (Join-Path $TargetHome ".openclaw\workspaces")
      Copy-DirSafe (Join-Path $gates "openclaw-token-guard") (Join-Path $TargetHome ".openclaw\extensions\openclaw-token-guard")
    }
    if (-not $DryRun) {
      New-Item -ItemType Directory -Force -Path (Join-Path $TargetHome ".openclaw\skills") | Out-Null
      Invoke-MergePy @("link-or-copy", "--src", (Join-Path $TargetHome ".agents\skills\strict-engineering-rules"), "--dst", (Join-Path $TargetHome ".openclaw\skills\strict-engineering-rules")) | Out-Null
      Invoke-MergePy @("link-or-copy", "--src", (Join-Path $TargetHome ".agents\skills\ci-cd-pipelines"), "--dst", (Join-Path $TargetHome ".openclaw\skills\ci-cd-pipelines")) | Out-Null
    }
  }

  # [5/8] Lossless JSON/TOML config merges
  $phc = Join-Path $BundleRoot "02-hard-and-soft-locks-and-hooks\provider-hook-configs"
  $cfg = Join-Path $BundleRoot "05-cli-and-t3-configs"
  $baseExpand = @("--os", "windows", "--home", $TargetHome, "--target-home", $TargetHome, "--user", $TargetUser, "--node-bin", $script:NodeBin, "--chrome-bin", $script:ChromeBin, "--snapshot", $SnapDir)
  if (-not $DryRun) {
    if (Is-CliSelected "claude") {
      $cArgs = @("merge-json", "--profile", "claude-settings", "--src", (Join-Path $phc "claude-settings.json"), "--dst", (Join-Path $TargetHome ".claude\settings.json")) + $baseExpand
      if ($KeepProxy) { $cArgs += "--keep-proxy" }
      Invoke-MergePy $cArgs | Out-Null
      if (Test-Path (Join-Path $TargetHome ".claude_own")) {
        $coArgs = @("merge-json", "--profile", "claude-settings", "--src", (Join-Path $phc "claude_own-settings.json"), "--dst", (Join-Path $TargetHome ".claude_own\settings.json")) + $baseExpand
        if ($KeepProxy) { $coArgs += "--keep-proxy" }
        Invoke-MergePy $coArgs | Out-Null
      }
      Invoke-MergePy (@("merge-json", "--profile", "claude-json", "--dst", (Join-Path $TargetHome ".claude.json")) + $baseExpand) | Out-Null
    }
    if (Is-CliSelected "codex") {
      Invoke-MergePy (@("merge-json", "--profile", "hooks-file", "--src", (Join-Path $phc "codex-hooks.json"), "--dst", (Join-Path $TargetHome ".codex\hooks.json")) + $baseExpand) | Out-Null
      Invoke-MergePy (@("merge-toml", "--dst", (Join-Path $TargetHome ".codex\config.toml")) + $baseExpand) | Out-Null
    }
    if (Is-CliSelected "antigravity") {
      Invoke-MergePy (@("merge-json", "--profile", "hooks-file", "--src", (Join-Path $phc "gemini-antigravity-hooks.json"), "--dst", (Join-Path $TargetHome ".gemini\config\hooks.json")) + $baseExpand) | Out-Null
      Invoke-MergePy (@("merge-json", "--profile", "gemini-mcp", "--src", (Join-Path $cfg "gemini-antigravity\mcp_config.json"), "--dst", (Join-Path $TargetHome ".gemini\config\mcp_config.json")) + $baseExpand) | Out-Null
      Invoke-MergePy (@("merge-json", "--profile", "gemini-settings", "--src", (Join-Path $cfg "gemini-antigravity\settings.json"), "--dst", (Join-Path $TargetHome ".gemini\settings.json")) + $baseExpand) | Out-Null
    }
    if (Is-CliSelected "cursor") {
      Invoke-MergePy (@("merge-json", "--profile", "hooks-file", "--src", (Join-Path $phc "cursor-hooks.json"), "--dst", (Join-Path $TargetHome ".cursor\hooks.json")) + $baseExpand) | Out-Null
      Invoke-MergePy (@("merge-json", "--profile", "cursor-mcp", "--src", (Join-Path $cfg "cursor\mcp.json"), "--dst", (Join-Path $TargetHome ".cursor\mcp.json")) + $baseExpand) | Out-Null
      Copy-FileSafe (Join-Path $cfg "cursor\cli-config.json") (Join-Path $TargetHome ".cursor\cli-config.json") $SnapDir
    }
    if (Is-CliSelected "opencode") {
      Invoke-MergePy (@("merge-json", "--profile", "opencode", "--src", (Join-Path $cfg "opencode\opencode.json"), "--dst", (Join-Path $TargetHome ".config\opencode\opencode.json")) + $baseExpand) | Out-Null
    }
    if (Is-CliSelected "t3") {
      Copy-FileSafe (Join-Path $cfg "t3-code\keybindings.json") (Join-Path $TargetHome ".t3\userdata\keybindings.json") $SnapDir
      Invoke-MergePy (@("merge-json", "--profile", "t3-settings", "--dst", (Join-Path $TargetHome ".t3\userdata\settings.json")) + $baseExpand) | Out-Null
      $deskDst = Join-Path $TargetHome ".t3\userdata\desktop-settings.json"
      if (-not (Test-Path $deskDst)) { Copy-FileSafe (Join-Path $cfg "t3-code\desktop-settings.json") $deskDst $SnapDir }
    }
    if (Is-CliSelected "vscode") {
      Invoke-MergePy (@("merge-json", "--profile", "vscode-settings", "--src", (Join-Path $cfg "vscode\settings.json"), "--dst", $script:VsCodeSettings) + $baseExpand) | Out-Null
    }
  }

  # [6/8] Run sync-all-providers.mjs
  if (-not $DryRun) {
    $oldHome2 = $env:HOME; $env:HOME = $TargetHome
    try { & $script:NodeBin (Join-Path $TargetHome ".config\prod-gate\sync-all-providers.mjs") } finally { $env:HOME = $oldHome2 }
  }

  # [7/8] Optional Windows Scheduled Tasks
  if ((-not $SkipScheduler) -and (-not $DryRun) -and (-not $IsSandbox)) {
    try {
      $syncScript = Join-Path $TargetHome ".config\prod-gate\sync-all-providers.mjs"
      $action1 = New-ScheduledTaskAction -Execute $script:NodeBin -Argument "`"$syncScript`""
      $trigger1 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours 1)
      Register-ScheduledTask -TaskName "ai-sync-prod-gate-sync" -Action $action1 -Trigger $trigger1 -Force | Out-Null
      $gScript = Join-Path $TargetHome ".local\bin\graphify-sync-all"
      $action2 = New-ScheduledTaskAction -Execute $script:PyInfo.Bin -Argument "`"$gScript`""
      Register-ScheduledTask -TaskName "ai-sync-graphify-refresh" -Action $action2 -Trigger $trigger1 -Force | Out-Null
    } catch {
      Write-Warning "Could not register Scheduled Tasks (non-fatal): $_"
    }
  }

  # [8/8] User environment PATH & AGY_CLI_AUTO_COMPACT_OVERRIDE
  if ((-not $DryRun) -and (-not $IsSandbox)) {
    [Environment]::SetEnvironmentVariable("AGY_CLI_AUTO_COMPACT_OVERRIDE", "300K", "User")
    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    if (-not $userPath) { $userPath = "" }
    $parts = $userPath.Split(";") | Where-Object { $_ -ne "" }
    foreach ($dir in @((Join-Path $TargetHome ".local\bin"), $BundleRoot)) {
      if ($parts -notcontains $dir) { $parts = @($dir) + $parts }
    }
    [Environment]::SetEnvironmentVariable("Path", ($parts -join ";"), "User")
  }

  Write-Host "DONE."
  if ($SnapDir) { Write-Host "Snapshot saved: $SnapDir (run .\ai-sync.ps1 rollback to restore)" }
}

function Invoke-UpdatePipeline {
  $doBundle = [bool]($Bundle -or (-not $Cli))
  if ($doBundle) {
    if (Test-Path (Join-Path $BundleRoot ".git")) {
      $dirty = & git -C $BundleRoot status --porcelain 2>$null
      if ($dirty -and (-not $Force)) {
        throw "Bundle has uncommitted local changes; pass -Force or commit first."
      }
      if (-not $DryRun) { & git -C $BundleRoot pull --ff-only }
    } elseif ($Remote) {
      Write-Host "Remote bundle update requested: $Remote"
      if (-not $DryRun) {
        $stage = Join-Path ([System.IO.Path]::GetTempPath()) ("ai-sync-upd-" + [guid]::NewGuid().ToString("N"))
        New-Item -ItemType Directory -Force -Path $stage | Out-Null
        try {
          if ($Remote -match "\.(tar\.gz|tgz)$") {
            $tgz = Join-Path $stage "bundle.tar.gz"
            Invoke-WebRequest -Uri $Remote -OutFile $tgz -UseBasicParsing
            & tar -xzf $tgz -C $stage
          } else {
            & git clone --depth 1 $Remote (Join-Path $stage "repo")
          }
          $cand = if (Test-Path (Join-Path $stage "repo\ai-sync.ps1")) { Join-Path $stage "repo" } else { $stage }
          if (-not (Test-Path (Join-Path $cand "lib\merge.py"))) { throw "Update rejected: missing lib\merge.py." }
          Copy-Item -Path (Join-Path $cand "*") -Destination $BundleRoot -Recurse -Force
        } finally {
          Remove-Item -Path $stage -Recurse -Force -ErrorAction SilentlyContinue
        }
      }
    } else {
      Write-Warning "Bundle is in local offline mode (no .git or -Remote URL configured)."
    }
  }
  if ($Cli) {
    foreach ($pair in @(@("claude","update"), @("codex","update"), @("opencode","upgrade"))) {
      $cmd = Get-Command $pair[0] -ErrorAction SilentlyContinue
      if ($cmd) {
        if ($DryRun) { Write-Host "[dry-run] $($pair[0]) $($pair[1])" }
        else { & $cmd.Source $pair[1] }
      }
    }
    $uv = Get-Command "uv" -ErrorAction SilentlyContinue
    if ($uv -and (-not $DryRun)) { & $uv.Source tool install --force "graphifyy==0.9.132" }
  }
}

function Format-KeyCap {
  param([string]$Style, [string]$Key, [string]$Label)
  $p = $script:Pal
  if ($p.Ascii) { return "[$Key]$Label" }
  $bg = $p.KeyDim
  if ($Style -eq "pri") { $bg = $p.Key }
  elseif ($Style -eq "hot") { $bg = $p.KeyHot }
  return "$bg$Key$($p.Rst) $($p.Dim)$Label$($p.Rst)"
}

function Get-Divider {
  $p = $script:Pal
  if ($p.Ascii) { return ("-" * 76) }
  return "$($p.Muted)$([string]::new($CH_HLINE, 76))$($p.Rst)"
}

function Get-KitsuneMeta {
  param([string]$AnimMode, [bool]$Playing, [int]$FrameIdx)
  $p = $script:Pal
  $spinSet = if ($p.Ascii) { $SPIN_ASC } else { $SPIN_UTF }
  $spin = $spinSet[$FrameIdx % $spinSet.Count]
  if ($AnimMode -eq "static") { return "static - windows" }
  if (-not $Playing) { return "paused - 3d-spin - windows" }
  return ("{0} 3d-spin {1}/8 - 4fps - windows" -f $spin, ($FrameIdx + 1))
}

function Write-KitsuneFull {
  param([array]$Frames, [int]$FrameIdx, [int]$FocusIdx, [string]$ThemeName, [string]$AnimMode, [bool]$Playing, [string]$Notice = "")
  $p = $script:Pal
  $f = $Frames[$FrameIdx]
  $selCount = ($script:Clis | Where-Object { $_.Selected }).Count
  $railG = if ($p.Ascii) { "|" } else { $CH_RAIL }
  $arrowLbl = if ($p.Ascii) { "Up/Dn" } else { $CH_UPDOWN }
  $stepArrow = if ($p.Ascii) { "->" } else { $CH_ARROW_R }
  $exitLbl = if ($p.Ascii) { "F10/^D/^C/Esc/q" } else { "F10/Ctrl+D/C/Esc/q" }
  $meta = Get-KitsuneMeta -AnimMode $AnimMode -Playing $Playing -FrameIdx $FrameIdx
  $themePad = ("{0,-11}" -f $ThemeName).Substring(0, 11)
  $div = Get-Divider

  $winRows = try { [Console]::WindowHeight } catch { 24 }
  if ($winRows -lt 8) { $winRows = 24 }
  $compact = ($winRows -lt 22)
  $maxCli = if ($compact) {
    if ($winRows -lt 12) { [Math]::Max(0, [Math]::Min(8, $winRows - 6)) }
    else { [Math]::Max(0, [Math]::Min(8, $winRows - 7)) }
  } else { 8 }
  $startIdx = 0
  if ($compact -and $maxCli -gt 0 -and $FocusIdx -ge $maxCli) { $startIdx = $FocusIdx - $maxCli + 1 }

  $sb = New-Object System.Text.StringBuilder
  $eol = "$ESC[K`r`n"
  [void]$sb.Append("$ESC[?2026h$ESC[H")
  [void]$sb.Append(("  {0}   {1}{2}ai-sync{3} {4}v{5}{3}  {6}[{7}]{3}  {4}{8}{3}{9}" -f $f[0], $p.Pri, $p.Bold, $p.Rst, $p.Muted, $AiSyncVersion, $p.Hot, $themePad, $meta, $eol))
  [void]$sb.Append(("  {0}   {1}Sync rules, skills, hooks & MCPs across your AI CLIs{2}{3}" -f $f[1], $p.Fg, $p.Rst, $eol))
  [void]$sb.Append(("  {0}   {1}Safe atomic merge + auto-backup (keeps logins & custom config){2}{3}" -f $f[2], $p.Dim, $p.Rst, $eol))
  [void]$sb.Append(("  {0}   {1}Step 1/3:{2} {3}Pick CLIs {4} [F2] Preview {4} [Enter] Sync {4} [F5] Verify{2}{5}" -f $f[3], $p.Hot, $p.Rst, $p.Muted, $stepArrow, $eol))
  if (-not $compact) {
    [void]$sb.Append("  $div$eol")
    [void]$sb.Append(("     {0}Pick  CLI             Ver       Status        What gets synced{1}{2}" -f $p.Muted, $p.Rst, $eol))
  }

  $drawn = 0
  for ($i = 0; $i -lt $script:Clis.Count; $i++) {
    if ($i -lt $startIdx -or $drawn -ge $maxCli) { continue }
    $drawn++
    $c = $script:Clis[$i]
    $rail = if ($i -eq $FocusIdx) { "$($p.Hot)$railG$($p.Rst)" } else { " " }
    $mark = if ($c.Selected) { "[x]" } else { "[ ]" }
    $markCol = if ($c.Selected) { $p.Pri } else { $p.Muted }
    $bc = if ($c.Selected) { $p.Badge[$c.Code] } else { $p.Badge["OFF"] }
    $sym = if ($c.Status -eq "synced") { if ($p.Ascii) { "+" } else { $CH_DOT } } elseif ($c.Status -eq "update") { if ($p.Ascii) { "^" } else { $CH_UP } } else { if ($p.Ascii) { "-" } else { $CH_RING } }
    $sc = if ($c.Status -eq "synced") { $p.Ok } elseif ($c.Status -eq "update") { $p.Warn } else { $p.Dim }
    $stText = if ($c.StatusText) { $c.StatusText } else { $c.Status }
    if ($p.Ascii) {
      [void]$sb.Append(("  {0} {1} [{2}] {3,-15} {4,-9} {5} {6,-11} {7,-20}{8}" -f $rail, $mark, $c.Code, $c.Name, $c.Ver, $sym, $stText, $c.Desc, $eol))
    } else {
      [void]$sb.Append(("  {0} {1}{2}{3} {4} {5} {3} {6}{7,-15}{3} {8}{9,-9}{3} {10}{11} {12,-11}{3} {13}{14,-20}{3}{15}" -f $rail, $markCol, $mark, $p.Rst, $bc, $c.Code, $p.Fg, $c.Name, $p.Dim, $c.Ver, $sc, $sym, $stText, $p.Muted, $c.Desc, $eol))
    }
  }

  $fc = $script:Clis[$FocusIdx]
  $fState = if ($fc.Selected) { "INCLUDED - Space to skip" } else { "SKIPPED - Space to include" }
  $fCol = if ($fc.Selected) { $p.Ok } else { $p.Muted }
  $rowAct = "  " + (Format-KeyCap "dim" "F1" "Help") + " " + (Format-KeyCap "pri" "F2" "Dry-Run") + " " + (Format-KeyCap "dim" "F4" "Update") + " " + (Format-KeyCap "dim" "F5" "Verify") + " " + (Format-KeyCap "dim" "F6" "Rollback") + " " + (Format-KeyCap "dim" "F7" "Theme") + " " + (Format-KeyCap "dim" "F8" "Pause")
  $rowCtl = "  " + (Format-KeyCap "dim" $arrowLbl "Move") + " " + (Format-KeyCap "dim" "Space" "Toggle") + " " + (Format-KeyCap "pri" "Enter" "Sync") + " " + (Format-KeyCap "hot" "F9/Ctrl+X" "Kill") + " " + (Format-KeyCap "dim" $exitLbl "Exit")

  if ($compact) {
    if ($Notice) {
      [void]$sb.Append(("  {0}! {1}{2}{3}" -f $p.Warn, $Notice, $p.Rst, $eol))
    } else {
      $shortDet = if ($fc.Detail.Length -gt 46) { $fc.Detail.Substring(0, 46) } else { $fc.Detail }
      [void]$sb.Append(("  {0}Focused:{1} {2} {3}({4}/8){1} - {5}{6}" -f $p.Muted, $p.Rst, $fc.Name, $p.Dim, $selCount, $shortDet, $eol))
    }
    if ($winRows -lt 12) {
      $rowMin = "  " + (Format-KeyCap "dim" "F1" "Help") + " " + (Format-KeyCap "pri" "Enter" "Sync") + " " + (Format-KeyCap "hot" "F9/Ctrl+X" "Kill") + " " + (Format-KeyCap "dim" $exitLbl "Exit")
      [void]$sb.Append("$rowMin$ESC[K$ESC[J$ESC[?2026l")
    } else {
      [void]$sb.Append("$rowAct$eol$rowCtl$ESC[K$ESC[J$ESC[?2026l")
    }
  } else {
    [void]$sb.Append("  $div$eol")
    [void]$sb.Append(("  {0}Focused:{1} {2}{3}{1}  {4}[{5}]{1}  {6}({7}/8 selected){1}{8}" -f $p.Muted, $p.Rst, $p.Fg, $fc.Name, $fCol, $fState, $p.Dim, $selCount, $eol))
    [void]$sb.Append(("  {0}Scope:{1}   {2}{3}{1}{4}" -f $p.Muted, $p.Rst, $p.Dim, $fc.Detail, $eol))
    if ($Notice) {
      [void]$sb.Append(("  {0}Notice:{1}  {0}{2}{1}{3}" -f $p.Warn, $p.Rst, $Notice, $eol))
    } elseif ($selCount -gt 0) {
      [void]$sb.Append(("  {0}Next:{1}    Press {2}Enter{1} to sync {3} CLIs - {2}F2{1} dry-run first - {4}F1{1} help{5}" -f $p.Muted, $p.Rst, $p.Pri, $selCount, $p.Dim, $eol))
    } else {
      [void]$sb.Append(("  {0}Next:{1}    Press {2}Space{1} to select at least 1 CLI before syncing{3}" -f $p.Warn, $p.Rst, $p.Pri, $eol))
    }
    [void]$sb.Append("  $div$eol")
    [void]$sb.Append("$rowAct$eol$rowCtl$ESC[K$ESC[J$ESC[?2026l")
  }
  [Console]::Write($sb.ToString())
}

function Write-KitsuneHelp {
  $p = $script:Pal
  $div = Get-Divider
  $eol = "$ESC[K`r`n"
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append("$ESC[?2026h$ESC[H")
  [void]$sb.Append(("  {0}{1}ai-sync v{2} - Help & Shortcut Reference{3}  {4}(windows){3}{5}" -f $p.Pri, $p.Bold, $AiSyncVersion, $p.Rst, $p.Muted, $eol))
  [void]$sb.Append("  $div$eol")
  [void]$sb.Append(("  {0}How ai-sync works (3 safe steps):{1}{2}" -f $p.Fg, $p.Rst, $eol))
  [void]$sb.Append(("  {0}1.{1} Pick CLIs with Up/Down + Space (VS Code and OpenClaw are opt-in).{2}" -f $p.Hot, $p.Rst, $eol))
  [void]$sb.Append(("  {0}2.{1} Press F2 to preview safely, or Enter to merge + snapshot backup.{2}" -f $p.Hot, $p.Rst, $eol))
  [void]$sb.Append(("  {0}3.{1} Press F5 to run 12 checks, or F6 to inspect & restore snapshots.{2}" -f $p.Hot, $p.Rst, $eol))
  [void]$sb.Append("  $div$eol")
  [void]$sb.Append(("  {0}Navigation & Selection{1}{2}" -f $p.Pri, $p.Rst, $eol))
  [void]$sb.Append("    Up/Down or j/k   Move highlight rail across CLIs$eol")
  [void]$sb.Append("    Space            Include [x] or skip [ ] the highlighted CLI$eol")
  [void]$sb.Append("    F3 or a          Toggle pure ASCII / monochrome display$eol")
  [void]$sb.Append(("  {0}Workflow Actions{1}{2}" -f $p.Pri, $p.Rst, $eol))
  [void]$sb.Append("    Enter            Sync selected CLIs (atomic merge + backup)$eol")
  [void]$sb.Append("    F2 or d          Dry-run preview (shows changes, writes nothing)$eol")
  [void]$sb.Append("    F4 or u          Check bundle updates (git pull / remote tarball)$eol")
  [void]$sb.Append("    F5 or v          Run 12-check verification suite$eol")
  [void]$sb.Append("    F6 or b          List rollback snapshots & restore command$eol")
  [void]$sb.Append(("  {0}Display{1}{2}" -f $p.Pri, $p.Rst, $eol))
  [void]$sb.Append("    F7 or t          Cycle theme (cobalt-rose / rose-cobalt / slate-duo)$eol")
  [void]$sb.Append("    F8 or p          Pause or resume 3D-Spin Kitsune (4 FPS)$eol")
  [void]$sb.Append(("  {0}Exit & Force-Kill Shortcuts{1}{2}" -f $p.Hot, $p.Rst, $eol))
  [void]$sb.Append("    F9 or Ctrl+X     Force-kill / Abort immediately (exit code 130)$eol")
  [void]$sb.Append("    F10, F12, Esc,   Exit cleanly without making changes (exit code 0)$eol")
  [void]$sb.Append("    Ctrl+D, Ctrl+C, q$eol")
  [void]$sb.Append("  $div$eol")
  $foot = "  " + (Format-KeyCap "pri" "F1/Esc" "Close help") + "  " + (Format-KeyCap "hot" "F9/Ctrl+X" "Kill (130)") + "  " + (Format-KeyCap "dim" "F10/F12/Ctrl+D/C/q" "Exit (0)")
  [void]$sb.Append("$foot$ESC[K$ESC[J$ESC[?2026l")
  [Console]::Write($sb.ToString())
}

function Write-KitsuneMeta {
  param([string]$AnimMode, [bool]$Playing, [int]$FrameIdx)
  $p = $script:Pal
  $meta = Get-KitsuneMeta -AnimMode $AnimMode -Playing $Playing -FrameIdx $FrameIdx
  [Console]::Write("$ESC[?2026h$ESC[1;43H$($p.Muted)$meta$($p.Rst)$ESC[K$ESC[?2026l")
}

function Write-KitsunePartial {
  param([array]$Frames, [int]$FrameIdx, [string]$AnimMode, [bool]$Playing)
  $p = $script:Pal
  $f = $Frames[$FrameIdx]
  $meta = Get-KitsuneMeta -AnimMode $AnimMode -Playing $Playing -FrameIdx $FrameIdx
  [Console]::Write("$ESC[?2026h$ESC[1;3H$($f[0])$ESC[2;3H$($f[1])$ESC[3;3H$($f[2])$ESC[4;3H$($f[3])$ESC[1;43H$($p.Muted)$meta$($p.Rst)$ESC[K$ESC[?2026l")
}

function Invoke-KitsuneTui {
  $themes = @("cobalt-rose", "rose-cobalt", "slate-duo")
  $frameIdx = 0; $focusIdx = 0; $playing = ($Anim -ne "static"); $helpOpen = $false; $notice = ""
  $frames = Build-KitsuneFrames -AnimMode $Anim -Pal $script:Pal
  $action = "quit"
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $prevTreatCtrlC = [Console]::TreatControlCAsInput

  try {
    [Console]::TreatControlCAsInput = $true
    [Console]::CursorVisible = $false
    [Console]::Write("$ESC[?1049h$ESC[?25l$ESC[2J$ESC[H")
    Write-KitsuneFull -Frames $frames -FrameIdx $frameIdx -FocusIdx $focusIdx -ThemeName $Theme -AnimMode $Anim -Playing $playing -Notice $notice

    while ($true) {
      if ([Console]::KeyAvailable) {
        $ki = [Console]::ReadKey($true)
        $isCtrl = ($ki.Modifiers -band [ConsoleModifiers]::Control) -ne 0
        $redraw = $false
        $done = $false

        if ($helpOpen) {
          if ($ki.Key -eq "F9" -or ($isCtrl -and $ki.Key -eq "X")) { $action = "kill"; $done = $true }
          elseif ($ki.Key -in @("F10", "F12", "Q") -or ($isCtrl -and $ki.Key -in @("C", "D"))) { $action = "quit"; $done = $true }
          else { $helpOpen = $false; $redraw = $true }
        } else {
          if ($ki.Key -eq "F9" -or ($isCtrl -and $ki.Key -eq "X")) { $action = "kill"; $done = $true }
          elseif ($ki.Key -in @("F10", "F12", "Escape", "Q") -or ($isCtrl -and $ki.Key -in @("C", "D"))) { $action = "quit"; $done = $true }
          elseif ($ki.Key -in @("F1", "H") -or $ki.KeyChar -eq "?") { $helpOpen = $true; Write-KitsuneHelp }
          elseif ($ki.Key -in @("UpArrow", "K")) { $focusIdx = ($focusIdx + $script:Clis.Count - 1) % $script:Clis.Count; $notice = ""; $redraw = $true }
          elseif ($ki.Key -in @("DownArrow", "J")) { $focusIdx = ($focusIdx + 1) % $script:Clis.Count; $notice = ""; $redraw = $true }
          elseif ($ki.Key -eq "Spacebar") { $script:Clis[$focusIdx].Selected = (-not $script:Clis[$focusIdx].Selected); $notice = ""; $redraw = $true }
          elseif ($ki.Key -eq "Enter") {
            $sc = ($script:Clis | Where-Object { $_.Selected }).Count
            if ($sc -eq 0) { $notice = "Select at least 1 CLI with Space first (or press F10/Ctrl+D to exit)."; $redraw = $true }
            else { $action = "sync"; $done = $true }
          }
          elseif ($ki.Key -in @("F2", "D")) {
            $sc = ($script:Clis | Where-Object { $_.Selected }).Count
            if ($sc -eq 0) { $notice = "Select at least 1 CLI with Space before running dry-run preview."; $redraw = $true }
            else { $action = "dry-run"; $done = $true }
          }
          elseif ($ki.Key -in @("F7", "T")) {
            $idx = ($themes.IndexOf($Theme) + 1) % $themes.Count
            $Theme = $themes[$idx]; $script:Pal = Get-Palette -ThemeName $Theme -UseAscii $script:UseAscii
            $frames = Build-KitsuneFrames -AnimMode $Anim -Pal $script:Pal
            $redraw = $true
          }
          elseif ($ki.Key -in @("F3", "A")) {
            $script:UseAscii = (-not $script:UseAscii); $script:Pal = Get-Palette -ThemeName $Theme -UseAscii $script:UseAscii
            $frames = Build-KitsuneFrames -AnimMode $Anim -Pal $script:Pal
            $redraw = $true
          }
          elseif ($ki.Key -in @("F8", "P")) {
            if ($Anim -ne "static") {
              $playing = (-not $playing)
              Write-KitsuneMeta -AnimMode $Anim -Playing $playing -FrameIdx $frameIdx
              $sw.Restart()
            }
          }
          elseif ($ki.Key -in @("F4", "U")) { $action = "update"; $done = $true }
          elseif ($ki.Key -in @("F5", "V")) { $action = "verify"; $done = $true }
          elseif ($ki.Key -in @("F6", "B")) { $action = "rollback"; $done = $true }
        }
        if ($done) { break }
        if ($redraw) {
          Write-KitsuneFull -Frames $frames -FrameIdx $frameIdx -FocusIdx $focusIdx -ThemeName $Theme -AnimMode $Anim -Playing $playing -Notice $notice
        }
      } elseif ((-not $helpOpen) -and $playing -and $Anim -ne "static" -and $sw.ElapsedMilliseconds -ge 250) {
        $sw.Restart()
        $frameIdx = ($frameIdx + 1) % 8
        Write-KitsunePartial -Frames $frames -FrameIdx $frameIdx -AnimMode $Anim -Playing $playing
      } else {
        Start-Sleep -Milliseconds 40
      }
    }
  } finally {
    [Console]::Write("$ESC[?2026l$ESC[0m$ESC[?25h$ESC[?1049l")
    [Console]::CursorVisible = $true
    [Console]::TreatControlCAsInput = $prevTreatCtrlC
  }
  return $action
}

# --- Main dispatcher ---
if ([string]::IsNullOrEmpty($Command)) {
  if ((-not $Yes) -and (-not [Console]::IsInputRedirected) -and (-not [Console]::IsOutputRedirected)) {
    $Command = "tui"
  } else {
    $Command = "status"
  }
}

switch ($Command) {
  "help" {
    Get-Help $MyInvocation.MyCommand.Path
    exit 0
  }
  "version" {
    Write-Host "ai-sync $AiSyncVersion (windows)"
    exit 0
  }
  "check-update" {
    try {
      $hdr = @{ "Accept" = "application/vnd.github+json"; "User-Agent" = "ai-sync/$AiSyncVersion" }
      $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/$AiSyncGithubRepo/releases/latest" -Headers $hdr -TimeoutSec 3
      $latest = ($rel.tag_name -replace '^v', '')
      if ([version]$latest -gt [version]$AiSyncVersion) {
        Write-Host "[update] New release available: v$latest (current v$AiSyncVersion) - run: .\ai-sync.ps1 update"
      } else {
        Write-Host "[ok] Up to date: ai-sync v$AiSyncVersion (latest v$latest on $AiSyncGithubRepo)"
      }
    } catch {
      Write-Warning "Could not reach GitHub releases for $AiSyncGithubRepo (offline or no release yet)."
    }
    exit 0
  }
  "status" { Show-StatusTable; exit 0 }
  "doctor" { Show-StatusTable; exit 0 }
  "verify" {
    $vArgs = @()
    if ($SkipTools) { $vArgs += "-SkipTools" }
    if ($TargetHome) { $vArgs += @("-TargetHome", $TargetHome) }
    & (Join-Path $BundleRoot "verify.ps1") @vArgs
    exit $LASTEXITCODE
  }
  "rollback" {
    if ($List) {
      Invoke-MergePy @("snapshot-list", "--target-home", $TargetHome)
      exit 0
    }
    $rbArgs = @("rollback", "--target-home", $TargetHome, "--snapshot", $Snapshot)
    if ($DryRun) { $rbArgs += "--dry-run" }
    Invoke-MergePy $rbArgs
    exit 0
  }
  "update" { Invoke-UpdatePipeline; exit 0 }
  "install" { Invoke-InstallPipeline; exit 0 }
  "sync" { Invoke-InstallPipeline; exit 0 }
  "tui" {
    $act = Invoke-KitsuneTui
    if ($act -eq "sync") { Invoke-InstallPipeline }
    elseif ($act -eq "dry-run") { $DryRun = $true; Invoke-InstallPipeline }
    elseif ($act -eq "update") { Invoke-UpdatePipeline }
    elseif ($act -eq "verify") { & (Join-Path $BundleRoot "verify.ps1") -TargetHome $TargetHome }
    elseif ($act -eq "rollback") {
      Invoke-MergePy @("snapshot-list", "--target-home", $TargetHome)
      Write-Host ""
      Write-Host "To restore a snapshot: .\ai-sync.ps1 rollback -Snapshot <id>  (add -DryRun to preview)"
    }
    elseif ($act -eq "kill") {
      Write-Error "ai-sync: aborted by kill shortcut (F9 / Ctrl+X) - no changes made."
      exit 130
    }
    else {
      Write-Host "ai-sync: exited cleanly (no changes made)."
    }
    exit 0
  }
}
