#!/usr/bin/env bash
# Inline 12-check verification runner for ai-sync (Linux, macOS, Git Bash on Windows).
# Strictly Bash 3.2 compatible.

run_verify() (
  set +e
  local target_home="$1"
  local skip_tools="${2:-0}"
  local os_name="$3"
  local merge_py="$BUNDLE_ROOT/lib/merge.py"
  local tmp_base
  tmp_base="$(tmp_dir)"
  local vscode_cfg
  vscode_cfg="$(detect_vscode_settings_path "$target_home" "$os_name")"

  local PASS=0
  local FAIL=0

  v_ok() {
    PASS=$((PASS + 1))
    local g="✓"
    [ "$TUI_COLOR_MODE" = "ascii" ] && g="+"
    printf '%s[PASS]%s %s %s\n' "$UI_OK" "$UI_RST" "$g" "$1"
  }

  v_fail() {
    FAIL=$((FAIL + 1))
    local g="×"
    [ "$TUI_COLOR_MODE" = "ascii" ] && g="x"
    printf '%s[FAIL]%s %s %s\n' "$UI_HOT" "$UI_RST" "$g" "$1"
    [ -n "${2:-}" ] && printf '       %s\n' "$2"
  }

  tui_banner "ai-sync verify" "HOME=$target_home · os=$os_name · skip_tools=$skip_tools"

  # 1. prod-gate.mjs + compaction-guard.mjs --self-test
  local out rc cg_out cg_rc pg_ratio pg_mode
  out="$(node "$target_home/.config/prod-gate/prod-gate.mjs" --self-test 2>&1)"
  rc=$?
  cg_out="$(node "$target_home/.config/prod-gate/compaction-guard.mjs" --self-test 2>&1)"
  cg_rc=$?
  pg_ratio="$(printf '%s' "$out" | sed -nE 's/.*PROD-GATE SELF-TEST PASSED: ([0-9]+\/[0-9]+) assertions OK.*/\1/p' | head -n 1)"
  pg_mode="standard"
  [ "$pg_ratio" = "148/148" ] && pg_mode="no-prompt"
  if [ "$rc" -eq 0 ] && [ "$cg_rc" -eq 0 ] && [ -n "$pg_ratio" ]; then
    v_ok "1. prod-gate ($pg_ratio, mode=$pg_mode) & compaction-guard self-test OK"
  else
    v_fail "1. prod-gate / compaction-guard self-test" "pg_rc=$rc cg_rc=$cg_rc pg=$(printf '%s' "$out" | tail -n 2 | tr '\n' ' ') cg=$(printf '%s' "$cg_out" | tail -n 2 | tr '\n' ' ')"
  fi

  # 2. graphify-gate.mjs --self-test
  out="$(node "$target_home/.config/graphify-gate/graphify-gate.mjs" --self-test 2>&1)"
  rc=$?
  if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q '0 failed'; then
    v_ok "2. graphify-gate self-test (0 failed)"
  else
    v_fail "2. graphify-gate self-test" "rc=$rc output=$(printf '%s' "$out" | tail -n 3 | tr '\n' ' ')"
  fi

  # 3. ui-gate v4 + visual-check v3 + impeccable-bridge + ui-init self-tests & smoke test
  local tmp_ui rc_clean rc_slop rc_ui_self rc_vc_self rc_ib_self rc_init_self ui_bin_err=""
  tmp_ui="$(mktemp -d "$tmp_base/verify-ui-XXXXXX")"
  cat > "$tmp_ui/clean.html" <<'HTML'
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
  cat > "$tmp_ui/slop.html" <<'HTML'
<!doctype html>
<html><body><h1>Launch 🚀</h1><button onclick="window.alert('hi')">Go</button></body></html>
HTML
  node "$target_home/.config/ui-gate/ui-gate.mjs" --file "$tmp_ui/clean.html" >/dev/null 2>&1
  rc_clean=$?
  node "$target_home/.config/ui-gate/ui-gate.mjs" --file "$tmp_ui/slop.html" >/dev/null 2>&1
  rc_slop=$?
  node "$target_home/.config/ui-gate/ui-gate.mjs" --self-test >/dev/null 2>&1
  rc_ui_self=$?
  node "$target_home/.config/ui-gate/visual-check.mjs" --self-test >/dev/null 2>&1
  rc_vc_self=$?
  node "$target_home/.config/ui-gate/impeccable-bridge.mjs" --self-test >/dev/null 2>&1
  rc_ib_self=$?
  node "$target_home/.config/ui-gate/ui-init.mjs" --self-test >/dev/null 2>&1
  rc_init_self=$?
  [ -x "$target_home/.local/bin/ui-audit" ] || ui_bin_err="${ui_bin_err}missing:ui-audit "
  [ -x "$target_home/.local/bin/ui-init" ] || ui_bin_err="${ui_bin_err}missing:ui-init "
  [ -f "$target_home/.config/ui-gate/policy.json" ] || ui_bin_err="${ui_bin_err}missing:policy.json "
  node --check "$target_home/.config/opencode/plugins/ui-gate.js" >/dev/null 2>&1 || ui_bin_err="${ui_bin_err}bad:opencode-ui-gate "
  if grep -q -- '--dfns-' "$target_home/.agents/skills/product-design-ui-ux/SKILL.md" 2>/dev/null; then
    ui_bin_err="${ui_bin_err}stale-devops-skill "
  fi
  rm -rf "$tmp_ui"
  if [ "$rc_clean" -eq 0 ] && [ "$rc_slop" -ne 0 ] && [ "$rc_ui_self" -eq 0 ] && [ "$rc_vc_self" -eq 0 ] && [ "$rc_ib_self" -eq 0 ] && [ "$rc_init_self" -eq 0 ] && [ -z "$ui_bin_err" ]; then
    v_ok "3. ui-gate v4, visual-check v3, impeccable-bridge, ui-init, ui-audit & unified skill OK"
  else
    v_fail "3. ui-gate v4 suite" "clean=$rc_clean slop=$rc_slop ui_self=$rc_ui_self vc_self=$rc_vc_self ib_self=$rc_ib_self init_self=$rc_init_self bin='$ui_bin_err'"
  fi

  # 4. prod-gate stdin-claude-pre protocol
  local res_rm res_push
  res_rm="$(printf '{"tool_name":"Bash","tool_input":{"command":"rm -rf /"}}' | node "$target_home/.config/prod-gate/prod-gate.mjs" --stdin-claude-pre 2>&1)"
  res_push="$(printf '{"tool_name":"Bash","tool_input":{"command":"git push origin main"}}' | node "$target_home/.config/prod-gate/prod-gate.mjs" --stdin-claude-pre 2>&1)"
  if printf '%s' "$res_rm" | grep -q '"permissionDecision":"deny"' && printf '%s' "$res_push" | grep -q '"permissionDecision":"ask"'; then
    v_ok "4. prod-gate stdin-claude-pre protocol (rm->deny, push->ask)"
  elif [ "$pg_mode" = "no-prompt" ] && printf '%s' "$res_rm" | grep -q '"permissionDecision":"deny"' && ! printf '%s' "$res_push" | grep -q '"permissionDecision":"deny"'; then
    v_ok "4. prod-gate stdin-claude-pre protocol (rm->deny, push->allow [no-prompt])"
  else
    v_fail "4. prod-gate stdin-claude-pre protocol" "mode=$pg_mode rm=$res_rm | push=$res_push"
  fi

  # 5. git core.hooksPath & 6 executable git hooks
  local expected_hooks actual_hooks missing_hooks hk
  expected_hooks="$target_home/.config/ui-gate/git-hooks"
  actual_hooks="$(HOME="$target_home" git config --global core.hooksPath 2>/dev/null || true)"
  missing_hooks=""
  for hk in pre-commit pre-push post-commit post-checkout post-merge post-rewrite; do
    [ -x "$expected_hooks/$hk" ] || missing_hooks="$missing_hooks $hk"
  done
  if [ "$actual_hooks" = "$expected_hooks" ] && [ -z "$missing_hooks" ]; then
    v_ok "5. git core.hooksPath and all 6 executable hooks"
  else
    v_fail "5. git core.hooksPath / hooks" "actual='$actual_hooks' expected='$expected_hooks' non_exec='$missing_hooks'"
  fi

  # 6. global gitignore entries
  local git_ignore="$target_home/.config/git/ignore"
  if [ -f "$git_ignore" ] && grep -qxF 'graphify-out/' "$git_ignore" && grep -qxF '**/.claude/settings.local.json' "$git_ignore"; then
    v_ok "6. global gitignore contains graphify-out/ and **/.claude/settings.local.json"
  else
    v_fail "6. global gitignore" "missing file or required patterns in $git_ignore"
  fi

  # 7. Parse all installed JSON configs + ~/.codex/config.toml
  local parse_out
  parse_out="$(run_python "$merge_py" verify-configs --target-home "$target_home" --os "$os_name" --vscode-settings "$vscode_cfg" 2>&1)"
  if [ $? -eq 0 ]; then
    v_ok "7. JSON + TOML configs parse cleanly ($parse_out)"
  else
    v_fail "7. JSON + TOML config parse" "$parse_out"
  fi

  # 8. Zero unexpanded placeholders or foreign home leaks
  local host_node leak_out
  host_node="$(command -v node 2>/dev/null || true)"
  leak_out="$(run_python "$merge_py" verify-leaks --target-home "$target_home" --host-node "$host_node" --os "$os_name" 2>&1)"
  if [ $? -eq 0 ]; then
    v_ok "8. zero unexpanded placeholders or foreign home leaks ($leak_out)"
  else
    v_fail "8. leftover placeholders or foreign home leaks" "$leak_out"
  fi

  # 9. Zero broken symlinks (portable Python scan, replaces GNU find -xtype l)
  local sym_out
  sym_out="$(run_python "$merge_py" verify-symlinks --target-home "$target_home" 2>&1)"
  if [ $? -eq 0 ]; then
    v_ok "9. zero broken symlinks across provider trees ($sym_out)"
  else
    v_fail "9. broken symlinks found" "$sym_out"
  fi

  # 10. human-browser-mcp + cross-platform Node helper syntax (+ tools)
  local syn_err=""
  node --check "$target_home/.local/share/human-browser-mcp/src/server.mjs" >/dev/null 2>&1 || syn_err="${syn_err}server.mjs "
  node --check "$target_home/.local/share/human-browser-mcp/src/browser-manager.mjs" >/dev/null 2>&1 || syn_err="${syn_err}browser-manager.mjs "
  node --check "$target_home/.config/prod-gate/sync-all-providers.mjs" >/dev/null 2>&1 || syn_err="${syn_err}sync-all-providers.mjs "
  node --check "$target_home/.config/graphify-gate/graphify-mcp-launcher.mjs" >/dev/null 2>&1 || syn_err="${syn_err}graphify-mcp-launcher.mjs "
  if [ -n "$syn_err" ]; then
    v_fail "10. runtime JS syntax/tools" "node --check failed: $syn_err"
  elif [ "$skip_tools" -eq 1 ]; then
    v_ok "10. human-browser-mcp & Node helpers syntax OK (tools skipped)"
  else
    local t_err="" gv
    gv="$(graphify --version 2>/dev/null || true)"
    printf '%s' "$gv" | grep -q '0.9.132' || t_err="${t_err}graphify='$gv' "
    command -v graphify-mcp >/dev/null 2>&1 || t_err="${t_err}graphify-mcp=missing "
    [ -d "$target_home/.local/share/human-browser-mcp/node_modules" ] || t_err="${t_err}node_modules=missing "
    if [ -z "$t_err" ]; then
      v_ok "10. runtime JS syntax, node_modules, graphify 0.9.132, graphify-mcp OK"
    else
      v_fail "10. tool checks failed" "$t_err"
    fi
  fi

  # 11. sync-all-providers & Antigravity account wiring
  local sync_ok=0
  if [ "$os_name" = "windows" ]; then
    HOME="$target_home" node "$target_home/.config/prod-gate/sync-all-providers.mjs" >/dev/null 2>&1 && sync_ok=1
  else
    HOME="$target_home" "$target_home/.config/prod-gate/sync-all-providers.sh" >/dev/null 2>&1 && sync_ok=1
  fi
  if [ "$sync_ok" -eq 0 ]; then
    v_fail "11. sync-all-providers" "exited non-zero"
  else
    local ag_err="" acct f
    if [ -d "$target_home/.t3/userdata/providers/antigravity" ]; then
      for acct in "$target_home/.t3/userdata/providers/antigravity"/*; do
        [ -d "$acct" ] || continue
        if [ ! -e "$acct/GEMINI.md" ]; then
          ag_err="${ag_err}$(basename "$acct")/GEMINI.md "
        fi
        for f in GEMINI.md hooks.json mcp_config.json; do
          if [ ! -e "$acct/config/$f" ]; then
            ag_err="${ag_err}$(basename "$acct")/config/$f "
          fi
        done
        if [ ! -s "$acct/config/skills.json" ] || ! run_python -c 'import json,os,sys; d=json.load(open(sys.argv[1],encoding="utf-8")); e=d.get("entries") or []; assert e and isinstance(e[0].get("path"),str) and os.path.isdir(e[0]["path"])' "$acct/config/skills.json" >/dev/null 2>&1; then
          ag_err="${ag_err}$(basename "$acct")/config/skills.json "
        fi
      done
    fi
    if [ -z "$ag_err" ]; then
      v_ok "11. sync-all-providers and all Antigravity account wiring"
    else
      v_fail "11. Antigravity account wiring" "bad/missing: $ag_err"
    fi
  fi

  # 12. strict-engineering-rules skill, global rules, links & UI-gate HTML report
  local sr_err="" sr_dir sr_gen req sr_self sdir rfile tmp_sr sr_gen_rc
  sr_dir="$target_home/.agents/skills/strict-engineering-rules"
  sr_gen="$sr_dir/scripts/generate-test-report.mjs"
  for req in "$sr_dir/SKILL.md" "$sr_gen" "$sr_dir/references/html-report-guide.md"; do
    [ -f "$req" ] || sr_err="${sr_err}missing:$req "
  done
  if [ -f "$sr_gen" ]; then
    node --check "$sr_gen" >/dev/null 2>&1 || sr_err="${sr_err}bad-syntax:generate-test-report.mjs "
    sr_self="$(node "$sr_gen" --self-test 2>&1)"
    if [ $? -ne 0 ] || ! printf '%s' "$sr_self" | grep -q 'STRICT-REPORT SELF-TEST PASSED'; then
      sr_err="${sr_err}self-test-failed "
    fi
  fi
  for sdir in \
    "$target_home/.claude/skills" \
    "$target_home/.claude_own/skills" \
    "$target_home/.codex/skills" \
    "$target_home/.gemini/config/skills" \
    "$target_home/.gemini/skills" \
    "$target_home/.cursor/skills" \
    "$target_home/.config/opencode/skills" \
    "$target_home/.openclaw/skills"; do
    [ -d "$sdir" ] || continue
    [ -e "$sdir/strict-engineering-rules/SKILL.md" ] || sr_err="${sr_err}missing-link:$sdir/strict-engineering-rules "
  done
  for rfile in \
    "$target_home/AGENTS.md" \
    "$target_home/.claude/CLAUDE.md" \
    "$target_home/.codex/AGENTS.md" \
    "$target_home/.gemini/config/GEMINI.md" \
    "$target_home/.cursor/rules/strict-engineering-rules.mdc"; do
    if [ ! -f "$rfile" ] || ! grep -q 'strict-engineering-rules' "$rfile"; then
      sr_err="${sr_err}missing-rule:$rfile "
    fi
  done
  if [ -f "$sr_gen" ] && [ -f "$target_home/.config/ui-gate/ui-gate.mjs" ]; then
    tmp_sr="$(mktemp -d "$tmp_base/verify-sr-XXXXXX")"
    printf '{"title":"Verify Check","project":"bundle","tests":[{"id":"T-01","name":"Smoke","status":"pass","method":"GET","httpStatus":200,"response":"ok"}]}\n' | node "$sr_gen" --out "$tmp_sr/report.html" >/dev/null 2>&1
    sr_gen_rc=$?
    if [ "$sr_gen_rc" -ne 0 ] || [ ! -s "$tmp_sr/report.html" ]; then
      sr_err="${sr_err}report-gen-failed "
    else
      node "$target_home/.config/ui-gate/ui-gate.mjs" --file "$tmp_sr/report.html" >/dev/null 2>&1 || sr_err="${sr_err}ui-gate-failed "
    fi
    printf '{"title":"Fail Guard","verdict":"PASS","tests":[{"id":"T-01","name":"Broken","status":"fail"}]}\n' | node "$sr_gen" --out "$tmp_sr/fail.html" >/dev/null 2>&1
    if [ ! -s "$tmp_sr/fail.html" ] || ! grep -q 'verdict-chip status-fail' "$tmp_sr/fail.html"; then
      sr_err="${sr_err}verdict-fail-guard-broken "
    fi
    rm -rf "$tmp_sr"
  fi
  if [ -z "$sr_err" ]; then
    v_ok "12. strict-engineering-rules skill, global rules, links & UI-gate HTML report"
  else
    v_fail "12. strict-engineering-rules check" "$sr_err"
  fi

  # 13. Bundle repo hygiene, secret-leak & third-party license guard
  if [ -f "$BUNDLE_ROOT/scripts/check-clean-repo.mjs" ]; then
    local cr_self cr_run
    cr_self="$(node "$BUNDLE_ROOT/scripts/check-clean-repo.mjs" --self-test 2>&1)"
    if [ $? -eq 0 ] && printf '%s' "$cr_self" | grep -q 'CLEAN-REPO SELF-TEST PASSED'; then
      cr_run="$(node "$BUNDLE_ROOT/scripts/check-clean-repo.mjs" 2>&1)"
      if [ $? -eq 0 ]; then
        v_ok "13. bundle clean-repo guard ($cr_run)"
      else
        v_fail "13. bundle clean-repo guard" "$(printf '%s' "$cr_run" | head -n 5 | tr '\n' ' ')"
      fi
    else
      v_fail "13. bundle clean-repo self-test" "$(printf '%s' "$cr_self" | tail -n 3 | tr '\n' ' ')"
    fi
  fi

  printf '\nSUMMARY: %d passed, %d failed\n' "$PASS" "$FAIL"
  [ "$FAIL" -eq 0 ]
)
