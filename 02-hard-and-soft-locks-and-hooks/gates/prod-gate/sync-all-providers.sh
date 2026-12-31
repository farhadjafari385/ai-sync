#!/usr/bin/env bash
# Idempotently sync canonical global rules, hooks, MCP configs, skills.json, and
# core shared skills across ALL AI providers and T3 Antigravity accounts.
# Portable across Linux, macOS (BSD), and Git Bash on Windows.
set -euo pipefail

JSON_MODE=0
if [ "${1:-}" = "--json" ]; then
  JSON_MODE=1
fi

CANON_GEMINI_MD="$HOME/.gemini/config/GEMINI.md"
CANON_HOOKS_JSON="$HOME/.gemini/config/hooks.json"
CANON_MCP_JSON="$HOME/.gemini/config/mcp_config.json"
CANON_CLAUDE_MD="$HOME/.claude/CLAUDE.md"
CANON_CODEX_AGENTS="$HOME/.codex/AGENTS.md"
CANON_SKILLS_DIR="$HOME/.gemini/config/skills"

CORE_SKILLS=(
  ci-cd-pipelines
  graphify
  impeccable
  product-design-ui-ux
  prove-core-first
  strict-engineering-rules
  taste-copywriting
  taste-skill
  web-design-guidelines
)

link_if_exists() {
  local src="$1"
  local dst="$2"
  if [ -e "$src" ]; then
    mkdir -p "$(dirname "$dst")"
    ln -sfn "$src" "$dst"
  fi
}

is_valid_json() {
  local target="$1"
  [ -s "$target" ] || return 1
  if command -v python3 >/dev/null 2>&1; then
    python3 -c 'import json,sys; json.load(open(sys.argv[1], encoding="utf-8"))' "$target" >/dev/null 2>&1
  elif command -v python >/dev/null 2>&1; then
    python -c 'import json,sys; json.load(open(sys.argv[1], encoding="utf-8"))' "$target" >/dev/null 2>&1
  elif command -v node >/dev/null 2>&1; then
    node -e 'const fs=require("fs"); JSON.parse(fs.readFileSync(process.argv[1],"utf8"));' "$target" >/dev/null 2>&1
  else
    return 1
  fi
}

# 1. Sync EVERY T3 Code isolated Antigravity account (--gemini-dir)
if [ -d "$HOME/.t3/userdata/providers/antigravity" ]; then
  for acct_dir in "$HOME/.t3/userdata/providers/antigravity"/*; do
    [ -d "$acct_dir" ] || continue
    cfg_dir="$acct_dir/config"
    mkdir -p "$cfg_dir"
    link_if_exists "$CANON_GEMINI_MD" "$acct_dir/GEMINI.md"
    link_if_exists "$CANON_GEMINI_MD" "$cfg_dir/GEMINI.md"
    link_if_exists "$CANON_HOOKS_JSON" "$cfg_dir/hooks.json"
    link_if_exists "$CANON_MCP_JSON" "$cfg_dir/mcp_config.json"
    skills_cfg="$cfg_dir/skills.json"
    if ! is_valid_json "$skills_cfg"; then
      printf '{"entries":[{"path":"%s"}]}\n' "$CANON_SKILLS_DIR" > "$skills_cfg"
    fi
  done
fi

# 2. Sync secondary Claude account if present (~/.claude_own)
for claude_dir in "$HOME/.claude_own"; do
  if [ -d "$claude_dir" ]; then
    link_if_exists "$CANON_CLAUDE_MD" "$claude_dir/CLAUDE.md"
  fi
done

# 3. Sync OpenCode global AGENTS.md and standalone Gemini CLI GEMINI.md
if [ -d "$HOME/.config/opencode" ]; then
  link_if_exists "$CANON_CODEX_AGENTS" "$HOME/.config/opencode/AGENTS.md"
fi
if [ -d "$HOME/.gemini" ]; then
  link_if_exists "$CANON_GEMINI_MD" "$HOME/.gemini/GEMINI.md"
fi

# 4. Sync core canonical skills across all existing provider skill directories
for sdir in \
  "$HOME/.claude/skills" \
  "$HOME/.claude_own/skills" \
  "$HOME/.codex/skills" \
  "$HOME/.gemini/config/skills" \
  "$HOME/.gemini/skills" \
  "$HOME/.config/opencode/skills" \
  "$HOME/.cursor/skills" \
  "$HOME/.openclaw/skills"; do
  [ -d "$sdir" ] || continue
  for skill in "${CORE_SKILLS[@]}"; do
    src="$HOME/.agents/skills/$skill"
    dst="$sdir/$skill"
    if [ -d "$src" ] && { [ ! -e "$dst" ] || [ -L "$dst" ]; }; then
      link_if_exists "$src" "$dst"
    fi
  done
done

if [ "$JSON_MODE" -eq 1 ]; then
  printf '{}\n'
fi
