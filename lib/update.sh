#!/usr/bin/env bash
# Bundle, GitHub release check/notification, and native AI CLI update logic for ai-sync (Bash 3.2 safe).

UPDATE_AVAILABLE=0
UPDATE_LATEST_VER=""
UPDATE_RELEASE_URL=""

_semver_gt() {
  # Returns 0 if $1 > $2 (major.minor.patch), else 1
  local a="${1#v}" b="${2#v}"
  local a1 a2 a3 b1 b2 b3
  IFS=. read -r a1 a2 a3 <<EOF
$a
EOF
  IFS=. read -r b1 b2 b3 <<EOF
$b
EOF
  a1="${a1:-0}"; a2="${a2:-0}"; a3="${a3:-0}"
  b1="${b1:-0}"; b2="${b2:-0}"; b3="${b3:-0}"
  case "$a1$a2$a3$b1$b2$b3" in *[!0-9]*) return 1 ;; esac
  if [ "$a1" -gt "$b1" ]; then return 0; fi
  if [ "$a1" -lt "$b1" ]; then return 1; fi
  if [ "$a2" -gt "$b2" ]; then return 0; fi
  if [ "$a2" -lt "$b2" ]; then return 1; fi
  [ "$a3" -gt "$b3" ]
}

check_github_release() {
  # Checks GitHub latest release (cached 6h in $target_home/.ai-sync/release-cache.txt unless force=1).
  # Never writes to $target_home if $target_home/.ai-sync does not exist and force=0.
  local target_home="$1"
  local current_ver="$2"
  local repo_slug="${3:-farhadjafari385/ai-sync}"
  local force="${4:-0}"

  UPDATE_AVAILABLE=0
  UPDATE_LATEST_VER=""
  UPDATE_RELEASE_URL="https://github.com/${repo_slug}/releases/latest"

  if [ "${AI_SYNC_NO_UPDATE_CHECK:-0}" = "1" ] && [ "$force" -eq 0 ]; then
    return 0
  fi

  local cache_file="$target_home/.ai-sync/release-cache.txt"
  local now
  now="$(date +%s 2>/dev/null || echo 0)"
  local cached_ts=0 cached_ver=""
  if [ "$force" -eq 0 ] && [ -f "$cache_file" ]; then
    IFS=' ' read -r cached_ts cached_ver < "$cache_file" 2>/dev/null || true
    case "$cached_ts" in *[!0-9]*|'') cached_ts=0 ;; esac
    if [ "$now" -gt 0 ] && [ $((now - cached_ts)) -lt 21600 ] && [ -n "$cached_ver" ]; then
      UPDATE_LATEST_VER="$cached_ver"
      if _semver_gt "$cached_ver" "$current_ver"; then
        UPDATE_AVAILABLE=1
      fi
      return 0
    fi
  fi

  command -v curl >/dev/null 2>&1 || return 0
  local timeout_sec=3
  [ "$force" -eq 1 ] && timeout_sec=6
  local tag=""
  # Primary: follow github.com/releases/latest redirect (zero API rate limits, never 403)
  local eff_url=""
  eff_url="$(curl -fsSLI --max-time "$timeout_sec" -o /dev/null -w '%{url_effective}' "https://github.com/${repo_slug}/releases/latest" 2>/dev/null || true)"
  case "$eff_url" in
    */releases/tag/*)
      tag="${eff_url##*/releases/tag/}"
      tag="${tag%%\?*}"
      tag="${tag%%#*}"
      ;;
  esac
  # Fallback: GitHub REST API
  if [ -z "$tag" ]; then
    local api_url="https://api.github.com/repos/${repo_slug}/releases/latest"
    local json_out=""
    json_out="$(curl -fsSL --max-time "$timeout_sec" -H "Accept: application/vnd.github+json" -H "User-Agent: ai-sync/${current_ver}" "$api_url" 2>/dev/null || true)"
    if [ -n "$json_out" ]; then
      tag="$(printf '%s' "$json_out" | sed -nE 's/.*"tag_name"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p' | head -n 1)"
    fi
  fi
  [ -n "$tag" ] || return 0
  local latest="${tag#v}"
  UPDATE_LATEST_VER="$latest"

  if [ -d "$target_home/.ai-sync" ]; then
    printf '%s %s\n' "$now" "$latest" > "$cache_file" 2>/dev/null || true
  fi
  if _semver_gt "$latest" "$current_ver"; then
    UPDATE_AVAILABLE=1
  fi
  return 0
}

