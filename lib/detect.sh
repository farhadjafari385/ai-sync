#!/usr/bin/env bash
# CLI & toolchain detection for ai-sync (Bash 3.2 safe: indexed parallel arrays).

CLI_COUNT=8
CLI_IDS=("claude" "codex" "antigravity" "cursor" "opencode" "t3" "vscode" "openclaw")
CLI_CODES=("CL" "CX" "AG" "CR" "OC" "T3" "VS" "OW")
CLI_NAMES=("Claude Code" "Codex / ChatGPT" "Antigravity" "Cursor" "OpenCode" "T3 Code" "VS Code" "OpenClaw")
CLI_DESC=("Rules, hooks, MCPs" "AGENTS, TOML, hooks" "GEMINI, hooks, accts" "Rules .mdc, hooks" "AGENTS, MCP, plugin" "Settings, keybinds" "User settings (opt)" "11 workspaces (opt)")
CLI_DETAIL=(
  "Merges ~/.claude/{CLAUDE.md,settings.json}, .claude.json, skills"
  "Merges ~/.codex/{AGENTS.md,hooks.json,config.toml} (keeps projects)"
  "Wires ~/.gemini/config + all T3 Antigravity accounts & MCPs"
  "Syncs ~/.cursor/{rules,hooks.json,mcp.json,agents,skills,plugins}"
  "Merges ~/.config/opencode/{AGENTS.md,opencode.json,graphify.js}"
  "Merges ~/.t3/userdata/settings.json (keeps accounts) + keybinds"
  "Opt-in: merges safe defaults into VS Code User/settings.json"
  "Opt-in: copies 11 sanitized workspaces + openclaw-token-guard"
)

CLI_VERS=()
CLI_STATUS=()      # synced | update | opt-in | missing
CLI_STATUS_TEXT=()
CLI_SELECTED=()    # 1 | 0

HOST_NODE_BIN=""
HOST_CHROME_BIN=""
HOST_UV_BIN=""
HOST_GIT_BIN=""
HOST_JQ_BIN=""
HOST_GRAPHIFY_VER=""
HOST_AG_ACCTS=0
HOST_HAS_CLAUDE_OWN=0
HOST_HAS_CUA=0
HOST_VSCODE_SETTINGS=""
HOST_SCHEDULER="none"

detect_cli_version() {
  local bin="$1"
  local arg="${2:---version}"
  if command -v "$bin" >/dev/null 2>&1; then
    "$bin" "$arg" 2>/dev/null | head -n 1 | awk '{for(i=1;i<=NF;i++) if($i ~ /[0-9]+\.[0-9]+/) {print $i; exit}}'
  fi
}

