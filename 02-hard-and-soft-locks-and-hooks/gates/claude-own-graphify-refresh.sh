#!/usr/bin/env bash
# Stop hook: refresh the graphify code graph in the background when code changed.
# Portable across Linux, macOS (BSD), and Git Bash on Windows.
# Silent (no output reaches Claude's context), niced, single-instance lock.
W="${1:-$PWD}"
STAMP="$W/graphify-out/.last-update"
TMP_BASE="${TMPDIR:-/tmp}"
LOCK_FILE="${TMP_BASE%/}/graphify-refresh.lock"
LOCK_DIR="${TMP_BASE%/}/graphify-refresh.lockdir"

[ -f "$W/graphify-out/graph.json" ] || exit 0
if [ -f "$STAMP" ]; then
  changed=$(find -L "$W" \( -name node_modules -o -name vendor -o -name .git -o -name graphify-out -o -name venv -o -name dist -o -name build -o -name data -o -name storage \) -prune -o \
    -type f \( -name '*.php' -o -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.jsx' -o -name '*.py' \) -newer "$STAMP" -print -quit 2>/dev/null)
  [ -n "$changed" ] || exit 0
fi

run_refresh() {
  touch "$STAMP.pending"
  cd "$W" || exit 0
  if command -v ionice >/dev/null 2>&1; then
    nice -n 19 ionice -c3 graphify update . >"$W/graphify-out/.update.log" 2>&1 && mv "$STAMP.pending" "$STAMP"
  else
    nice -n 19 graphify update . >"$W/graphify-out/.update.log" 2>&1 && mv "$STAMP.pending" "$STAMP"
  fi
}

if command -v flock >/dev/null 2>&1; then
  (
    flock -n 9 || exit 0
    run_refresh
  ) 9>"$LOCK_FILE" </dev/null >/dev/null 2>&1 &
  disown 2>/dev/null || true
else
  (
    if mkdir "$LOCK_DIR" 2>/dev/null; then
      trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT
      run_refresh
    fi
  ) </dev/null >/dev/null 2>&1 &
  disown 2>/dev/null || true
fi
exit 0