update_bundle() {
  local bundle_root="$1"
  local target_home="$2"
  local remote_url="${3:-}"
  local force="${4:-0}"
  local dry_run="${5:-0}"

  local remote_conf="$target_home/.ai-sync/remote.conf"
  if [ -z "$remote_url" ] && [ -f "$remote_conf" ]; then
    remote_url="$(head -n 1 "$remote_conf" | tr -d '\r\n')"
  fi
  if [ -z "$remote_url" ] && [ ! -d "$bundle_root/.git" ] && [ -n "${AI_SYNC_GITHUB_REPO:-}" ]; then
    remote_url="https://github.com/${AI_SYNC_GITHUB_REPO}.git"
  fi

  tui_step "Checking bundle updates ($bundle_root)"

  # 1. Git repository fast-forward pull
  if [ -d "$bundle_root/.git" ]; then
    if ! command -v git >/dev/null 2>&1; then
      tui_err "git is required to update a git-backed bundle."
      return 1
    fi
    if [ "$force" -eq 0 ] && [ -n "$(git -C "$bundle_root" status --porcelain 2>/dev/null)" ]; then
      tui_err "Bundle has uncommitted local changes; commit/stash them or pass --force."
      return 1
    fi
    if [ "$dry_run" -eq 1 ]; then
      tui_ok "[dry-run] git -C $bundle_root pull --ff-only"
      return 0
    fi
    if git -C "$bundle_root" pull --ff-only; then
      tui_ok "Bundle updated cleanly via git pull --ff-only."
      return 0
    fi
    tui_err "git pull --ff-only failed (resolve divergence manually)."
    return 1
  fi

  # 2. Explicit remote tarball or git URL for non-git bundle installs
  if [ -n "$remote_url" ]; then
    case "$remote_url" in
      *.tar.gz|*.tgz)
        if ! command -v curl >/dev/null 2>&1 || ! command -v tar >/dev/null 2>&1; then
          tui_err "curl and tar are required for tarball updates."
          return 1
        fi
        if [ "$dry_run" -eq 1 ]; then
          tui_ok "[dry-run] download and stage tarball $remote_url"
          return 0
        fi
        local stage
        stage="$(mktemp -d "$(tmp_dir)/ai-sync-update-XXXXXX")"
        if ! curl -fsSL "$remote_url" -o "$stage/bundle.tar.gz"; then
          rm -rf "$stage"
          tui_err "Failed to download tarball: $remote_url"
          return 1
        fi
        mkdir -p "$stage/extracted"
        if ! tar -xzf "$stage/bundle.tar.gz" -C "$stage/extracted"; then
          rm -rf "$stage"
          tui_err "Failed to extract tarball: $remote_url"
          return 1
        fi
        local root_dir=""
        if [ -f "$stage/extracted/ai-sync" ] && [ -f "$stage/extracted/lib/merge.py" ]; then
          root_dir="$stage/extracted"
        else
          local first_sub
          first_sub="$(find "$stage/extracted" -mindepth 1 -maxdepth 1 -type d | head -n 1 || true)"
          if [ -n "$first_sub" ] && [ -f "$first_sub/ai-sync" ] && [ -f "$first_sub/lib/merge.py" ]; then
            root_dir="$first_sub"
          fi
        fi
        if [ -z "$root_dir" ]; then
          rm -rf "$stage"
          tui_err "Tarball rejected: missing ai-sync or lib/merge.py."
          return 1
        fi
        copy_dir_portable "$root_dir" "$bundle_root"
        chmod +x "$bundle_root/ai-sync" "$bundle_root/install.sh" "$bundle_root/verify.sh" 2>/dev/null || true
        rm -rf "$stage"
        tui_ok "Bundle updated from tarball: $remote_url"
        return 0
        ;;
      *)
        if ! command -v git >/dev/null 2>&1; then
          tui_err "git is required to fetch from $remote_url"
          return 1
        fi
        if [ "$dry_run" -eq 1 ]; then
          tui_ok "[dry-run] git clone --depth 1 $remote_url (stage + verify)"
          return 0
        fi
        local gstage
        gstage="$(mktemp -d "$(tmp_dir)/ai-sync-git-XXXXXX")"
        if ! git clone --depth 1 "$remote_url" "$gstage/repo"; then
          rm -rf "$gstage"
          tui_err "Failed to clone remote: $remote_url"
          return 1
        fi
        if [ ! -f "$gstage/repo/ai-sync" ] || [ ! -f "$gstage/repo/lib/merge.py" ]; then
          rm -rf "$gstage"
          tui_err "Remote repo rejected: missing ai-sync or lib/merge.py."
          return 1
        fi
        copy_dir_portable "$gstage/repo" "$bundle_root"
        rm -rf "$gstage"
        tui_ok "Bundle updated from git remote: $remote_url"
        return 0
        ;;
    esac
  fi

  tui_warn "Bundle is in local offline mode (no .git directory and no --remote URL configured)."
  printf '    Configure updates by initializing git here or running:\n'
  printf '    ./ai-sync update --bundle --remote <git-url-or-tarball-url>\n'
  return 0
}

