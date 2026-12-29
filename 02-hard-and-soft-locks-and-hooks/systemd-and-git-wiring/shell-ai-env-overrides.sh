#!/usr/bin/env bash
# Sanitized AI/CLI environment & PATH overrides (no personal paths or local proxy endpoints).
export AGY_CLI_AUTO_COMPACT_OVERRIDE=250K
case ":$PATH:" in
  *":$HOME/.local/bin:"*) ;;
  *) export PATH="$HOME/.local/bin:$PATH" ;;
esac
if [ -d "$HOME/.opencode/bin" ]; then
  case ":$PATH:" in
    *":$HOME/.opencode/bin:"*) ;;
    *) export PATH="$HOME/.opencode/bin:$PATH" ;;
  esac
fi
