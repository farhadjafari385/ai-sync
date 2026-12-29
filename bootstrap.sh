#!/usr/bin/env bash
# Single-command bootstrap for ai-sync (Linux & macOS).
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/farhadjafari385/ai-sync/main/bootstrap.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/farhadjafari385/ai-sync/main/bootstrap.sh | bash -s -- install --yes
set -euo pipefail

REPO_SLUG="${AI_SYNC_REPO:-farhadjafari385/ai-sync}"
REPO_URL="https://github.com/${REPO_SLUG}.git"
INSTALL_DIR="${AI_SYNC_HOME:-$HOME/.ai-sync/repo}"
BIN_DIR="$HOME/.local/bin"

if ! command -v git >/dev/null 2>&1; then
  echo "ERROR: git is required to bootstrap ai-sync." >&2
  exit 1
fi

mkdir -p "$(dirname "$INSTALL_DIR")" "$BIN_DIR"

if [ -d "$INSTALL_DIR/.git" ]; then
  echo "[ai-sync] Updating existing install in $INSTALL_DIR..."
  git -C "$INSTALL_DIR" pull --ff-only || echo "[ai-sync] Warning: git pull skipped (local changes)." >&2
else
  echo "[ai-sync] Cloning $REPO_URL -> $INSTALL_DIR..."
  git clone --depth 1 "$REPO_URL" "$INSTALL_DIR"
fi

chmod +x "$INSTALL_DIR/ai-sync" "$INSTALL_DIR/install.sh" "$INSTALL_DIR/verify.sh" "$INSTALL_DIR/bootstrap.sh" 2>/dev/null || true
ln -sfn "$INSTALL_DIR/ai-sync" "$BIN_DIR/ai-sync"

echo "[ai-sync] Installed command: $BIN_DIR/ai-sync"
if [ $# -gt 0 ]; then
  exec "$INSTALL_DIR/ai-sync" "$@"
elif [ -t 0 ] && [ -t 1 ]; then
  exec "$INSTALL_DIR/ai-sync"
else
  exec "$INSTALL_DIR/ai-sync" status
fi
