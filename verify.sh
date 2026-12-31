#!/usr/bin/env bash
# Portable end-to-end verification suite for an installed AI-CLI-T3-Rules-Skills-Locks setup.
# Works on Linux, macOS (BSD), and Git Bash on Windows. Runs all 12 checks against $HOME
# and exits non-zero if any check fails.
#
# Usage: ./verify.sh [--skip-tools]
set -uo pipefail

SKIP_TOOLS=0
while [ $# -gt 0 ]; do
  case "$1" in
    --skip-tools) SKIP_TOOLS=1 ;;
    -h|--help)
      sed -n '2,6p' "$0"
      exit 0
      ;;
    *)
      echo "ERROR: unknown option: $1" >&2
      exit 2
      ;;
  esac
  shift
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
MERGE_PY="$SCRIPT_DIR/lib/merge.py"
TARGET_HOME="${HOME:?HOME must be set}"
TMP_BASE="$(printf '%s' "${TMPDIR:-/tmp}" | sed 's:/*$::')"

detect_os() {
  case "$(uname -s 2>/dev/null || echo Linux)" in
    Darwin*) echo "macos" ;;
    CYGWIN*|MINGW*|MSYS*) echo "windows" ;;
    *) echo "linux" ;;
  esac
}
OS_NAME="$(detect_os)"

PYTHON_BIN=""
for cand in python3 python; do
  if command -v "$cand" >/dev/null 2>&1; then
    if [ "$("$cand" -c 'import sys; print(sys.version_info[0])' 2>/dev/null || echo 0)" = "3" ]; then
      PYTHON_BIN="$(command -v "$cand")"
      break
    fi
  fi
done

PASS=0
FAIL=0

ok() {
  PASS=$((PASS + 1))
  printf '[PASS] %s\n' "$1"
}

fail() {
  FAIL=$((FAIL + 1))
  printf '[FAIL] %s\n' "$1"
  [ -n "${2:-}" ] && printf '       %s\n' "$2"
}

echo "==> Verifying AI-CLI-T3 setup in HOME=$TARGET_HOME (os=$OS_NAME, skip_tools=$SKIP_TOOLS)"

# 1. prod-gate.mjs --self-test + compaction-guard.mjs --self-test
out="$(node "$TARGET_HOME/.config/prod-gate/prod-gate.mjs" --self-test 2>&1)"
rc=$?
cg_out="$(node "$TARGET_HOME/.config/prod-gate/compaction-guard.mjs" --self-test 2>&1)"
cg_rc=$?
PG_RATIO="$(printf '%s' "$out" | sed -nE 's/.*PROD-GATE SELF-TEST PASSED: ([0-9]+\/[0-9]+) assertions OK.*/\1/p' | head -n 1)"
PG_MODE="standard"
if [ "$PG_RATIO" = "148/148" ]; then
  PG_MODE="no-prompt"
fi
if [ "$rc" -eq 0 ] && [ "$cg_rc" -eq 0 ] && [ -n "$PG_RATIO" ]; then
  ok "1. prod-gate ($PG_RATIO, mode=$PG_MODE) & compaction-guard self-test OK"
else
  fail "1. prod-gate / compaction-guard self-test" "pg_rc=$rc cg_rc=$cg_rc pg=$(printf '%s' "$out" | tail -n 2 | tr '\n' ' ') cg=$(printf '%s' "$cg_out" | tail -n 2 | tr '\n' ' ')"
fi

# 2. graphify-gate.mjs --self-test (21 passed, 0 failed)
out="$(node "$TARGET_HOME/.config/graphify-gate/graphify-gate.mjs" --self-test 2>&1)"
rc=$?
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q '0 failed'; then
  ok "2. graphify-gate self-test (0 failed)"
else
  fail "2. graphify-gate self-test" "rc=$rc output=$(printf '%s' "$out" | tail -n 3 | tr '\n' ' ')"
fi

