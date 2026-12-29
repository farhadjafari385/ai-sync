#!/usr/bin/env bash
# Backward-compatible wrapper delegating to ./ai-sync install --yes.
# Supports all original flags:
#   --dry-run, --skip-tools, --skip-systemd, --skip-scheduler, --keep-proxy,
#   --no-extra-skills, --include-vscode, --include-openclaw, --backup-dir <dir>,
#   --target-home <dir>, -h/--help
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
exec "$SCRIPT_DIR/ai-sync" install --yes "$@"
