#!/usr/bin/env bash
# Cross-platform helpers for ai-sync (Linux, macOS Bash 3.2+, Git Bash on Windows).
# Strictly Bash 3.2 compatible: no associative arrays, no ${var,,}, no mapfile.

to_lower() {
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]'
}

detect_os() {
  local uname_s
  uname_s="$(uname -s 2>/dev/null || echo Linux)"
  case "$uname_s" in
    Darwin*) echo "macos" ;;
    CYGWIN*|MINGW*|MSYS*) echo "windows" ;;
    Linux*) echo "linux" ;;
    *) echo "linux" ;;
  esac
}

detect_python() {
  local cand ver
  for cand in python3 python; do
    if command -v "$cand" >/dev/null 2>&1; then
      ver="$("$cand" -c 'import sys; print(sys.version_info[0])' 2>/dev/null || echo 0)"
      if [ "$ver" = "3" ]; then
        command -v "$cand"
        return 0
      fi
    fi
  done
  if command -v py >/dev/null 2>&1; then
    ver="$(py -3 -c 'import sys; print(sys.version_info[0])' 2>/dev/null || echo 0)"
    if [ "$ver" = "3" ]; then
      printf '%s' "py -3"
      return 0
    fi
  fi
  return 1
}

run_python() {
  if [ "${PYTHON_BIN:-}" = "py -3" ]; then
    py -3 "$@"
  else
    "$PYTHON_BIN" "$@"
  fi
}

detect_chrome() {
  local os_name="$1"
  local cand
  if [ -n "${HUMAN_BROWSER_CHROME_PATH:-}" ] && [ -e "$HUMAN_BROWSER_CHROME_PATH" ]; then
    printf '%s' "$HUMAN_BROWSER_CHROME_PATH"
    return 0
  fi
  if [ "$os_name" = "macos" ]; then
    for cand in \
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      "/Applications/Chromium.app/Contents/MacOS/Chromium" \
      "google-chrome" \
      "chromium"; do
      if [ -x "$cand" ]; then
        printf '%s' "$cand"
        return 0
      elif command -v "$cand" >/dev/null 2>&1; then
        command -v "$cand"
        return 0
      fi
    done
    printf '%s' "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    return 0
  fi
  if [ "$os_name" = "windows" ]; then
    for cand in \
      "/c/Program Files/Google/Chrome/Application/chrome.exe" \
      "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
      "chrome.exe"; do
      if [ -x "$cand" ]; then
        printf '%s' "$cand"
        return 0
      elif command -v "$cand" >/dev/null 2>&1; then
        command -v "$cand"
        return 0
      fi
    done
    printf '%s' 'C:\Program Files\Google\Chrome\Application\chrome.exe'
    return 0
  fi
  for cand in google-chrome google-chrome-stable chromium chromium-browser; do
    if command -v "$cand" >/dev/null 2>&1; then
      command -v "$cand"
      return 0
    fi
  done
  printf '%s' "/usr/bin/google-chrome"
}

detect_vscode_settings_path() {
  local target_home="$1"
  local os_name="$2"
  case "$os_name" in
    macos)
      printf '%s' "$target_home/Library/Application Support/Code/User/settings.json"
      ;;
    windows)
      if [ -n "${APPDATA:-}" ]; then
        printf '%s' "$APPDATA/Code/User/settings.json"
      else
        printf '%s' "$target_home/AppData/Roaming/Code/User/settings.json"
      fi
      ;;
    *)
      printf '%s' "$target_home/.config/Code/User/settings.json"
      ;;
  esac
}

tmp_dir() {
  printf '%s' "${TMPDIR:-/tmp}" | sed 's:/*$::'
}

hash256_str() {
  if command -v sha256sum >/dev/null 2>&1; then
    printf '%s' "$1" | sha256sum | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    printf '%s' "$1" | shasum -a 256 | awk '{print $1}'
  elif command -v openssl >/dev/null 2>&1; then
    printf '%s' "$1" | openssl dgst -sha256 | awk '{print $NF}'
  else
    printf '%s' "$1" | cksum | awk '{print $1}'
  fi
}

copy_dir_portable() {
  local src="$1"
  local dst="$2"
  mkdir -p "$dst"
  # cp -R -p is POSIX/BSD/GNU compatible (avoids GNU-only cp -a)
  cp -R -p "$src"/. "$dst"/
}

chmod_ref_or_mode() {
  local src="$1"
  local dst="$2"
  local mode="${3:-}"
  if [ -n "$mode" ]; then
    chmod "$mode" "$dst"
    return 0
  fi
  if [ -x "$src" ]; then
    chmod +x "$dst" 2>/dev/null || true
  fi
}

detect_color_mode() {
  local force_ascii="${1:-0}"
  if [ "$force_ascii" = "1" ]; then
    echo "ascii"
    return 0
  fi
  if [ -n "${NO_COLOR:-}" ]; then
    echo "ascii"
    return 0
  fi
  case "${TERM:-dumb}" in
    dumb|"")
      echo "ascii"
      return 0
      ;;
  esac
  case "${COLORTERM:-}" in
    *truecolor*|*24bit*)
      echo "truecolor"
      return 0
      ;;
  esac
  if [ "${WT_SESSION:-}" != "" ]; then
    echo "truecolor"
    return 0
  fi
  case "${TERM:-}" in
    *256color*)
      echo "256"
      return 0
      ;;
  esac
  echo "256"
}

target_user_from_home() {
  local h="$1"
  basename "$h"
}