# 3. ui-gate v4 + visual-check v3 + impeccable-bridge + ui-init self-tests & smoke test
TMP_UI="$(mktemp -d "$TMP_BASE/verify-ui-XXXXXX")"
cat > "$TMP_UI/clean.html" <<'HTML'
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Clean Page</title>
  <style>
    :root { --bg: #fafaf9; --fg: #1c1917; }
    body { background: var(--bg); color: var(--fg); font-family: system-ui, sans-serif; }
  </style>
</head>
<body><main><h1>Status</h1><p>All services reachable.</p></main></body>
</html>
HTML
cat > "$TMP_UI/slop.html" <<'HTML'
<!doctype html>
<html><body><h1>Launch 🚀</h1><button onclick="window.alert('hi')">Go</button></body></html>
HTML
node "$TARGET_HOME/.config/ui-gate/ui-gate.mjs" --file "$TMP_UI/clean.html" >/dev/null 2>&1
rc_clean=$?
node "$TARGET_HOME/.config/ui-gate/ui-gate.mjs" --file "$TMP_UI/slop.html" >/dev/null 2>&1
rc_slop=$?
ui_self="$(node "$TARGET_HOME/.config/ui-gate/ui-gate.mjs" --self-test 2>&1)"
rc_ui_self=$?
vc_self="$(node "$TARGET_HOME/.config/ui-gate/visual-check.mjs" --self-test 2>&1)"
rc_vc_self=$?
ib_self="$(node "$TARGET_HOME/.config/ui-gate/impeccable-bridge.mjs" --self-test 2>&1)"
rc_ib_self=$?
init_self="$(node "$TARGET_HOME/.config/ui-gate/ui-init.mjs" --self-test 2>&1)"
rc_init_self=$?
ui_bin_err=""
[ -x "$TARGET_HOME/.local/bin/ui-audit" ] || ui_bin_err="${ui_bin_err}missing:ui-audit "
[ -x "$TARGET_HOME/.local/bin/ui-init" ] || ui_bin_err="${ui_bin_err}missing:ui-init "
[ -f "$TARGET_HOME/.config/ui-gate/policy.json" ] || ui_bin_err="${ui_bin_err}missing:policy.json "
node --check "$TARGET_HOME/.config/opencode/plugins/ui-gate.js" >/dev/null 2>&1 || ui_bin_err="${ui_bin_err}bad:opencode-ui-gate "
if grep -q -- '--dfns-' "$TARGET_HOME/.agents/skills/product-design-ui-ux/SKILL.md" 2>/dev/null; then
  ui_bin_err="${ui_bin_err}stale-devops-skill "
fi
rm -rf "$TMP_UI"
if [ "$rc_clean" -eq 0 ] && [ "$rc_slop" -ne 0 ] && [ "$rc_ui_self" -eq 0 ] && [ "$rc_vc_self" -eq 0 ] && [ "$rc_ib_self" -eq 0 ] && [ "$rc_init_self" -eq 0 ] && [ -z "$ui_bin_err" ]; then
  ok "3. ui-gate v4, visual-check v3, impeccable-bridge, ui-init, ui-audit & unified skill OK"
else
  fail "3. ui-gate v4 suite" "clean=$rc_clean slop=$rc_slop ui_self=$rc_ui_self vc_self=$rc_vc_self ib_self=$rc_ib_self init_self=$rc_init_self bin='$ui_bin_err'"
fi

# 4. prod-gate.mjs --stdin-claude-pre protocol
res_rm="$(printf '{"tool_name":"Bash","tool_input":{"command":"rm -rf /"}}' | node "$TARGET_HOME/.config/prod-gate/prod-gate.mjs" --stdin-claude-pre 2>&1)"
res_push="$(printf '{"tool_name":"Bash","tool_input":{"command":"git push origin main"}}' | node "$TARGET_HOME/.config/prod-gate/prod-gate.mjs" --stdin-claude-pre 2>&1)"
if printf '%s' "$res_rm" | grep -q '"permissionDecision":"deny"' && printf '%s' "$res_push" | grep -q '"permissionDecision":"ask"'; then
  ok "4. prod-gate stdin-claude-pre protocol (rm->deny, push->ask)"
elif [ "$PG_MODE" = "no-prompt" ] && printf '%s' "$res_rm" | grep -q '"permissionDecision":"deny"' && ! printf '%s' "$res_push" | grep -q '"permissionDecision":"deny"'; then
  ok "4. prod-gate stdin-claude-pre protocol (rm->deny, push->allow [live no-prompt mode])"
else
  fail "4. prod-gate stdin-claude-pre protocol" "mode=$PG_MODE rm=$res_rm | push=$res_push"
fi

# 5. git core.hooksPath & 6 executable git hooks
EXPECTED_HOOKS="$TARGET_HOME/.config/ui-gate/git-hooks"
ACTUAL_HOOKS="$(HOME="$TARGET_HOME" git config --global core.hooksPath 2>/dev/null || true)"
missing_hooks=""
for hk in pre-commit pre-push post-commit post-checkout post-merge post-rewrite; do
  if [ ! -x "$EXPECTED_HOOKS/$hk" ]; then
    missing_hooks="$missing_hooks $hk"
  fi
done
if [ "$ACTUAL_HOOKS" = "$EXPECTED_HOOKS" ] && [ -z "$missing_hooks" ]; then
  ok "5. git core.hooksPath and all 6 executable hooks"
else
  fail "5. git core.hooksPath / hooks" "actual='$ACTUAL_HOOKS' expected='$EXPECTED_HOOKS' non_exec='$missing_hooks'"
fi

# 6. global gitignore entries
GIT_IGNORE="$TARGET_HOME/.config/git/ignore"
if [ -f "$GIT_IGNORE" ] && grep -qxF 'graphify-out/' "$GIT_IGNORE" && grep -qxF '**/.claude/settings.local.json' "$GIT_IGNORE"; then
  ok "6. global gitignore contains graphify-out/ and **/.claude/settings.local.json"
else
  fail "6. global gitignore" "missing file or required patterns in $GIT_IGNORE"
fi

# 7. Parse all installed JSON configs + ~/.codex/config.toml (portable Python 3.8+)
if [ -z "$PYTHON_BIN" ]; then
  fail "7. JSON + TOML config parse" "python3 not found"
  fail "8. leftover placeholders or foreign home leaks" "python3 not found"
  fail "9. broken symlinks check" "python3 not found"
else
  if [ -f "$MERGE_PY" ]; then
    parse_out="$("$PYTHON_BIN" "$MERGE_PY" verify-configs --target-home "$TARGET_HOME" --os "$OS_NAME" 2>&1)"
    rc=$?
  else
    parse_out="$("$PYTHON_BIN" - "$TARGET_HOME" <<'PY'
import json, pathlib, sys
home = pathlib.Path(sys.argv[1])
files = [
    ".claude/settings.json", ".claude.json", ".claude/plugins/installed_plugins.json",
    ".claude/plugins/known_marketplaces.json", ".codex/hooks.json",
    ".gemini/config/hooks.json", ".gemini/config/mcp_config.json", ".gemini/settings.json",
    ".cursor/hooks.json", ".cursor/mcp.json", ".cursor/cli-config.json",
    ".config/opencode/opencode.json", ".t3/userdata/keybindings.json", ".t3/userdata/settings.json",
]
errors = []
for rel in files:
    p = home / rel
    if not p.is_file():
        errors.append(f"missing:{rel}")
        continue
    try:
        json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:
        errors.append(f"bad-json:{rel}:{e}")
if not (home / ".codex" / "config.toml").is_file():
    errors.append("missing:.codex/config.toml")
if errors:
    print("ERR " + "; ".join(errors))
    sys.exit(1)
print(f"OK parsed={len(files)+1}")
PY
)"
    rc=$?
  fi
  if [ "$rc" -eq 0 ]; then
    ok "7. JSON + TOML configs parse cleanly ($parse_out)"
  else
    fail "7. JSON + TOML config parse" "$parse_out"
  fi

  # 8. Zero unexpanded placeholders or foreign /home, /Users, C:\Users leaks
  HOST_NODE_BIN="$(command -v node 2>/dev/null || true)"
  leak_out="$("$PYTHON_BIN" "$MERGE_PY" verify-leaks --target-home "$TARGET_HOME" --host-node "$HOST_NODE_BIN" --os "$OS_NAME" 2>&1)"
  if [ $? -eq 0 ]; then
    ok "8. zero unexpanded placeholders or foreign home leaks ($leak_out)"
  else
    fail "8. leftover placeholders or foreign home leaks" "$leak_out"
  fi

  # 9. Zero broken symlinks across provider trees (portable Python scan, replaces GNU find -xtype l)
  sym_out="$("$PYTHON_BIN" "$MERGE_PY" verify-symlinks --target-home "$TARGET_HOME" 2>&1)"
  if [ $? -eq 0 ]; then
    ok "9. zero broken symlinks across provider trees ($sym_out)"
  else
    fail "9. broken symlinks found" "$sym_out"
  fi
