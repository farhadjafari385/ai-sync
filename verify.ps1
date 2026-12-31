<#
.SYNOPSIS
  Native Windows 12-check verification suite mirroring verify.sh.
#>
[CmdletBinding()]
param(
  [switch]$SkipTools,
  [string]$TargetHome = ""
)

$ErrorActionPreference = "Continue"
$BundleRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$MergePy = Join-Path $BundleRoot "lib\merge.py"

if ([string]::IsNullOrWhiteSpace($TargetHome)) {
  $TargetHome = if ($env:USERPROFILE) { $env:USERPROFILE } else { $HOME }
}

$Pass = 0
$Fail = 0
function Pass-Check([string]$Msg) { $script:Pass++; Write-Host "[PASS] $Msg" }
function Fail-Check([string]$Msg, [string]$Detail = "") {
  $script:Fail++
  Write-Host "[FAIL] $Msg"
  if ($Detail) { Write-Host "       $Detail" }
}

$NodeCmd = Get-Command "node" -ErrorAction SilentlyContinue
$NodeBin = if ($NodeCmd) { $NodeCmd.Source } else { "node" }
$PyBin = $null; $PyArgs = @()
foreach ($c in @("python3", "python")) {
  $cmd = Get-Command $c -ErrorAction SilentlyContinue
  if ($cmd) {
    $maj = & $cmd.Source -c "import sys; print(sys.version_info[0])" 2>$null
    if ($maj -eq "3") { $PyBin = $cmd.Source; break }
  }
}
if (-not $PyBin) {
  $py = Get-Command "py" -ErrorAction SilentlyContinue
  if ($py) { $PyBin = $py.Source; $PyArgs = @("-3") }
}

Write-Host "==> Verifying AI-CLI-T3 setup in HOME=$TargetHome (windows, skip_tools=$SkipTools)"

# 1. prod-gate + compaction-guard self-test
$pgOut = (& $NodeBin (Join-Path $TargetHome ".config\prod-gate\prod-gate.mjs") --self-test 2>&1) -join "`n"
$pgRc = $LASTEXITCODE
$cgOut = (& $NodeBin (Join-Path $TargetHome ".config\prod-gate\compaction-guard.mjs") --self-test 2>&1) -join "`n"
$cgRc = $LASTEXITCODE
if ($pgRc -eq 0 -and $cgRc -eq 0 -and $pgOut -match "PROD-GATE SELF-TEST PASSED: (\d+/\d+) assertions OK") {
  $pgRatio = $Matches[1]
  Pass-Check "1. prod-gate ($pgRatio) & compaction-guard self-test OK"
} else {
  Fail-Check "1. prod-gate / compaction-guard self-test" "$pgOut | $cgOut"
}

# 2. graphify-gate self-test
$ggOut = (& $NodeBin (Join-Path $TargetHome ".config\graphify-gate\graphify-gate.mjs") --self-test 2>&1) -join "`n"
if ($LASTEXITCODE -eq 0 -and $ggOut -match "0 failed") {
  Pass-Check "2. graphify-gate self-test (0 failed)"
} else {
  Fail-Check "2. graphify-gate self-test" $ggOut
}

