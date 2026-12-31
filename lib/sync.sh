#!/usr/bin/env bash
# Idempotent cross-platform install/sync pipeline for ai-sync (Linux, macOS, Git Bash on Windows).
# Uses lib/merge.py for lossless atomic JSON/TOML merges and rollback snapshots.
# Strictly Bash 3.2 compatible.

sync_install_file() {
  local src="$1"
  local dst="$2"
  local mode="${3:-}"
  if [ ! -f "$src" ]; then
    tui_err "missing required bundle file: $src"
    return 1
  fi
  if [ "$DRY_RUN" -eq 1 ]; then
    printf '    [dry-run] copy %s -> %s\n' "$src" "$dst"
    return 0
  fi
  if [ -n "$SNAPSHOT_DIR" ]; then
    run_python "$MERGE_PY" snapshot-backup --snapshot "$SNAPSHOT_DIR" --target-home "$TARGET_HOME" --path "$dst"
  fi
  mkdir -p "$(dirname "$dst")"
  cp -p "$src" "$dst"
  chmod_ref_or_mode "$src" "$dst" "$mode"
}

sync_expand_file() {
  local src="$1"
  local dst="$2"
  local mode="${3:-}"
  if [ ! -f "$src" ]; then
    tui_err "missing required bundle file: $src"
    return 1
  fi
  if [ "$DRY_RUN" -eq 1 ]; then
    printf '    [dry-run] expand %s -> %s\n' "$src" "$dst"
    return 0
  fi
  local snap_args=""
  if [ -n "$SNAPSHOT_DIR" ]; then
    run_python "$MERGE_PY" expand \
      --src "$src" --dst "$dst" \
      --os "$OS_NAME" --home "$TARGET_HOME" --target-home "$TARGET_HOME" \
      --user "$TARGET_USER" --node-bin "$NODE_BIN_VAL" --chrome-bin "$CHROME_BIN_VAL" \
      --display "${DISPLAY:-:1}" --snapshot "$SNAPSHOT_DIR"
  else
    run_python "$MERGE_PY" expand \
      --src "$src" --dst "$dst" \
      --os "$OS_NAME" --home "$TARGET_HOME" --target-home "$TARGET_HOME" \
      --user "$TARGET_USER" --node-bin "$NODE_BIN_VAL" --chrome-bin "$CHROME_BIN_VAL" \
      --display "${DISPLAY:-:1}"
  fi
  chmod_ref_or_mode "$src" "$dst" "$mode"
}

sync_merge_json() {
  local profile="$1"
  local src="$2"
  local dst="$3"
  local extra_flag="${4:-}"
  if [ "$DRY_RUN" -eq 1 ]; then
    printf '    [dry-run] merge-json (%s) -> %s\n' "$profile" "$dst"
    return 0
  fi
  if [ -n "$extra_flag" ] && [ -n "$src" ] && [ -n "$SNAPSHOT_DIR" ]; then
    run_python "$MERGE_PY" merge-json \
      --profile "$profile" --src "$src" --dst "$dst" \
      --os "$OS_NAME" --home "$TARGET_HOME" --target-home "$TARGET_HOME" \
      --user "$TARGET_USER" --node-bin "$NODE_BIN_VAL" --chrome-bin "$CHROME_BIN_VAL" \
      --display "${DISPLAY:-:1}" --snapshot "$SNAPSHOT_DIR" "$extra_flag"
  elif [ -n "$src" ] && [ -n "$SNAPSHOT_DIR" ]; then
    run_python "$MERGE_PY" merge-json \
      --profile "$profile" --src "$src" --dst "$dst" \
      --os "$OS_NAME" --home "$TARGET_HOME" --target-home "$TARGET_HOME" \
      --user "$TARGET_USER" --node-bin "$NODE_BIN_VAL" --chrome-bin "$CHROME_BIN_VAL" \
      --display "${DISPLAY:-:1}" --snapshot "$SNAPSHOT_DIR"
  elif [ -n "$SNAPSHOT_DIR" ]; then
    run_python "$MERGE_PY" merge-json \
      --profile "$profile" --dst "$dst" \
      --os "$OS_NAME" --home "$TARGET_HOME" --target-home "$TARGET_HOME" \
      --user "$TARGET_USER" --node-bin "$NODE_BIN_VAL" --chrome-bin "$CHROME_BIN_VAL" \
      --display "${DISPLAY:-:1}" --snapshot "$SNAPSHOT_DIR"
  elif [ -n "$src" ]; then
    run_python "$MERGE_PY" merge-json \
      --profile "$profile" --src "$src" --dst "$dst" \
      --os "$OS_NAME" --home "$TARGET_HOME" --target-home "$TARGET_HOME" \
      --user "$TARGET_USER" --node-bin "$NODE_BIN_VAL" --chrome-bin "$CHROME_BIN_VAL" \
      --display "${DISPLAY:-:1}"
  else
    run_python "$MERGE_PY" merge-json \
      --profile "$profile" --dst "$dst" \
      --os "$OS_NAME" --home "$TARGET_HOME" --target-home "$TARGET_HOME" \
      --user "$TARGET_USER" --node-bin "$NODE_BIN_VAL" --chrome-bin "$CHROME_BIN_VAL" \
      --display "${DISPLAY:-:1}"
  fi
}