update_clis() {
  local dry_run="${1:-0}"
  local rc=0
  tui_step "Updating installed AI CLIs (opt-in)"

  if command -v claude >/dev/null 2>&1; then
    if [ "$dry_run" -eq 1 ]; then
      tui_ok "[dry-run] claude update"
    elif claude update; then
      tui_ok "claude updated"
    else
      tui_warn "claude update returned non-zero"
      rc=1
    fi
  fi

  if command -v codex >/dev/null 2>&1; then
    if [ "$dry_run" -eq 1 ]; then
      tui_ok "[dry-run] codex update"
    elif codex update; then
      tui_ok "codex updated"
    else
      tui_warn "codex update returned non-zero"
      rc=1
    fi
  fi

  if command -v opencode >/dev/null 2>&1; then
    if [ "$dry_run" -eq 1 ]; then
      tui_ok "[dry-run] opencode upgrade"
    elif opencode upgrade; then
      tui_ok "opencode upgraded"
    else
      tui_warn "opencode upgrade returned non-zero"
      rc=1
    fi
  fi

  if command -v uv >/dev/null 2>&1; then
    local cur_g=""
    if command -v graphify >/dev/null 2>&1; then
      cur_g="$(graphify --version 2>/dev/null || true)"
    fi
    case "$cur_g" in
      *0.9.132*)
        tui_ok "graphify 0.9.132 already installed"
        ;;
      *)
        if [ "$dry_run" -eq 1 ]; then
          tui_ok "[dry-run] uv tool install --force graphifyy==0.9.132"
        elif uv tool install --force "graphifyy==0.9.132"; then
          tui_ok "graphifyy==0.9.132 installed"
        else
          tui_warn "uv tool install graphifyy==0.9.132 returned non-zero"
          rc=1
        fi
        ;;
    esac
  else
    tui_warn "uv not found; skipping graphifyy==0.9.132"
  fi

  return "$rc"
}