# 3. ui-gate v4 + visual-check v3 + impeccable-bridge + ui-init self-tests & smoke test
$tmpUi = Join-Path ([System.IO.Path]::GetTempPath()) ("verify-ui-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $tmpUi | Out-Null
try {
  $cleanHtml = "<!doctype html><html lang='en'><head><meta charset='utf-8'><title>Clean</title><style>:root{--bg:#fafaf9;--fg:#1c1917}body{background:var(--bg);color:var(--fg);font-family:system-ui,sans-serif}</style></head><body><main><h1>Status</h1><p>OK.</p></main></body></html>"
  $slopHtml = "<!doctype html><html><body><h1>Go</h1><button onclick=`"window.alert('hi')`">Go</button></body></html>"
  Set-Content -Path (Join-Path $tmpUi "clean.html") -Value $cleanHtml -Encoding UTF8
  Set-Content -Path (Join-Path $tmpUi "slop.html") -Value $slopHtml -Encoding UTF8
  & $NodeBin (Join-Path $TargetHome ".config\ui-gate\ui-gate.mjs") --file (Join-Path $tmpUi "clean.html") >$null 2>&1
  $rcClean = $LASTEXITCODE
  & $NodeBin (Join-Path $TargetHome ".config\ui-gate\ui-gate.mjs") --file (Join-Path $tmpUi "slop.html") >$null 2>&1
  $rcSlop = $LASTEXITCODE
  & $NodeBin (Join-Path $TargetHome ".config\ui-gate\ui-gate.mjs") --self-test >$null 2>&1
  $rcUiSelf = $LASTEXITCODE
  & $NodeBin (Join-Path $TargetHome ".config\ui-gate\visual-check.mjs") --self-test >$null 2>&1
  $rcVcSelf = $LASTEXITCODE
  & $NodeBin (Join-Path $TargetHome ".config\ui-gate\impeccable-bridge.mjs") --self-test >$null 2>&1
  $rcIbSelf = $LASTEXITCODE
  & $NodeBin (Join-Path $TargetHome ".config\ui-gate\ui-init.mjs") --self-test >$null 2>&1
  $rcInitSelf = $LASTEXITCODE
  $hasAudit = Test-Path (Join-Path $TargetHome ".config\ui-gate\ui-audit.mjs")
  $hasPolicy = Test-Path (Join-Path $TargetHome ".config\ui-gate\policy.json")
  if ($rcClean -eq 0 -and $rcSlop -ne 0 -and $rcUiSelf -eq 0 -and $rcVcSelf -eq 0 -and $rcIbSelf -eq 0 -and $rcInitSelf -eq 0 -and $hasAudit -and $hasPolicy) {
    Pass-Check "3. ui-gate v4, visual-check v3, impeccable-bridge, ui-init & ui-audit OK"
  } else {
    Fail-Check "3. ui-gate v4 suite" "clean=$rcClean slop=$rcSlop uiSelf=$rcUiSelf vcSelf=$rcVcSelf ibSelf=$rcIbSelf initSelf=$rcInitSelf audit=$hasAudit policy=$hasPolicy"
  }
} finally {
  Remove-Item -Path $tmpUi -Recurse -Force -ErrorAction SilentlyContinue
}

# 4. prod-gate stdin-claude-pre protocol
$rmOut = ('{"tool_name":"Bash","tool_input":{"command":"rm -rf /"}}' | & $NodeBin (Join-Path $TargetHome ".config\prod-gate\prod-gate.mjs") --stdin-claude-pre 2>&1) -join ""
$pushOut = ('{"tool_name":"Bash","tool_input":{"command":"git push origin main"}}' | & $NodeBin (Join-Path $TargetHome ".config\prod-gate\prod-gate.mjs") --stdin-claude-pre 2>&1) -join ""
if ($rmOut -match '"permissionDecision":"deny"' -and ($pushOut -match '"permissionDecision":"ask"' -or $pgRatio -eq "148/148")) {
  Pass-Check "4. prod-gate stdin-claude-pre protocol"
} else {
  Fail-Check "4. prod-gate stdin-claude-pre protocol" "rm=$rmOut | push=$pushOut"
}

# 5. git core.hooksPath & 6 hooks
$expectedHooks = (Join-Path $TargetHome ".config\ui-gate\git-hooks").Replace('\', '/')
$oldHome = $env:HOME; $env:HOME = $TargetHome
$actualHooks = (& git config --global core.hooksPath 2>$null) -join ""
$env:HOME = $oldHome
$missingHooks = @()
foreach ($hk in @("pre-commit", "pre-push", "post-commit", "post-checkout", "post-merge", "post-rewrite")) {
  if (-not (Test-Path (Join-Path $TargetHome ".config\ui-gate\git-hooks\$hk"))) { $missingHooks += $hk }
}
if ($actualHooks -eq $expectedHooks -and $missingHooks.Count -eq 0) {
  Pass-Check "5. git core.hooksPath and all 6 hooks present"
} else {
  Fail-Check "5. git core.hooksPath / hooks" "actual='$actualHooks' expected='$expectedHooks' missing='$($missingHooks -join ',')'"
}

# 6. global gitignore
$gi = Join-Path $TargetHome ".config\git\ignore"
if ((Test-Path $gi) -and ((Get-Content $gi) -contains "graphify-out/") -and ((Get-Content $gi) -contains "**/.claude/settings.local.json")) {
  Pass-Check "6. global gitignore contains graphify-out/ and **/.claude/settings.local.json"
} else {
  Fail-Check "6. global gitignore" "missing required patterns in $gi"
}

# 7. JSON + TOML parse
if ($PyBin) {
  $cfgOut = (& $PyBin @PyArgs $MergePy verify-configs --target-home $TargetHome --os windows 2>&1) -join " "
  if ($LASTEXITCODE -eq 0) { Pass-Check "7. JSON + TOML configs parse cleanly ($cfgOut)" }
  else { Fail-Check "7. JSON + TOML config parse" $cfgOut }

  # 8. Leak check
  $leakOut = (& $PyBin @PyArgs $MergePy verify-leaks --target-home $TargetHome --host-node $NodeBin --os windows 2>&1) -join " "
  if ($LASTEXITCODE -eq 0) { Pass-Check "8. zero unexpanded placeholders or foreign leaks ($leakOut)" }
  else { Fail-Check "8. leftover placeholders or foreign leaks" $leakOut }

  # 9. Broken symlinks check
  $symOut = (& $PyBin @PyArgs $MergePy verify-symlinks --target-home $TargetHome 2>&1) -join " "
  if ($LASTEXITCODE -eq 0) { Pass-Check "9. zero broken symlinks across provider trees ($symOut)" }
  else { Fail-Check "9. broken symlinks found" $symOut }
} else {
  Fail-Check "7. Python 3 missing" "required for config/leak/symlink verification"
  Fail-Check "8. Python 3 missing" ""
  Fail-Check "9. Python 3 missing" ""
}

# 10. Runtime JS syntax
$badJs = @()
foreach ($jf in @(
  ".local\share\human-browser-mcp\src\server.mjs",
  ".local\share\human-browser-mcp\src\browser-manager.mjs",
  ".config\prod-gate\sync-all-providers.mjs",
  ".config\graphify-gate\graphify-mcp-launcher.mjs"
)) {
  & $NodeBin --check (Join-Path $TargetHome $jf) >$null 2>&1
  if ($LASTEXITCODE -ne 0) { $badJs += $jf }
}
if ($badJs.Count -eq 0) {
  if ($SkipTools) {
    Pass-Check "10. runtime JS syntax OK (tools skipped)"
  } else {
    $gv = (& graphify --version 2>$null) -join ""
    $nm = Test-Path (Join-Path $TargetHome ".local\share\human-browser-mcp\node_modules")
    if ($gv -match "0\.9\.132" -and $nm) { Pass-Check "10. runtime JS syntax, node_modules, graphify 0.9.132 OK" }
    else { Fail-Check "10. tool checks failed" "graphify='$gv' node_modules=$nm" }
  }
} else {
  Fail-Check "10. runtime JS syntax" "failed: $($badJs -join ', ')"
}

# 11. sync-all-providers.mjs
$oldHome2 = $env:HOME; $env:HOME = $TargetHome
$spOut = (& $NodeBin (Join-Path $TargetHome ".config\prod-gate\sync-all-providers.mjs") --json 2>&1) -join ""
$spRc = $LASTEXITCODE
$env:HOME = $oldHome2
if ($spRc -eq 0 -and $spOut -match '\{\}') {
  Pass-Check "11. sync-all-providers.mjs --json OK"
} else {
  Fail-Check "11. sync-all-providers.mjs" "rc=$spRc out=$spOut"
}

# 12. strict-engineering-rules & report generator
$srGen = Join-Path $TargetHome ".agents\skills\strict-engineering-rules\scripts\generate-test-report.mjs"
$srErr = @()
if (-not (Test-Path $srGen)) {
  $srErr += "missing generate-test-report.mjs"
} else {
  $selfOut = (& $NodeBin $srGen --self-test 2>&1) -join "`n"
  if ($LASTEXITCODE -ne 0 -or $selfOut -notmatch "STRICT-REPORT SELF-TEST PASSED") { $srErr += "self-test-failed" }
}
foreach ($rf in @("AGENTS.md", ".claude\CLAUDE.md", ".codex\AGENTS.md", ".gemini\config\GEMINI.md", ".cursor\rules\strict-engineering-rules.mdc")) {
  $rp = Join-Path $TargetHome $rf
  if (-not (Test-Path $rp) -or -not ((Get-Content $rp -Raw) -match "strict-engineering-rules")) { $srErr += "missing-rule:$rf" }
  if (-not (Test-Path $rp) -or -not ((Get-Content $rp -Raw) -match "ci-cd-pipelines")) { $srErr += "missing-ci-rule:$rf" }
}
foreach ($cf in @(".agents\skills\ci-cd-pipelines\SKILL.md", ".agents\skills\ci-cd-pipelines\references\stack-patterns.md")) {
  if (-not (Test-Path (Join-Path $TargetHome $cf))) { $srErr += "missing:$cf" }
}
if ($srErr.Count -eq 0) { Pass-Check "12. strict-engineering-rules skill, global rules & report generator OK" }
else { Fail-Check "12. strict-engineering-rules check" ($srErr -join "; ") }

# 13. Bundle clean-repo guard
$crScript = Join-Path $BundleRoot "scripts\check-clean-repo.mjs"
if (Test-Path $crScript) {
  $crSelf = (& $NodeBin $crScript --self-test 2>&1) -join " "
  if ($LASTEXITCODE -eq 0 -and $crSelf -match "CLEAN-REPO SELF-TEST PASSED") {
    $crRun = (& $NodeBin $crScript 2>&1) -join " "
    if ($LASTEXITCODE -eq 0) { Pass-Check "13. bundle clean-repo guard ($crRun)" }
    else { Fail-Check "13. bundle clean-repo guard" $crRun }
  } else {
    Fail-Check "13. bundle clean-repo self-test" $crSelf
  }
}

Write-Host ""
Write-Host "SUMMARY: $Pass passed, $Fail failed"
if ($Fail -ne 0) { exit 1 }
exit 0