fi

# 10. human-browser-mcp + cross-platform Node helpers syntax (+ tools when not --skip-tools)
syn_err=""
node --check "$TARGET_HOME/.local/share/human-browser-mcp/src/server.mjs" >/dev/null 2>&1 || syn_err="${syn_err}server.mjs "
node --check "$TARGET_HOME/.local/share/human-browser-mcp/src/browser-manager.mjs" >/dev/null 2>&1 || syn_err="${syn_err}browser-manager.mjs "
node --check "$TARGET_HOME/.config/prod-gate/sync-all-providers.mjs" >/dev/null 2>&1 || syn_err="${syn_err}sync-all-providers.mjs "
node --check "$TARGET_HOME/.config/graphify-gate/graphify-mcp-launcher.mjs" >/dev/null 2>&1 || syn_err="${syn_err}graphify-mcp-launcher.mjs "
if [ -n "$syn_err" ]; then
  fail "10. human-browser-mcp/Node helpers syntax" "node --check failed: $syn_err"
elif [ "$SKIP_TOOLS" -eq 1 ]; then
  ok "10. human-browser-mcp & Node helpers syntax OK (tool checks skipped via --skip-tools)"
else
  t_err=""
  gv="$(graphify --version 2>/dev/null || true)"
  printf '%s' "$gv" | grep -q '0.9.132' || t_err="${t_err}graphify='$gv' "
  command -v graphify-mcp >/dev/null 2>&1 || t_err="${t_err}graphify-mcp=missing "
  [ -d "$TARGET_HOME/.local/share/human-browser-mcp/node_modules" ] || t_err="${t_err}node_modules=missing "
  if [ -z "$t_err" ]; then
    ok "10. runtime JS syntax, node_modules, graphify 0.9.132, graphify-mcp OK"
  else
    fail "10. tool checks failed" "$t_err"
  fi