sync_link() {
  local src="$1"
  local dst="$2"
  [ -e "$src" ] || return 0
  if [ "$DRY_RUN" -eq 1 ]; then
    printf '    [dry-run] link %s -> %s\n' "$dst" "$src"
    return 0
  fi
  run_python "$MERGE_PY" link-or-copy --src "$src" --dst "$dst"
}

sync_copy_dir() {
  local src="$1"
  local dst="$2"
  if [ ! -d "$src" ]; then
    tui_warn "missing bundle dir: $src"
    return 0
  fi
  if [ "$DRY_RUN" -eq 1 ]; then
    printf '    [dry-run] sync dir %s -> %s\n' "$src" "$dst"
    return 0
  fi
  copy_dir_portable "$src" "$dst"
}

run_sync() {
  TARGET_USER="$(target_user_from_home "$TARGET_HOME")"
  MERGE_PY="$BUNDLE_ROOT/lib/merge.py"

  if [ -z "${PYTHON_BIN:-}" ]; then
    tui_err "Python 3 is required for ai-sync."
    return 1
  fi

  NODE_BIN_VAL="${HOST_NODE_BIN:-node}"
  CHROME_BIN_VAL="${HOST_CHROME_BIN:-$(detect_chrome "$OS_NAME")}"
  SNAPSHOT_DIR=""

  if [ -z "${HOST_NODE_BIN:-}" ]; then
    tui_warn "node not found in PATH; defaulting NODE_BIN=node (install Node >= v20 before running gates)."
  else
    local node_major
    node_major="$("$HOST_NODE_BIN" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
    if [ "$node_major" -lt 20 ]; then
      tui_warn "node version is < v20; Node >= v20 recommended."
    fi
  fi

  tui_banner "ai-sync" "installing · os=$OS_NAME · targets=$(cli_selected_csv)"
  printf '  Bundle:      %s\n' "$BUNDLE_ROOT"
  printf '  Target HOME: %s\n' "$TARGET_HOME"
  printf '  Dry run:     %s · Skip tools: %s · Skip scheduler: %s · Keep proxy: %s\n\n' \
    "$DRY_RUN" "$SKIP_TOOLS" "$SKIP_SCHEDULER" "$KEEP_PROXY"

  if [ "$DRY_RUN" -eq 0 ]; then
    if [ -n "$BACKUP_DIR" ]; then
      SNAPSHOT_DIR="$(run_python "$MERGE_PY" snapshot-init --target-home "$TARGET_HOME" --backup-dir "$BACKUP_DIR" --os "$OS_NAME")"
    else
      SNAPSHOT_DIR="$(run_python "$MERGE_PY" snapshot-init --target-home "$TARGET_HOME" --os "$OS_NAME")"
    fi
  fi

  # --- Stage 1: Runtime tool: human-browser-mcp ---
  tui_step "[1/8] Installing human-browser-mcp runtime source"
  local HB_SRC="$BUNDLE_ROOT/07-runtime-tools-and-mcp/human-browser-mcp"
  local HB_DST="$TARGET_HOME/.local/share/human-browser-mcp"
  sync_copy_dir "$HB_SRC" "$HB_DST"
  if [ "$DRY_RUN" -eq 0 ] && [ -f "$HB_DST/bin/launch-laptop-chrome.sh" ]; then
    chmod +x "$HB_DST/bin/launch-laptop-chrome.sh"
  fi
  if [ "$SKIP_TOOLS" -eq 0 ] && [ "$DRY_RUN" -eq 0 ]; then
    if [ -n "$HOST_UV_BIN" ]; then
      local cur_g=""
      command -v graphify >/dev/null 2>&1 && cur_g="$(graphify --version 2>/dev/null || true)"
      case "$cur_g" in
        *0.9.132*) tui_ok "graphify 0.9.132 already installed" ;;
        *)
          printf '    Installing graphifyy==0.9.132 via uv tool...\n'
          "$HOST_UV_BIN" tool install --force "graphifyy==0.9.132"
          ;;
      esac
    else
      tui_warn "uv missing; skipping graphifyy==0.9.132 install."
    fi
    if command -v npm >/dev/null 2>&1 && [ -f "$HB_DST/package-lock.json" ]; then
      printf '    Running npm ci in human-browser-mcp...\n'
      (cd "$HB_DST" && npm ci --no-audit --no-fund)
    else
      tui_warn "npm missing or package-lock.json absent; skipping npm ci."
    fi
  else
    printf '    skipping tool installs (graphifyy==0.9.132, npm ci)\n'
  fi

  # --- Stage 2: Gates, Node/POSIX helpers, 6 global git hooks, gitignore ---
  tui_step "[2/8] Installing prod-gate, ui-gate, graphify-gate, and global git hooks"
  local GATES="$BUNDLE_ROOT/02-hard-and-soft-locks-and-hooks/gates"

  # Keep prod-gate.mjs verbatim so runSelfTest() fixtures remain exact (147/147).
  sync_install_file "$GATES/prod-gate/PROD_SAFETY_STANDARD.md" "$TARGET_HOME/.config/prod-gate/PROD_SAFETY_STANDARD.md"
  sync_install_file "$GATES/prod-gate/prod-gate.mjs" "$TARGET_HOME/.config/prod-gate/prod-gate.mjs" 755
  sync_install_file "$GATES/prod-gate/compaction-guard.mjs" "$TARGET_HOME/.config/prod-gate/compaction-guard.mjs" 755
  sync_install_file "$GATES/prod-gate/sync-all-providers.sh" "$TARGET_HOME/.config/prod-gate/sync-all-providers.sh" 755
  sync_install_file "$GATES/prod-gate/sync-all-providers.mjs" "$TARGET_HOME/.config/prod-gate/sync-all-providers.mjs" 755

  sync_install_file "$GATES/ui-gate/DESIGN_STANDARD.md" "$TARGET_HOME/.config/ui-gate/DESIGN_STANDARD.md"
  sync_install_file "$GATES/ui-gate/ui-gate.mjs" "$TARGET_HOME/.config/ui-gate/ui-gate.mjs" 755
  sync_install_file "$GATES/ui-gate/visual-check.mjs" "$TARGET_HOME/.config/ui-gate/visual-check.mjs" 755
  sync_install_file "$GATES/ui-gate/impeccable-bridge.mjs" "$TARGET_HOME/.config/ui-gate/impeccable-bridge.mjs" 755
  sync_install_file "$GATES/ui-gate/ui-audit.mjs" "$TARGET_HOME/.config/ui-gate/ui-audit.mjs" 755
  sync_install_file "$GATES/ui-gate/ui-init.mjs" "$TARGET_HOME/.config/ui-gate/ui-init.mjs" 755
  if [ ! -f "$TARGET_HOME/.config/ui-gate/policy.json" ]; then
    sync_install_file "$GATES/ui-gate/policy.json" "$TARGET_HOME/.config/ui-gate/policy.json" 644
  fi
  sync_link "$TARGET_HOME/.config/ui-gate/ui-audit.mjs" "$TARGET_HOME/.local/bin/ui-audit"
  sync_link "$TARGET_HOME/.config/ui-gate/ui-init.mjs" "$TARGET_HOME/.local/bin/ui-init"
  local hk
  for hk in pre-commit pre-push post-commit post-checkout post-merge post-rewrite; do
    sync_expand_file "$GATES/ui-gate/git-hooks/$hk" "$TARGET_HOME/.config/ui-gate/git-hooks/$hk" 755
  done

  sync_install_file "$GATES/graphify-gate/GRAPHIFY_STANDARD.md" "$TARGET_HOME/.config/graphify-gate/GRAPHIFY_STANDARD.md"
  sync_install_file "$GATES/graphify-gate/graphify-gate.mjs" "$TARGET_HOME/.config/graphify-gate/graphify-gate.mjs" 755
  sync_install_file "$GATES/graphify-gate/git-post-hook.sh" "$TARGET_HOME/.config/graphify-gate/git-post-hook.sh" 755
  sync_install_file "$GATES/graphify-gate/graphify-mcp-launcher.sh" "$TARGET_HOME/.config/graphify-gate/graphify-mcp-launcher.sh" 755
  sync_install_file "$GATES/graphify-gate/graphify-mcp-launcher.mjs" "$TARGET_HOME/.config/graphify-gate/graphify-mcp-launcher.mjs" 755
  sync_install_file "$GATES/claude-own-graphify-refresh.sh" "$TARGET_HOME/.config/graphify-gate/claude-own-graphify-refresh.sh" 755

  sync_install_file "$GATES/graphify-sync-all" "$TARGET_HOME/.local/bin/graphify-sync-all" 755
  sync_install_file "$GATES/opencode-graphify-plugin.js" "$TARGET_HOME/.config/opencode/plugins/graphify.js"
  sync_install_file "$GATES/opencode-ui-gate-plugin.js" "$TARGET_HOME/.config/opencode/plugins/ui-gate.js"

  if [ -n "$HOST_GIT_BIN" ]; then
    if [ "$DRY_RUN" -eq 1 ]; then
      printf '    [dry-run] git config --global core.hooksPath %s/.config/ui-gate/git-hooks\n' "$TARGET_HOME"
    else
      HOME="$TARGET_HOME" "$HOST_GIT_BIN" config --global core.hooksPath "$TARGET_HOME/.config/ui-gate/git-hooks"
    fi
  fi

  local GIT_IGNORE="$TARGET_HOME/.config/git/ignore"
  if [ "$DRY_RUN" -eq 1 ]; then
    printf '    [dry-run] ensure global gitignore patterns in %s\n' "$GIT_IGNORE"
  else
    mkdir -p "$(dirname "$GIT_IGNORE")"
    touch "$GIT_IGNORE"
    local pat
    for pat in '**/.claude/settings.local.json' 'graphify-out/'; do
      if ! grep -qxF "$pat" "$GIT_IGNORE"; then
        printf '%s\n' "$pat" >> "$GIT_IGNORE"
      fi
    done
  fi

  # --- Stage 3: Global Markdown instructions ---
  tui_step "[3/8] Installing global Markdown instructions"
  local MD="$BUNDLE_ROOT/01-global-md-instructions"
  sync_install_file "$MD/home/AGENTS.md" "$TARGET_HOME/AGENTS.md"
  sync_install_file "$MD/claude/CLAUDE.md" "$TARGET_HOME/.claude/CLAUDE.md"
  sync_install_file "$MD/codex/AGENTS.md" "$TARGET_HOME/.codex/AGENTS.md"
  sync_install_file "$MD/antigravity-gemini/GEMINI.md" "$TARGET_HOME/.gemini/config/GEMINI.md"
  sync_install_file "$MD/cursor/strict-engineering-rules.mdc" "$TARGET_HOME/.cursor/rules/strict-engineering-rules.mdc"
  sync_link "$TARGET_HOME/.gemini/config/GEMINI.md" "$TARGET_HOME/.gemini/GEMINI.md"
  if [ -d "$TARGET_HOME/.claude_own" ]; then
    sync_link "$TARGET_HOME/.claude/CLAUDE.md" "$TARGET_HOME/.claude_own/CLAUDE.md"
  fi

  # --- Stage 4: Original canonical skills, symlinks, and opt-in OpenClaw ---
  tui_step "[4/8] Installing canonical skills, provider symlinks, and opt-in OpenClaw"
  local SK="$BUNDLE_ROOT/03-skills"
  sync_copy_dir "$SK/canonical-agents-skills" "$TARGET_HOME/.agents/skills"
  if [ -f "$SK/agents-skill-lock.json" ]; then
    sync_install_file "$SK/agents-skill-lock.json" "$TARGET_HOME/.agents/.skill-lock.json"
  fi
  # Note: Third-party vendor skills/plugin caches are intentionally NOT redistributed
  # in ai-sync (see 03-skills/UPSTREAM_SKILLS.md). --no-extra-skills is kept as a no-op flag.

  local PROVIDER_SKILL_DIRS=(
    "$TARGET_HOME/.claude/skills"
    "$TARGET_HOME/.codex/skills"
    "$TARGET_HOME/.gemini/config/skills"
    "$TARGET_HOME/.gemini/skills"
    "$TARGET_HOME/.cursor/skills"
    "$TARGET_HOME/.config/opencode/skills"
  )
  [ -d "$TARGET_HOME/.claude_own" ] && PROVIDER_SKILL_DIRS+=("$TARGET_HOME/.claude_own/skills")

  local pdir
  if [ "$DRY_RUN" -eq 0 ]; then
    for pdir in "${PROVIDER_SKILL_DIRS[@]}"; do
      mkdir -p "$pdir"
      # Migrate legacy drifted non-symlink product-design-ui-ux copies to unified canonical symlink
      if [ -d "$pdir/product-design-ui-ux" ] && [ ! -L "$pdir/product-design-ui-ux" ]; then
        rm -rf "$pdir/product-design-ui-ux"
      fi
    done
  fi

  local skill_src sname
  if [ -d "$SK/canonical-agents-skills" ]; then
    for skill_src in "$SK/canonical-agents-skills"/*; do
      [ -d "$skill_src" ] || continue
      sname="$(basename "$skill_src")"
      for pdir in "${PROVIDER_SKILL_DIRS[@]}"; do
        sync_link "$TARGET_HOME/.agents/skills/$sname" "$pdir/$sname"
      done
    done
  fi

  if [ "$DRY_RUN" -eq 0 ]; then
    if [ -f "$TARGET_HOME/.agents/skills/strict-engineering-rules/scripts/generate-test-report.mjs" ]; then
      chmod 755 "$TARGET_HOME/.agents/skills/strict-engineering-rules/scripts/generate-test-report.mjs"
    fi
  fi

  # Opt-in OpenClaw target
  local SA="$BUNDLE_ROOT/04-subagents-and-personas"
  if cli_is_selected "openclaw" || [ -d "$TARGET_HOME/.openclaw/skills" ]; then
    if cli_is_selected "openclaw"; then
      [ -d "$SA/openclaw-workspaces" ] && sync_copy_dir "$SA/openclaw-workspaces" "$TARGET_HOME/.openclaw/workspaces"
      [ -d "$GATES/openclaw-token-guard" ] && sync_copy_dir "$GATES/openclaw-token-guard" "$TARGET_HOME/.openclaw/extensions/openclaw-token-guard"
    fi
    if [ "$DRY_RUN" -eq 0 ]; then
      mkdir -p "$TARGET_HOME/.openclaw/skills"
    fi
    sync_link "$TARGET_HOME/.agents/skills/strict-engineering-rules" "$TARGET_HOME/.openclaw/skills/strict-engineering-rules"
    sync_link "$TARGET_HOME/.agents/skills/ci-cd-pipelines" "$TARGET_HOME/.openclaw/skills/ci-cd-pipelines"
  fi

  # --- Stage 5: Lossless atomic config merges ---
  tui_step "[5/8] Losslessly merging CLI, T3 Code, and optional VS Code configs"
  local PHC="$BUNDLE_ROOT/02-hard-and-soft-locks-and-hooks/provider-hook-configs"
  local CFG="$BUNDLE_ROOT/05-cli-and-t3-configs"
  local proxy_flag=""
  [ "$KEEP_PROXY" -eq 1 ] && proxy_flag="--keep-proxy"

  if cli_is_selected "claude"; then
    sync_merge_json "claude-settings" "$PHC/claude-settings.json" "$TARGET_HOME/.claude/settings.json" "$proxy_flag" || return 1
    if [ -d "$TARGET_HOME/.claude_own" ] && [ -f "$PHC/claude_own-settings.json" ]; then
      sync_merge_json "claude-settings" "$PHC/claude_own-settings.json" "$TARGET_HOME/.claude_own/settings.json" "$proxy_flag" || return 1
    fi
    sync_merge_json "claude-json" "" "$TARGET_HOME/.claude.json" || return 1
  fi

  if cli_is_selected "codex"; then
    sync_merge_json "hooks-file" "$PHC/codex-hooks.json" "$TARGET_HOME/.codex/hooks.json" || return 1
    if [ "$DRY_RUN" -eq 1 ]; then
      printf '    [dry-run] merge-toml -> %s/.codex/config.toml\n' "$TARGET_HOME"
    else
      run_python "$MERGE_PY" merge-toml \
        --dst "$TARGET_HOME/.codex/config.toml" \
        --os "$OS_NAME" --home "$TARGET_HOME" --target-home "$TARGET_HOME" \
        --user "$TARGET_USER" --node-bin "$NODE_BIN_VAL" --chrome-bin "$CHROME_BIN_VAL" \
        --display "${DISPLAY:-:1}" --snapshot "$SNAPSHOT_DIR" || return 1
    fi
  fi

  if cli_is_selected "antigravity"; then
    sync_merge_json "hooks-file" "$PHC/gemini-antigravity-hooks.json" "$TARGET_HOME/.gemini/config/hooks.json" || return 1
    sync_merge_json "gemini-mcp" "$CFG/gemini-antigravity/mcp_config.json" "$TARGET_HOME/.gemini/config/mcp_config.json" || return 1
    sync_merge_json "gemini-settings" "$CFG/gemini-antigravity/settings.json" "$TARGET_HOME/.gemini/settings.json" || return 1
  fi

  if cli_is_selected "cursor"; then
    sync_merge_json "hooks-file" "$PHC/cursor-hooks.json" "$TARGET_HOME/.cursor/hooks.json" || return 1
    sync_merge_json "cursor-mcp" "$CFG/cursor/mcp.json" "$TARGET_HOME/.cursor/mcp.json" || return 1
    sync_install_file "$CFG/cursor/cli-config.json" "$TARGET_HOME/.cursor/cli-config.json"
  fi

  if cli_is_selected "opencode"; then
    sync_merge_json "opencode" "$CFG/opencode/opencode.json" "$TARGET_HOME/.config/opencode/opencode.json" || return 1
  fi

  if cli_is_selected "t3"; then
    sync_install_file "$CFG/t3-code/keybindings.json" "$TARGET_HOME/.t3/userdata/keybindings.json"
    sync_merge_json "t3-settings" "" "$TARGET_HOME/.t3/userdata/settings.json" || return 1
    if [ -f "$CFG/t3-code/desktop-settings.json" ] && [ ! -f "$TARGET_HOME/.t3/userdata/desktop-settings.json" ]; then
      sync_install_file "$CFG/t3-code/desktop-settings.json" "$TARGET_HOME/.t3/userdata/desktop-settings.json"
    fi
  fi

  if cli_is_selected "vscode" && [ -f "$CFG/vscode/settings.json" ]; then
    sync_merge_json "vscode-settings" "$CFG/vscode/settings.json" "$HOST_VSCODE_SETTINGS" || return 1
  fi

  # --- Stage 6: Sync all providers & accounts ---
  tui_step "[6/8] Running sync-all-providers"
  if [ "$DRY_RUN" -eq 1 ]; then
    printf '    [dry-run] HOME=%s %s/.config/prod-gate/sync-all-providers.sh\n' "$TARGET_HOME" "$TARGET_HOME"
  elif [ "$OS_NAME" = "windows" ] && command -v node >/dev/null 2>&1; then
    HOME="$TARGET_HOME" node "$TARGET_HOME/.config/prod-gate/sync-all-providers.mjs"
  else
    HOME="$TARGET_HOME" "$TARGET_HOME/.config/prod-gate/sync-all-providers.sh"
  fi

  # --- Stage 7: Scheduler wiring (Linux systemd / macOS launchd) ---
  tui_step "[7/8] Configuring background sync & refresh scheduler ($OS_NAME)"
  if [ "$OS_NAME" = "macos" ]; then
    if [ "$DRY_RUN" -eq 1 ]; then
      printf '    [dry-run] write LaunchAgents plists in %s/Library/LaunchAgents\n' "$TARGET_HOME"
    else
      run_python "$MERGE_PY" write-launchd --target-home "$TARGET_HOME" >/dev/null
      if [ "$SKIP_SCHEDULER" -eq 0 ] && command -v launchctl >/dev/null 2>&1; then
        launchctl load -w "$TARGET_HOME/Library/LaunchAgents/com.ai-sync.prod-gate-sync.plist" 2>/dev/null || true
        launchctl load -w "$TARGET_HOME/Library/LaunchAgents/com.ai-sync.graphify-refresh.plist" 2>/dev/null || true
        tui_ok "LaunchAgents loaded"
      fi
    fi
  else
    local SYSD_SRC="$BUNDLE_ROOT/02-hard-and-soft-locks-and-hooks/systemd-and-git-wiring"
    local SYSD_DST="$TARGET_HOME/.config/systemd/user"
    local unit
    for unit in prod-gate-sync.path prod-gate-sync.service graphify-refresh.service graphify-refresh.timer; do
      sync_expand_file "$SYSD_SRC/$unit" "$SYSD_DST/$unit"
    done
    if [ "$SKIP_SCHEDULER" -eq 0 ] && [ "$DRY_RUN" -eq 0 ]; then
      if command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1; then
        systemctl --user daemon-reload
        systemctl --user enable --now prod-gate-sync.path graphify-refresh.timer
        tui_ok "Enabled prod-gate-sync.path and graphify-refresh.timer"
      else
        tui_warn "systemctl --user unavailable; units installed but not enabled."
      fi
    else
      printf '    skipping scheduler enable\n'
    fi
  fi

  # --- Stage 8: Shell env blocks + ai-sync binary link ---
  tui_step "[8/8] Updating fenced shell env blocks and ~/.local/bin/ai-sync"
  local rc_list=("$TARGET_HOME/.bashrc" "$TARGET_HOME/.profile")
  if [ "$OS_NAME" = "macos" ] || [ -f "$TARGET_HOME/.zshrc" ]; then
    rc_list+=("$TARGET_HOME/.zshrc" "$TARGET_HOME/.zprofile")
  fi
  local rc
  for rc in "${rc_list[@]}"; do
    if [ "$DRY_RUN" -eq 1 ]; then
      printf '    [dry-run] upsert fenced block in %s\n' "$rc"
    else
      run_python "$MERGE_PY" upsert-fenced --file "$rc" --target-home "$TARGET_HOME" --snapshot "$SNAPSHOT_DIR"
    fi
  done
  sync_link "$BUNDLE_ROOT/ai-sync" "$TARGET_HOME/.local/bin/ai-sync"

  printf '\n'
  tui_ok "DONE."
  if [ -n "$SNAPSHOT_DIR" ]; then
    printf '  Snapshot saved: %s (run ./ai-sync rollback to restore)\n' "$SNAPSHOT_DIR"
  fi
  return 0
}
