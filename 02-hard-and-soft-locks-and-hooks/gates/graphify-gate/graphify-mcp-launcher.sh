#!/usr/bin/env bash
# Smart stdio MCP launcher for Graphify 0.9.132.
# Resolves the nearest project or parent workspace graph.json (stopping before $HOME and /),
# falling back to ~/.graphify/global-graph.json, or pure multi-project mode (accepts project_path).
set -euo pipefail

GRAPHIFY_MCP_BIN="$(command -v graphify-mcp 2>/dev/null || echo "$HOME/.local/bin/graphify-mcp")"
GLOBAL_GRAPH="$HOME/.graphify/global-graph.json"

# 1. Honour explicit GRAPHIFY_OUT when it points to a real graph.json
if [ -n "${GRAPHIFY_OUT:-}" ]; then
  if [ -f "$GRAPHIFY_OUT/graph.json" ] && [ -s "$GRAPHIFY_OUT/graph.json" ]; then
    exec "$GRAPHIFY_MCP_BIN" --graph "$GRAPHIFY_OUT/graph.json"
  elif [ -f "$GRAPHIFY_OUT" ] && [ "${GRAPHIFY_OUT##*.}" = "json" ] && [ -s "$GRAPHIFY_OUT" ]; then
    exec "$GRAPHIFY_MCP_BIN" --graph "$GRAPHIFY_OUT"
  fi
fi

# 2. Walk up from $PWD (exclusive of $HOME and /) for graphify-out/graph.json
dir="$(pwd -P 2>/dev/null || pwd)"
home_real="$(cd "$HOME" 2>/dev/null && pwd -P || printf '%s' "$HOME")"

while [ -n "$dir" ] && [ "$dir" != "/" ] && [ "$dir" != "$home_real" ]; do
  candidate="$dir/graphify-out/graph.json"
  if [ -f "$candidate" ] && [ -s "$candidate" ]; then
    exec "$GRAPHIFY_MCP_BIN" --graph "$candidate"
  fi
  parent="$(dirname "$dir")"
  [ "$parent" = "$dir" ] && break
  dir="$parent"
done

# 3. Fallback to global cross-project graph
if [ -f "$GLOBAL_GRAPH" ] && [ -s "$GLOBAL_GRAPH" ]; then
  exec "$GRAPHIFY_MCP_BIN" --graph "$GLOBAL_GRAPH"
fi

# 4. Pure multi-project mode (every tool accepts project_path)
exec "$GRAPHIFY_MCP_BIN"
