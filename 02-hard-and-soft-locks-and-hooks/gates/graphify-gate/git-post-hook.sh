#!/usr/bin/env bash
# Universal detached git post-hook runner for Graphify 0.9.132.
# Portable across Linux, macOS (BSD), and Git Bash on Windows.
# Called by global core.hooksPath wrappers: post-commit, post-checkout, post-merge, post-rewrite.
set -euo pipefail

HOOK_NAME="${1:-post-commit}"
shift || true

abs_path() {
  if command -v realpath >/dev/null 2>&1; then
    realpath "$1" 2>/dev/null || printf '%s' "$1"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$1"
  else
    printf '%s' "$1"
  fi
}

hash256_str() {
  if command -v sha256sum >/dev/null 2>&1; then
    printf '%s' "$1" | sha256sum | cut -c1-12
  elif command -v shasum >/dev/null 2>&1; then
    printf '%s' "$1" | shasum -a 256 | cut -c1-12
  elif command -v openssl >/dev/null 2>&1; then
    printf '%s' "$1" | openssl dgst -sha256 | awk '{print substr($NF,1,12)}'
  else
    printf '%s' "$1" | cksum | awk '{print $1}'
  fi
}

# Skip during file-only checkout (post-checkout arg 3 == "0")
if [ "$HOOK_NAME" = "post-checkout" ] && [ "${3:-1}" = "0" ]; then
  exit 0
fi

# Chain to repository-local hook ONLY if it is NOT a legacy graphify hook
GIT_DIR="$(git rev-parse --git-dir 2>/dev/null || true)"
if [ -n "$GIT_DIR" ]; then
  REPO_HOOK="$GIT_DIR/hooks/$HOOK_NAME"
  if [ -x "$REPO_HOOK" ] && [ "$(abs_path "$REPO_HOOK")" != "$(abs_path "$0")" ]; then
    if ! grep -qE 'graphify-hook-start|graphify unified-graph redirect' "$REPO_HOOK" 2>/dev/null; then
      "$REPO_HOOK" "$@" || true
    fi
  fi
fi

[ "${GRAPHIFY_SKIP_HOOK:-0}" = "1" ] && exit 0
if [ -n "$GIT_DIR" ]; then
  [ -d "$GIT_DIR/rebase-merge" ] && exit 0
  [ -d "$GIT_DIR/rebase-apply" ] && exit 0
  [ -f "$GIT_DIR/MERGE_HEAD" ] && exit 0
  [ -f "$GIT_DIR/CHERRY_PICK_HEAD" ] && exit 0
fi

REPO_ROOT="$(git rev-parse --show-toplevel 2>/dev/null || true)"
[ -z "$REPO_ROOT" ] && exit 0

LOG_FILE="$HOME/.cache/graphify-rebuild.log"
TMP_BASE="${TMPDIR:-/tmp}"
mkdir -p "$(dirname "$LOG_FILE")"

schedule_rebuild() {
  local target_dir="$1"
  [ -f "$target_dir/graphify-out/graph.json" ] || return 0
  local lock_key
  lock_key="$(hash256_str "$target_dir")"
  local lock_file="${TMP_BASE%/}/graphify-rebuild-${lock_key}.lock"
  local lock_dir="${TMP_BASE%/}/graphify-rebuild-${lock_key}.lockdir"
  # Run fully detached with cwd at target_dir (NEVER export GRAPHIFY_OUT from a subdir!)
  nohup env -u GRAPHIFY_OUT bash -c '
    set -euo pipefail
    dir="$1"
    log="$2"
    lock_file="$3"
    lock_dir="$4"
    run_job() {
      cd "$dir"
      {
        echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] graphify auto-update ($dir)"
        PYTHONHASHSEED=0 "$(command -v graphify 2>/dev/null || echo "$HOME/.local/bin/graphify")" update .
        py_bin=""
        if [ -x "$HOME/.local/share/uv/tools/graphifyy/bin/python" ]; then
          py_bin="$HOME/.local/share/uv/tools/graphifyy/bin/python"
        elif command -v python3 >/dev/null 2>&1; then
          py_bin="python3"
        elif command -v python >/dev/null 2>&1; then
          py_bin="python"
        fi
        if [ -n "$py_bin" ]; then
          "$py_bin" - "$dir/graphify-out" <<'"'"'PY'"'"'
import json, os, sys, datetime
gdir = sys.argv[1]
gpath = os.path.join(gdir, "graph.json")
if os.path.isfile(gpath):
    with open(gpath, encoding="utf-8") as fh:
        d = json.load(fh)
    nodes = d.get("nodes", [])
    edges = d.get("links", d.get("edges", []))
    comms = {n.get("community") for n in nodes if n.get("community") is not None}
    summary = {
        "nodes": len(nodes),
        "edges": len(edges),
        "communities": len(comms),
        "updatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "version": "0.9.132",
    }
    tmp = os.path.join(gdir, ".graphify_summary.json.tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(summary, fh)
    os.replace(tmp, os.path.join(gdir, ".graphify_summary.json"))
PY
        fi
      } >> "$log" 2>&1 || true
    }
    if command -v flock >/dev/null 2>&1; then
      (
        flock -n 9 || exit 0
        run_job
      ) 9>"$lock_file"
    else
      if mkdir "$lock_dir" 2>/dev/null; then
        trap '\''rmdir "$lock_dir" 2>/dev/null || true'\'' EXIT
        run_job
      fi
    fi
  ' _ "$target_dir" "$LOG_FILE" "$lock_file" "$lock_dir" >/dev/null 2>&1 &
}

# 1. Rebuild the repo's own graph if present
schedule_rebuild "$REPO_ROOT"

# 2. Rebuild a parent unified workspace graph if present (e.g. a monorepo parent directory)
PARENT_DIR="$(dirname "$REPO_ROOT")"
if [ -n "$PARENT_DIR" ] && [ "$PARENT_DIR" != "$REPO_ROOT" ] && [ "$PARENT_DIR" != "/" ] && [ "$PARENT_DIR" != "$HOME" ]; then
  schedule_rebuild "$PARENT_DIR"
fi

exit 0