setup_graphify() {
  # Installs graphifyy (via uv / pipx / pip3) if missing and auto-configures
  # graphify-gate and Graphify MCP entries across installed CLIs (lossless JSON merge).
  local bundle_root="$1"
  local target_home="$2"
  local os_name="${3:-linux}"
  local dry_run="${4:-0}"

  tui_step "Graphify install & auto-configuration"

  if command -v graphify >/dev/null 2>&1; then
    local gver
    gver="$(graphify --version 2>/dev/null | head -n 1 || echo installed)"
    tui_ok "graphify already installed ($gver)"
  else
    if command -v uv >/dev/null 2>&1; then
      if [ "$dry_run" -eq 1 ]; then
        tui_ok "[dry-run] uv tool install --force graphifyy==0.9.132"
      else
        tui_step "Installing graphifyy==0.9.132 via uv"
        uv tool install --force graphifyy==0.9.132 || { tui_err "uv tool install failed"; return 1; }
        tui_ok "Installed graphifyy==0.9.132 via uv"
      fi
    elif command -v pipx >/dev/null 2>&1; then
      if [ "$dry_run" -eq 1 ]; then
        tui_ok "[dry-run] pipx install --force graphifyy==0.9.132"
      else
        tui_step "Installing graphifyy==0.9.132 via pipx"
        pipx install --force graphifyy==0.9.132 || { tui_err "pipx install failed"; return 1; }
        tui_ok "Installed graphifyy==0.9.132 via pipx"
      fi
    elif command -v python3 >/dev/null 2>&1; then
      if [ "$dry_run" -eq 1 ]; then
        tui_ok "[dry-run] python3 -m pip install --user graphifyy==0.9.132"
      else
        tui_step "Installing graphifyy==0.9.132 via pip3 --user"
        python3 -m pip install --user graphifyy==0.9.132 || { tui_err "pip install failed"; return 1; }
        tui_ok "Installed graphifyy==0.9.132 via pip3"
      fi
    else
      tui_warn "Neither uv, pipx, nor python3 found. Install uv first:"
      printf '  curl -LsSf https://astral.sh/uv/install.sh | sh\n'
      printf '  uv tool install graphifyy==0.9.132\n'
      return 1
    fi
  fi

  local ggate_src="$bundle_root/02-hard-and-soft-locks-and-hooks/gates/graphify-gate"
  local ggate_dst="$target_home/.config/graphify-gate"
  if [ -d "$ggate_src" ]; then
    if [ "$dry_run" -eq 1 ]; then
      tui_ok "[dry-run] sync $ggate_src -> $ggate_dst"
    else
      mkdir -p "$ggate_dst"
      cp -f "$ggate_src/GRAPHIFY_STANDARD.md" "$ggate_dst/GRAPHIFY_STANDARD.md"
      cp -f "$ggate_src/graphify-gate.mjs" "$ggate_dst/graphify-gate.mjs"
      chmod +x "$ggate_dst/graphify-gate.mjs"
      tui_ok "Configured graphify-gate at $ggate_dst"
    fi
  fi

  local gbin
  gbin="$(command -v graphify 2>/dev/null || printf '%s/.local/bin/graphify' "$target_home")"
  if [ -n "${PYTHON_BIN:-}" ] && [ -f "$bundle_root/lib/merge.py" ]; then
    local cfg
    for cfg in \
      "$target_home/.gemini/config/mcp_config.json" \
      "$target_home/.cursor/mcp.json" \
      "$target_home/.claude.json"
    do
      if [ -f "$cfg" ]; then
        if [ "$dry_run" -eq 1 ]; then
          tui_ok "[dry-run] ensure graphify MCP entry in $cfg ($gbin mcp)"
        else
          run_python - "$cfg" "$gbin" <<'PY'
import json, pathlib, sys
p = pathlib.Path(sys.argv[1])
gbin = sys.argv[2]
try:
    data = json.loads(p.read_text())
except Exception:
    sys.exit(0)
if isinstance(data, dict):
    servers = data.setdefault("mcpServers", {})
    if isinstance(servers, dict) and "graphify" not in servers:
        servers["graphify"] = {"command": gbin, "args": ["mcp"]}
        p.write_text(json.dumps(data, indent=2) + "\n")
PY
          tui_ok "Auto-configured graphify MCP in $cfg"
        fi
      fi
    done
  fi

  tui_ok "Graphify setup complete. Run 'graphify update .' inside any project to index it."
  return 0
}