detect_all() {
  local target_home="$1"
  local os_name="$2"
  local include_vscode="${3:-0}"
  local include_openclaw="${4:-0}"
  local only_csv="${5:-}"

  HOST_NODE_BIN="$(command -v node 2>/dev/null || true)"
  HOST_CHROME_BIN="$(detect_chrome "$os_name")"
  HOST_UV_BIN="$(command -v uv 2>/dev/null || true)"
  HOST_GIT_BIN="$(command -v git 2>/dev/null || true)"
  HOST_JQ_BIN="$(command -v jq 2>/dev/null || true)"
  HOST_VSCODE_SETTINGS="$(detect_vscode_settings_path "$target_home" "$os_name")"

  HOST_GRAPHIFY_VER=""
  if command -v graphify >/dev/null 2>&1; then
    HOST_GRAPHIFY_VER="$(detect_cli_version graphify --version || true)"
  fi

  HOST_AG_ACCTS=0
  if [ -d "$target_home/.t3/userdata/providers/antigravity" ]; then
    local acct
    for acct in "$target_home/.t3/userdata/providers/antigravity"/*; do
      [ -d "$acct" ] || continue
      HOST_AG_ACCTS=$((HOST_AG_ACCTS + 1))
    done
  fi

  HOST_HAS_CLAUDE_OWN=0
  [ -d "$target_home/.claude_own" ] && HOST_HAS_CLAUDE_OWN=1

  HOST_HAS_CUA=0
  [ -f "/usr/lib/chatgpt/resources/cua_node/bin/node_repl" ] && HOST_HAS_CUA=1

  case "$os_name" in
    macos) HOST_SCHEDULER="launchd" ;;
    windows) HOST_SCHEDULER="taskschd" ;;
    *)
      if command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1; then
        HOST_SCHEDULER="systemd"
      else
        HOST_SCHEDULER="none"
      fi
      ;;
  esac

  CLI_VERS=()
  CLI_STATUS=()
  CLI_STATUS_TEXT=()
  CLI_SELECTED=()

  local v i id

  # 0: claude
  v="$(detect_cli_version claude --version || true)"
  CLI_VERS[0]="${v:-n/a}"
  if [ -f "$target_home/.claude/settings.json" ] && [ -f "$target_home/.claude/CLAUDE.md" ]; then
    CLI_STATUS[0]="synced"; CLI_STATUS_TEXT[0]="Ready"
  elif [ -n "$v" ] || [ -d "$target_home/.claude" ]; then
    CLI_STATUS[0]="update"; CLI_STATUS_TEXT[0]="Needs setup"
  else
    CLI_STATUS[0]="missing"; CLI_STATUS_TEXT[0]="Not found"
  fi
  if [ "$HOST_HAS_CLAUDE_OWN" -eq 1 ]; then
    CLI_DESC[0]="Rules, hooks + _own"
    CLI_DETAIL[0]="Merges ~/.claude + ~/.claude_own, .claude.json, skills"
  else
    CLI_DESC[0]="Rules, hooks, MCPs"
    CLI_DETAIL[0]="Merges ~/.claude/{CLAUDE.md,settings.json}, .claude.json, skills"
  fi

  # 1: codex
  v="$(detect_cli_version codex --version || true)"
  CLI_VERS[1]="${v:-n/a}"
  if [ -f "$target_home/.codex/config.toml" ] && [ -f "$target_home/.codex/hooks.json" ]; then
    CLI_STATUS[1]="synced"; CLI_STATUS_TEXT[1]="Ready"
  elif [ -n "$v" ] || [ -d "$target_home/.codex" ]; then
    CLI_STATUS[1]="update"; CLI_STATUS_TEXT[1]="Needs setup"
  else
    CLI_STATUS[1]="missing"; CLI_STATUS_TEXT[1]="Not found"
  fi
  if [ "$HOST_HAS_CUA" -eq 1 ]; then
    CLI_DESC[1]="AGENTS, TOML + cua"
  else
    CLI_DESC[1]="AGENTS, TOML, hooks"
  fi

  # 2: antigravity
  if [ "$HOST_AG_ACCTS" -gt 0 ]; then
    CLI_VERS[2]="${HOST_AG_ACCTS} accts"
  else
    CLI_VERS[2]="global"
  fi
  if [ -f "$target_home/.gemini/config/hooks.json" ] && [ -f "$target_home/.gemini/config/mcp_config.json" ]; then
    CLI_STATUS[2]="synced"
    if [ "$HOST_AG_ACCTS" -gt 0 ]; then
      CLI_STATUS_TEXT[2]="Ready ${HOST_AG_ACCTS}/${HOST_AG_ACCTS}"
    else
      CLI_STATUS_TEXT[2]="Ready"
    fi
  elif [ -d "$target_home/.gemini" ] || [ "$HOST_AG_ACCTS" -gt 0 ]; then
    CLI_STATUS[2]="update"; CLI_STATUS_TEXT[2]="Needs setup"
  else
    CLI_STATUS[2]="missing"; CLI_STATUS_TEXT[2]="Not found"
  fi

  # 3: cursor
  v="$(detect_cli_version cursor --version || true)"
  CLI_VERS[3]="${v:-n/a}"
  if [ -f "$target_home/.cursor/hooks.json" ] && [ -f "$target_home/.cursor/rules/strict-engineering-rules.mdc" ]; then
    CLI_STATUS[3]="synced"; CLI_STATUS_TEXT[3]="Ready"
  elif [ -n "$v" ] || [ -d "$target_home/.cursor" ]; then
    CLI_STATUS[3]="update"; CLI_STATUS_TEXT[3]="Needs setup"
  else
    CLI_STATUS[3]="missing"; CLI_STATUS_TEXT[3]="Not found"
  fi

  # 4: opencode
  v="$(detect_cli_version opencode --version || true)"
  CLI_VERS[4]="${v:-n/a}"
  if [ -f "$target_home/.config/opencode/opencode.json" ] && [ -f "$target_home/.config/opencode/plugins/graphify.js" ]; then
    CLI_STATUS[4]="synced"; CLI_STATUS_TEXT[4]="Ready"
  elif [ -n "$v" ] || [ -d "$target_home/.config/opencode" ]; then
    CLI_STATUS[4]="update"; CLI_STATUS_TEXT[4]="Needs setup"
  else
    CLI_STATUS[4]="missing"; CLI_STATUS_TEXT[4]="Not found"
  fi

  # 5: t3
  if [ -d "$target_home/.t3" ]; then
    CLI_VERS[5]="desktop"
  else
    CLI_VERS[5]="n/a"
  fi
  if [ -f "$target_home/.t3/userdata/settings.json" ] && [ -f "$target_home/.t3/userdata/keybindings.json" ]; then
    CLI_STATUS[5]="synced"; CLI_STATUS_TEXT[5]="Ready"
  elif [ -d "$target_home/.t3" ]; then
    CLI_STATUS[5]="update"; CLI_STATUS_TEXT[5]="Needs setup"
  else
    CLI_STATUS[5]="missing"; CLI_STATUS_TEXT[5]="Not found"
  fi

  # 6: vscode (opt-in)
  if [ -f "$HOST_VSCODE_SETTINGS" ]; then
    CLI_VERS[6]="config"
  else
    CLI_VERS[6]="opt-in"
  fi
  CLI_STATUS[6]="opt-in"
  CLI_STATUS_TEXT[6]="Optional"

  # 7: openclaw (opt-in)
  if [ -d "$target_home/.openclaw" ]; then
    CLI_VERS[7]="present"
  else
    CLI_VERS[7]="11 ws"
  fi
  CLI_STATUS[7]="opt-in"
  CLI_STATUS_TEXT[7]="Optional"

  # Default selection
  for i in 0 1 2 3 4 5; do
    CLI_SELECTED[$i]=1
  done
  CLI_SELECTED[6]="$include_vscode"
  CLI_SELECTED[7]="$include_openclaw"

  # Apply --only <csv> filter if supplied
  if [ -n "$only_csv" ]; then
    local padded=",$(to_lower "$only_csv"),"
    for i in 0 1 2 3 4 5 6 7; do
      id="${CLI_IDS[$i]}"
      case "$padded" in
        *,"$id",*) CLI_SELECTED[$i]=1 ;;
        *) CLI_SELECTED[$i]=0 ;;
      esac
    done
  fi
}

cli_is_selected() {
  local needle="$1"
  local i
  for i in 0 1 2 3 4 5 6 7; do
    if [ "${CLI_IDS[$i]}" = "$needle" ]; then
      [ "${CLI_SELECTED[$i]}" = "1" ]
      return $?
    fi
  done
  return 1
}

cli_selected_count() {
  local i n=0
  for i in 0 1 2 3 4 5 6 7; do
    [ "${CLI_SELECTED[$i]}" = "1" ] && n=$((n + 1))
  done
  echo "$n"
}

cli_selected_csv() {
  local i out=""
  for i in 0 1 2 3 4 5 6 7; do
    if [ "${CLI_SELECTED[$i]}" = "1" ]; then
      if [ -z "$out" ]; then
        out="${CLI_IDS[$i]}"
      else
        out="$out,${CLI_IDS[$i]}"
      fi
    fi
  done
  echo "$out"
}
