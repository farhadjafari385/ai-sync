#!/usr/bin/env bash
set -euo pipefail

PORT="${1:-9222}"
PROFILE_DIR="${2:-$HOME/.local/share/human-browser-mcp/laptop-cdp-profile}"

detect_chrome() {
  if [ -n "${HUMAN_BROWSER_CHROME_PATH:-}" ]; then
    printf '%s' "$HUMAN_BROWSER_CHROME_PATH"
    return 0
  fi
  for cand in \
    google-chrome \
    google-chrome-stable \
    chromium \
    chromium-browser \
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "/Applications/Chromium.app/Contents/MacOS/Chromium" \
    "/c/Program Files/Google/Chrome/Application/chrome.exe" \
    "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe"; do
    if command -v "$cand" >/dev/null 2>&1; then
      command -v "$cand"
      return 0
    elif [ -x "$cand" ]; then
      printf '%s' "$cand"
      return 0
    fi
  done
  printf '%s' "/usr/bin/google-chrome"
}

CHROME_BIN="$(detect_chrome)"

if [[ ! -x "$CHROME_BIN" ]]; then
  echo "Error: Chrome executable not found at $CHROME_BIN" >&2
  exit 1
fi

mkdir -p "$PROFILE_DIR"

if curl -fsS --max-time 1 "http://127.0.0.1:${PORT}/json/version" >/dev/null 2>&1; then
  echo "Chrome CDP is already listening on http://127.0.0.1:${PORT}"
  exit 0
fi

nohup "$CHROME_BIN" \
  --remote-debugging-port="$PORT" \
  --user-data-dir="$PROFILE_DIR" \
  --no-first-run \
  --no-default-browser-check \
  >/dev/null 2>&1 &

CHROME_PID=$!

for _ in $(seq 1 30); do
  if curl -fsS --max-time 1 "http://127.0.0.1:${PORT}/json/version" >/dev/null 2>&1; then
    echo "Chrome started (PID ${CHROME_PID}) with CDP on http://127.0.0.1:${PORT}"
    echo "Profile: ${PROFILE_DIR}"
    exit 0
  fi
  sleep 0.25
done

echo "Error: Chrome started (PID ${CHROME_PID}) but CDP port ${PORT} did not respond in time." >&2
exit 1