fi

# 11. sync-all-providers & every Antigravity account wiring
sync_ok=0
if [ "$OS_NAME" = "windows" ]; then
  HOME="$TARGET_HOME" node "$TARGET_HOME/.config/prod-gate/sync-all-providers.mjs" >/dev/null 2>&1 && sync_ok=1
else
  HOME="$TARGET_HOME" "$TARGET_HOME/.config/prod-gate/sync-all-providers.sh" >/dev/null 2>&1 && sync_ok=1
fi
if [ "$sync_ok" -eq 0 ]; then
  fail "11. sync-all-providers" "exited non-zero"
else
  ag_err=""
  if [ -d "$TARGET_HOME/.t3/userdata/providers/antigravity" ]; then
    for acct in "$TARGET_HOME/.t3/userdata/providers/antigravity"/*; do
      [ -d "$acct" ] || continue
      if [ ! -e "$acct/GEMINI.md" ]; then
        ag_err="${ag_err}$(basename "$acct")/GEMINI.md "
      fi
      for f in GEMINI.md hooks.json mcp_config.json; do
        if [ ! -e "$acct/config/$f" ]; then
          ag_err="${ag_err}$(basename "$acct")/config/$f "
        fi
      done
      if [ ! -s "$acct/config/skills.json" ] || ! "$PYTHON_BIN" -c 'import json,os,sys; d=json.load(open(sys.argv[1],encoding="utf-8")); e=d.get("entries") or []; assert e and isinstance(e[0].get("path"), str) and os.path.isdir(e[0]["path"])' "$acct/config/skills.json" >/dev/null 2>&1; then
        ag_err="${ag_err}$(basename "$acct")/config/skills.json "
      fi
    done
  fi
  if [ -z "$ag_err" ]; then
    ok "11. sync-all-providers and all Antigravity account wiring"
  else
    fail "11. Antigravity account wiring" "bad/missing: $ag_err"
  fi
fi

# 12. strict-engineering-rules skill, global rules, symlinks & HTML report UI-gate check
sr_err=""
SR_DIR="$TARGET_HOME/.agents/skills/strict-engineering-rules"
SR_GEN="$SR_DIR/scripts/generate-test-report.mjs"
for req in "$SR_DIR/SKILL.md" "$SR_GEN" "$SR_DIR/references/html-report-guide.md" \
  "$TARGET_HOME/.agents/skills/ci-cd-pipelines/SKILL.md" \
  "$TARGET_HOME/.agents/skills/ci-cd-pipelines/references/stack-patterns.md"; do
  [ -f "$req" ] || sr_err="${sr_err}missing:$req "
done
if [ -f "$SR_GEN" ]; then
  node --check "$SR_GEN" >/dev/null 2>&1 || sr_err="${sr_err}bad-syntax:generate-test-report.mjs "
  sr_self="$(node "$SR_GEN" --self-test 2>&1)"
  if [ $? -ne 0 ] || ! printf '%s' "$sr_self" | grep -q 'STRICT-REPORT SELF-TEST PASSED'; then
    sr_err="${sr_err}self-test-failed "
  fi
fi
for sdir in \
  "$TARGET_HOME/.claude/skills" \
  "$TARGET_HOME/.claude_own/skills" \
  "$TARGET_HOME/.codex/skills" \
  "$TARGET_HOME/.gemini/config/skills" \
  "$TARGET_HOME/.gemini/skills" \
  "$TARGET_HOME/.cursor/skills" \
  "$TARGET_HOME/.config/opencode/skills" \
  "$TARGET_HOME/.openclaw/skills"; do
  [ -d "$sdir" ] || continue
  [ -e "$sdir/strict-engineering-rules/SKILL.md" ] || sr_err="${sr_err}missing-link:$sdir/strict-engineering-rules "
  [ -e "$sdir/ci-cd-pipelines/SKILL.md" ] || sr_err="${sr_err}missing-link:$sdir/ci-cd-pipelines "
done
for rfile in \
  "$TARGET_HOME/AGENTS.md" \
  "$TARGET_HOME/.claude/CLAUDE.md" \
  "$TARGET_HOME/.codex/AGENTS.md" \
  "$TARGET_HOME/.gemini/config/GEMINI.md" \
  "$TARGET_HOME/.cursor/rules/strict-engineering-rules.mdc"; do
  if [ ! -f "$rfile" ] || ! grep -q 'strict-engineering-rules' "$rfile"; then
    sr_err="${sr_err}missing-rule:$rfile "
  fi
  if [ ! -f "$rfile" ] || ! grep -q 'ci-cd-pipelines' "$rfile"; then
    sr_err="${sr_err}missing-ci-rule:$rfile "
  fi
done
if [ -f "$SR_GEN" ] && [ -f "$TARGET_HOME/.config/ui-gate/ui-gate.mjs" ]; then
  TMP_SR="$(mktemp -d "$TMP_BASE/verify-sr-XXXXXX")"
  printf '{"title":"Verify Check","project":"bundle","tests":[{"id":"T-01","name":"Smoke","status":"pass","method":"GET","httpStatus":200,"response":"ok"}]}\n' | node "$SR_GEN" --out "$TMP_SR/report.html" >/dev/null 2>&1
  sr_gen_rc=$?
  if [ "$sr_gen_rc" -ne 0 ] || [ ! -s "$TMP_SR/report.html" ]; then
    sr_err="${sr_err}report-gen-failed "
  else
    node "$TARGET_HOME/.config/ui-gate/ui-gate.mjs" --file "$TMP_SR/report.html" >/dev/null 2>&1 || sr_err="${sr_err}ui-gate-failed "
  fi
  printf '{"title":"Fail Guard","verdict":"PASS","tests":[{"id":"T-01","name":"Broken","status":"fail"}]}\n' | node "$SR_GEN" --out "$TMP_SR/fail.html" >/dev/null 2>&1
  if [ ! -s "$TMP_SR/fail.html" ] || ! grep -q 'verdict-chip status-fail' "$TMP_SR/fail.html"; then
    sr_err="${sr_err}verdict-fail-guard-broken "
  fi
  rm -rf "$TMP_SR"
fi
if [ -z "$sr_err" ]; then
  ok "12. strict-engineering-rules skill, global rules, symlinks & UI-gate HTML report"
else
  fail "12. strict-engineering-rules check" "$sr_err"
fi

echo ""
echo "SUMMARY: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
