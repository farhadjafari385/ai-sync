#!/usr/bin/env python3
"""Cross-platform lossless atomic config merger, snapshot manager, and verifier
for ai-sync (Linux, macOS, Windows; Python >= 3.8 stdlib only).
"""
from __future__ import annotations

import argparse
import datetime
import json
import os
import pathlib
import plistlib
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from typing import Any

try:
    import tomllib  # Python 3.11+
except ImportError:  # pragma: no cover - Python 3.8-3.10 fallback
    tomllib = None  # type: ignore[assignment]


FENCE_START = "# >>> AI-CLI-T3-SETUP >>>"
FENCE_END = "# <<< AI-CLI-T3-SETUP <<<"
MANAGED_STAMP = ".ai-sync-managed"

FENCE_BLOCK = f"""{FENCE_START}
export AGY_CLI_AUTO_COMPACT_OVERRIDE=300K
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
{FENCE_END}"""

PROXY_ENV_KEYS = ("HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "no_proxy")
PLACEHOLDERS = (
    "__HOME__",
    "__HOME_WIN__",
    "__USER__",
    "__NODE_BIN__",
    "__CHROME_BIN__",
    "__DISPLAY__",
)


def eprint(msg: str) -> None:
    print(msg, file=sys.stderr)


def norm_os(raw: str | None) -> str:
    if not raw:
        if sys.platform.startswith("win"):
            return "windows"
        if sys.platform == "darwin":
            return "macos"
        return "linux"
    val = raw.strip().lower()
    if val in ("win", "win32", "windows", "msys", "mingw", "cygwin"):
        return "windows"
    if val in ("mac", "macos", "darwin", "osx"):
        return "macos"
    return "linux"


def to_win_path(p: str) -> str:
    cleaned = p.replace("/", "\\")
    if len(cleaned) > 3 and cleaned.endswith("\\"):
        cleaned = cleaned.rstrip("\\")
    return cleaned


def to_posix_path(p: str) -> str:
    cleaned = p.replace("\\", "/")
    if len(cleaned) > 1 and cleaned.endswith("/"):
        cleaned = cleaned.rstrip("/")
    return cleaned


def home_forms(home: str, os_name: str) -> tuple[str, str]:
    if os_name == "windows":
        h_win = to_win_path(home)
        h_pos = to_posix_path(home)
        return h_pos, h_win
    h_pos = to_posix_path(home)
    return h_pos, h_pos


def quote_posix_if_needed(path_str: str) -> str:
    if any(ch in path_str for ch in (" ", "\t", "'", '"', "$", "(", ")")):
        escaped = path_str.replace("\\", "\\\\").replace('"', '\\"')
        return f'"{escaped}"'
    return path_str


def atomic_write_text(dst: pathlib.Path, content: str, mode: int | None = None) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if mode is None and dst.exists() and not dst.is_symlink():
        try:
            mode = stat.S_IMODE(dst.stat().st_mode)
        except OSError:
            mode = None
    fd, tmp_name = tempfile.mkstemp(prefix=".ai-sync-", suffix=".tmp", dir=str(dst.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(content)
        if mode is not None:
            try:
                os.chmod(tmp_name, mode)
            except OSError:
                pass
        os.replace(tmp_name, str(dst))
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def atomic_write_json(dst: pathlib.Path, data: Any, mode: int | None = None) -> None:
    atomic_write_text(dst, json.dumps(data, indent=2) + "\n", mode=mode)


def load_json_object(path: pathlib.Path, label: str = "existing") -> dict[str, Any]:
    if not path.is_file():
        return {}
    try:
        raw = path.read_text(encoding="utf-8")
        data = json.loads(raw)
    except Exception as exc:
        eprint(
            f"ERROR: {label} {path} contains invalid JSON ({exc}); "
            "backup preserved, refusing to overwrite."
        )
        sys.exit(1)
    if not isinstance(data, dict):
        eprint(
            f"ERROR: {label} {path} is not a JSON object; "
            "backup preserved, refusing to overwrite."
        )
        sys.exit(1)
    return data


def snapshot_root(target_home: pathlib.Path) -> pathlib.Path:
    return target_home / ".ai-sync" / "snapshots"


def snapshot_init(args: argparse.Namespace) -> int:
    target_home = pathlib.Path(args.target_home)
    os_name = norm_os(args.os)
    if args.backup_dir:
        snap_dir = pathlib.Path(args.backup_dir)
    else:
        ts = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        snap_dir = snapshot_root(target_home) / ts
        suffix = 1
        while snap_dir.exists():
            snap_dir = snapshot_root(target_home) / f"{ts}-{suffix}"
            suffix += 1
    snap_dir.mkdir(parents=True, exist_ok=True)
    manifest = {
        "created_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "os": os_name,
        "target_home": str(target_home),
        "entries": [],
    }
    atomic_write_json(snap_dir / "manifest.json", manifest)
    print(str(snap_dir))
    return 0


def _rel_backup_path(target: pathlib.Path, target_home: pathlib.Path) -> str:
    try:
        rel = target.resolve(strict=False).relative_to(target_home.resolve(strict=False))
        return rel.as_posix()
    except Exception:
        s_t = str(target).replace("\\", "/")
        s_h = str(target_home).replace("\\", "/").rstrip("/") + "/"
        if s_t.startswith(s_h):
            return s_t[len(s_h):]
        return target.name


def record_snapshot_backup(
    snap_dir: pathlib.Path | None,
    target_home: pathlib.Path,
    dst: pathlib.Path,
) -> None:
    if not snap_dir:
        return
    manifest_path = snap_dir / "manifest.json"
    if not manifest_path.is_file():
        snap_dir.mkdir(parents=True, exist_ok=True)
        manifest: dict[str, Any] = {
            "created_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "os": norm_os(None),
            "target_home": str(target_home),
            "entries": [],
        }
    else:
        manifest = load_json_object(manifest_path, label="snapshot manifest")
        manifest.setdefault("entries", [])

    dst_key = str(dst)
    for entry in manifest["entries"]:
        if entry.get("target") == dst_key:
            return

    if dst.is_symlink():
        # Do not dereference symlinks into snapshots; record original link target if needed.
        manifest["entries"].append(
            {
                "target": dst_key,
                "existed": True,
                "is_symlink": True,
                "link_target": os.readlink(dst),
            }
        )
        atomic_write_json(manifest_path, manifest)
        return

    if dst.exists() and dst.is_file():
        rel = _rel_backup_path(dst, target_home)
        backup_dst = snap_dir / "files" / rel
        backup_dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(str(dst), str(backup_dst))
        manifest["entries"].append(
            {
                "target": dst_key,
                "backup_rel": f"files/{rel}",
                "existed": True,
                "is_symlink": False,
                "mode": stat.S_IMODE(dst.stat().st_mode),
            }
        )
    else:
        manifest["entries"].append(
            {
                "target": dst_key,
                "existed": False,
                "is_symlink": False,
            }
        )
    atomic_write_json(manifest_path, manifest)


def cmd_snapshot_backup(args: argparse.Namespace) -> int:
    record_snapshot_backup(
        pathlib.Path(args.snapshot),
        pathlib.Path(args.target_home),
        pathlib.Path(args.path),
    )
    return 0


def _list_snapshot_dirs(target_home: pathlib.Path) -> list[pathlib.Path]:
    root = snapshot_root(target_home)
    if not root.is_dir():
        return []
    snaps = [p for p in root.iterdir() if p.is_dir() and (p / "manifest.json").is_file()]
    snaps.sort(key=lambda p: p.name, reverse=True)
    return snaps


def cmd_snapshot_list(args: argparse.Namespace) -> int:
    target_home = pathlib.Path(args.target_home)
    snaps = _list_snapshot_dirs(target_home)
    if args.json:
        rows = []
        for s in snaps:
            try:
                m = json.loads((s / "manifest.json").read_text(encoding="utf-8"))
            except Exception:
                continue
            entries = m.get("entries", [])
            rows.append(
                {
                    "id": s.name,
                    "path": str(s),
                    "created_at": m.get("created_at", ""),
                    "os": m.get("os", ""),
                    "files": sum(1 for e in entries if e.get("existed")),
                    "total_entries": len(entries),
                }
            )
        print(json.dumps(rows, indent=2))
        return 0
    if not snaps:
        print("No snapshots found.")
        return 0
    for s in snaps:
        try:
            m = json.loads((s / "manifest.json").read_text(encoding="utf-8"))
        except Exception:
            print(f"{s.name}  (unreadable manifest)")
            continue
        entries = m.get("entries", [])
        restorable = sum(1 for e in entries if e.get("existed"))
        print(
            f"{s.name}  created={m.get('created_at', 'unknown')}  "
            f"os={m.get('os', '?')}  restorable={restorable}"
        )
    return 0


def cmd_rollback(args: argparse.Namespace) -> int:
    target_home = pathlib.Path(args.target_home)
    snap_arg = args.snapshot or "latest"
    snap_dir: pathlib.Path | None = None
    if snap_arg == "latest":
        snaps = _list_snapshot_dirs(target_home)
        if not snaps:
            eprint(f"ERROR: no snapshots found under {snapshot_root(target_home)}")
            return 1
        snap_dir = snaps[0]
    else:
        cand = pathlib.Path(snap_arg)
        if cand.is_dir() and (cand / "manifest.json").is_file():
            snap_dir = cand
        else:
            cand2 = snapshot_root(target_home) / snap_arg
            if cand2.is_dir() and (cand2 / "manifest.json").is_file():
                snap_dir = cand2
    if not snap_dir:
        eprint(f"ERROR: snapshot not found: {snap_arg}")
        return 1

    manifest = load_json_object(snap_dir / "manifest.json", label="snapshot manifest")
    entries = manifest.get("entries", [])
    restored = 0
    skipped = 0
    for entry in entries:
        target = pathlib.Path(entry["target"])
        if not entry.get("existed"):
            skipped += 1
            if args.dry_run:
                print(f"[dry-run] keep/note newly created: {target}")
            continue
        if entry.get("is_symlink"):
            link_target = entry.get("link_target", "")
            if args.dry_run:
                print(f"[dry-run] restore symlink {target} -> {link_target}")
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                if target.exists() or target.is_symlink():
                    target.unlink()
                os.symlink(link_target, target)
            restored += 1
            continue
        backup_rel = entry.get("backup_rel")
        if not backup_rel:
            skipped += 1
            continue
        src = snap_dir / backup_rel
        if not src.is_file():
            eprint(f"WARN: missing backup file in snapshot: {src}")
            skipped += 1
            continue
        if args.dry_run:
            print(f"[dry-run] restore {target} <- {src}")
        else:
            content = src.read_text(encoding="utf-8")
            atomic_write_text(target, content, mode=entry.get("mode"))
        restored += 1
    print(f"Rollback snapshot={snap_dir.name} restored={restored} skipped={skipped}")
    return 0


def expand_string(
    text: str,
    os_name: str,
    home: str,
    user: str,
    node_bin: str,
    chrome_bin: str,
    display: str,
) -> str:
    h_pos, h_win = home_forms(home, os_name)
    out = text
    out = out.replace("__NODE_BIN__", node_bin)
    out = out.replace("__CHROME_BIN__", chrome_bin)
    out = out.replace("__DISPLAY__", display)
    # Fix bundled Windows paths containing \home\__USER__ before generic __USER__
    if os_name == "windows":
        out = out.replace(r"\\home\\__USER__", h_win.replace("\\", "\\\\"))
        out = out.replace(r"\home\__USER__", h_win)
    else:
        out = out.replace(r"\\home\\__USER__", r"\\home\\" + user)
        out = out.replace(r"\home\__USER__", r"\home" + "\\" + user)
    out = out.replace("__HOME_WIN__", h_win)
    out = out.replace("__USER__", user)
    out = out.replace("__HOME__", h_pos)
    return out


def expand_obj(
    obj: Any,
    os_name: str,
    home: str,
    user: str,
    node_bin: str,
    chrome_bin: str,
    display: str,
) -> Any:
    if isinstance(obj, str):
        return expand_string(obj, os_name, home, user, node_bin, chrome_bin, display)
    if isinstance(obj, list):
        return [
            expand_obj(v, os_name, home, user, node_bin, chrome_bin, display) for v in obj
        ]
    if isinstance(obj, dict):
        return {
            k: expand_obj(v, os_name, home, user, node_bin, chrome_bin, display)
            for k, v in obj.items()
        }
    return obj


def _join_os_path(os_name: str, base: str, *parts: str) -> str:
    if os_name == "windows":
        clean = [to_win_path(base)]
        for p in parts:
            clean.append(p.replace("/", "\\").strip("\\"))
        return "\\".join(clean)
    clean = [to_posix_path(base)]
    for p in parts:
        clean.append(p.replace("\\", "/").strip("/"))
    return "/".join(clean)


def rewrite_hook_command(
    cmd: str,
    os_name: str,
    home: str,
) -> str:
    h_pos, h_win = home_forms(home, os_name)
    if os_name == "windows":
        # 1. [ ! -f '<path>/impeccable' ] || '<path>/impeccable' hook
        m_imp = re.match(
            r"^\[\s*!\s*-f\s*'([^']+/impeccable)'\s*\]\s*\|\|\s*'[^']+/impeccable'\s+hook\s*$",
            cmd.strip(),
        )
        if m_imp:
            win_imp = to_win_path(m_imp.group(1)) + ".cmd"
            return f'cmd /c if exist "{win_imp}" "{win_imp}" hook'

        # 2. sync-all-providers.sh [--json]
        if "sync-all-providers.sh" in cmd:
            script_win = _join_os_path("windows", h_win, ".config", "prod-gate", "sync-all-providers.mjs")
            suffix = " --json" if "--json" in cmd else ""
            return f'node "{script_win}"{suffix}'

        # 3. graphify-mcp-launcher.sh
        if "graphify-mcp-launcher.sh" in cmd:
            script_win = _join_os_path("windows", h_win, ".config", "graphify-gate", "graphify-mcp-launcher.mjs")
            return f'node "{script_win}"'

        # 4. node <path> [args...] (handles spaces inside HOME path)
        stripped = cmd.strip()
        for prefix in (h_pos, h_win):
            if prefix and stripped.startswith(f"node {prefix}"):
                after_node = stripped[5:]
                rest_part = after_node[len(prefix):]
                m_tail = re.match(r"^([^\s]*)(.*)$", rest_part)
                if m_tail:
                    script_win = to_win_path(prefix + m_tail.group(1))
                    return f'node "{script_win}"{m_tail.group(2)}'
        m_node = re.match(r"^node\s+(\S+)(.*)$", stripped)
        if m_node and (m_node.group(1).startswith(h_pos) or m_node.group(1).startswith(h_win)):
            script_win = to_win_path(m_node.group(1))
            rest = m_node.group(2)
            return f'node "{script_win}"{rest}'
        return cmd

    # POSIX (Linux / macOS): quote home paths if they contain whitespace
    if " " in h_pos:
        stripped = cmd.strip()
        if stripped.startswith(h_pos):
            rest_part = stripped[len(h_pos):]
            m_tail = re.match(r"^([^\s]*)(.*)$", rest_part)
            if m_tail:
                q = quote_posix_if_needed(h_pos + m_tail.group(1))
                return f"{q}{m_tail.group(2)}"
        if stripped.startswith(f"node {h_pos}"):
            after_node = stripped[5:]
            rest_part = after_node[len(h_pos):]
            m_tail = re.match(r"^([^\s]*)(.*)$", rest_part)
            if m_tail:
                return f"node {quote_posix_if_needed(h_pos + m_tail.group(1))}{m_tail.group(2)}"
    return cmd


def rewrite_hooks_tree(obj: Any, os_name: str, home: str) -> Any:
    if isinstance(obj, list):
        return [rewrite_hooks_tree(v, os_name, home) for v in obj]
    if isinstance(obj, dict):
        out: dict[str, Any] = {}
        for k, v in obj.items():
            if k == "command" and isinstance(v, str):
                out[k] = rewrite_hook_command(v, os_name, home)
            else:
                out[k] = rewrite_hooks_tree(v, os_name, home)
        if os_name == "windows" and isinstance(out.get("commandWindows"), str):
            out["command"] = out["commandWindows"]
        return out
    return obj


def _human_browser_env(os_name: str, chrome_bin: str, display: str) -> dict[str, str]:
    env: dict[str, str] = {}
    if os_name == "linux":
        env["DISPLAY"] = display
    env["HUMAN_BROWSER_MODE"] = "headed"
    env["HUMAN_BROWSER_SPEED"] = "natural"
    env["HUMAN_BROWSER_SHOW_CURSOR"] = "true"
    env["HUMAN_BROWSER_CHROME_PATH"] = chrome_bin
    return env


def _graphify_mcp_spec(os_name: str, home: str, node_bin: str) -> tuple[str, list[str]]:
    if os_name == "windows":
        launcher = _join_os_path("windows", home, ".config", "graphify-gate", "graphify-mcp-launcher.mjs")
        return node_bin, [launcher]
    launcher = _join_os_path(os_name, home, ".config", "graphify-gate", "graphify-mcp-launcher.sh")
    return launcher, []


def _hb_server_path(os_name: str, home: str) -> str:
    return _join_os_path(os_name, home, ".local", "share", "human-browser-mcp", "src", "server.mjs")


def cmd_expand(args: argparse.Namespace) -> int:
    src = pathlib.Path(args.src)
    dst = pathlib.Path(args.dst)
    os_name = norm_os(args.os)
    if not src.is_file():
        eprint(f"ERROR: missing template file: {src}")
        return 1
    if args.snapshot:
        record_snapshot_backup(pathlib.Path(args.snapshot), pathlib.Path(args.target_home or args.home), dst)
    mode = stat.S_IMODE(src.stat().st_mode)
    if src.suffix.lower() == ".json":
        data = json.loads(src.read_text(encoding="utf-8"))
        expanded = expand_obj(
            data, os_name, args.home, args.user, args.node_bin, args.chrome_bin, args.display
        )
        atomic_write_json(dst, expanded, mode=mode)
    else:
        text = src.read_text(encoding="utf-8")
        expanded_text = expand_string(
            text, os_name, args.home, args.user, args.node_bin, args.chrome_bin, args.display
        )
        atomic_write_text(dst, expanded_text, mode=mode)
    return 0


def cmd_merge_json(args: argparse.Namespace) -> int:
    profile = args.profile
    dst = pathlib.Path(args.dst)
    os_name = norm_os(args.os)
    target_home = pathlib.Path(args.target_home or args.home)
    snap = pathlib.Path(args.snapshot) if args.snapshot else None

    existing = load_json_object(dst)
    record_snapshot_backup(snap, target_home, dst)

    tmpl: dict[str, Any] = {}
    if args.src:
        src = pathlib.Path(args.src)
        if not src.is_file():
            eprint(f"ERROR: missing template file: {src}")
            return 1
        raw_tmpl = json.loads(src.read_text(encoding="utf-8"))
        tmpl = expand_obj(
            raw_tmpl, os_name, args.home, args.user, args.node_bin, args.chrome_bin, args.display
        )

    if profile == "claude-settings":
        if not args.keep_proxy and isinstance(tmpl.get("env"), dict):
            for pk in PROXY_ENV_KEYS:
                tmpl["env"].pop(pk, None)
        merged = dict(existing)
        for k, v in tmpl.items():
            if k == "hooks":
                merged["hooks"] = rewrite_hooks_tree(v, os_name, args.home)
            elif k == "env" and isinstance(v, dict):
                env_out = dict(merged.get("env") or {})
                env_out.update(v)
                if not args.keep_proxy:
                    for pk in PROXY_ENV_KEYS:
                        env_out.pop(pk, None)
                merged["env"] = env_out
            elif k == "autoMemoryEnabled":
                merged["autoMemoryEnabled"] = v
            elif k not in merged:
                merged[k] = v
        atomic_write_json(dst, merged)
        return 0

    if profile == "claude-json":
        merged = dict(existing)
        mcp = merged.setdefault("mcpServers", {})
        if not isinstance(mcp, dict):
            eprint(f"ERROR: {dst} mcpServers is not a JSON object; refusing to overwrite.")
            return 1
        mcp["human-browser"] = {
            "type": "stdio",
            "command": args.node_bin,
            "args": [_hb_server_path(os_name, args.home)],
            "env": _human_browser_env(os_name, args.chrome_bin, args.display),
        }
        g_cmd, g_args = _graphify_mcp_spec(os_name, args.home, args.node_bin)
        mcp["graphify"] = {
            "type": "stdio",
            "command": g_cmd,
            "args": g_args,
            "env": {},
        }
        atomic_write_json(dst, merged)
        return 0

    if profile == "gemini-mcp":
        merged = dict(existing)
        mcp = merged.setdefault("mcpServers", {})
        if not isinstance(mcp, dict):
            eprint(f"ERROR: {dst} mcpServers is not a JSON object; refusing to overwrite.")
            return 1
        mcp["human-browser"] = {
            "command": args.node_bin,
            "args": [_hb_server_path(os_name, args.home)],
            "env": _human_browser_env(os_name, args.chrome_bin, args.display),
        }
        g_cmd, g_args = _graphify_mcp_spec(os_name, args.home, args.node_bin)
        mcp["graphify"] = {
            "command": g_cmd,
            "args": g_args,
        }
        atomic_write_json(dst, merged)
        return 0

    if profile == "gemini-settings":
        merged = dict(existing)
        model_cfg = merged.setdefault("model", {})
        if isinstance(model_cfg, dict):
            model_cfg["compressionThreshold"] = 0.3
        mcp = merged.setdefault("mcpServers", {})
        if not isinstance(mcp, dict):
            eprint(f"ERROR: {dst} mcpServers is not a JSON object; refusing to overwrite.")
            return 1
        g_cmd, g_args = _graphify_mcp_spec(os_name, args.home, args.node_bin)
        mcp["graphify"] = {
            "command": g_cmd,
            "args": g_args,
        }
        tmpl_hooks = rewrite_hooks_tree(tmpl.get("hooks") or {}, os_name, args.home)
        if isinstance(tmpl_hooks, dict):
            hooks_out = merged.setdefault("hooks", {})
            if isinstance(hooks_out, dict):
                for event_name, event_items in tmpl_hooks.items():
                    cur_list = list(hooks_out.get(event_name) or [])
                    seen_cmds = set()
                    for entry in cur_list:
                        if isinstance(entry, dict):
                            for h in entry.get("hooks") or []:
                                if isinstance(h, dict) and isinstance(h.get("command"), str):
                                    seen_cmds.add(h["command"])
                    for new_entry in event_items or []:
                        new_cmds = [
                            h.get("command")
                            for h in (new_entry.get("hooks") or [])
                            if isinstance(h, dict) and isinstance(h.get("command"), str)
                        ]
                        if not new_cmds or any(c not in seen_cmds for c in new_cmds):
                            cur_list.append(new_entry)
                            seen_cmds.update(new_cmds)
                    hooks_out[event_name] = cur_list
        atomic_write_json(dst, merged)
        return 0

    if profile == "cursor-mcp":
        merged = dict(existing)
        mcp = merged.setdefault("mcpServers", {})
        if not isinstance(mcp, dict):
            eprint(f"ERROR: {dst} mcpServers is not a JSON object; refusing to overwrite.")
            return 1
        g_cmd, g_args = _graphify_mcp_spec(os_name, args.home, args.node_bin)
        mcp["graphify"] = {
            "command": g_cmd,
            "args": g_args,
        }
        atomic_write_json(dst, merged)
        return 0

    if profile == "opencode":
        merged = dict(existing)
        if "$schema" not in merged:
            merged["$schema"] = tmpl.get("$schema", "https://opencode.ai")
        mcp_root = merged.setdefault("mcp", {})
        if not isinstance(mcp_root, dict):
            eprint(f"ERROR: {dst} mcp is not a JSON object; refusing to overwrite.")
            return 1
        servers = mcp_root.setdefault("servers", {})
        if not isinstance(servers, dict):
            eprint(f"ERROR: {dst} mcp.servers is not a JSON object; refusing to overwrite.")
            return 1
        servers["human-browser"] = {
            "type": "local",
            "command": [args.node_bin, _hb_server_path(os_name, args.home)],
            "environment": _human_browser_env(os_name, args.chrome_bin, args.display),
        }
        g_cmd, g_args = _graphify_mcp_spec(os_name, args.home, args.node_bin)
        servers["graphify"] = {
            "type": "local",
            "command": [g_cmd, *g_args],
        }
        atomic_write_json(dst, merged)
        return 0

    if profile == "t3-settings":
        merged = dict(existing)
        merged["idleCompaction"] = "onReturn"
        providers = merged.get("providerInstances")
        if isinstance(providers, dict):
            for _pname, pdata in providers.items():
                if isinstance(pdata, dict) and pdata.get("driver") == "claudeAgent":
                    pcfg = pdata.setdefault("config", {})
                    if isinstance(pcfg, dict):
                        pcfg["autoCompactWindow"] = "300000"
        mcp = merged.setdefault("mcpServers", {})
        if not isinstance(mcp, dict):
            eprint(f"ERROR: {dst} mcpServers is not a JSON object; refusing to overwrite.")
            return 1
        hb_env = []
        if os_name == "linux":
            hb_env.append({"name": "DISPLAY", "value": args.display, "sensitive": False})
        hb_env.extend(
            [
                {"name": "HUMAN_BROWSER_CHROME_PATH", "value": args.chrome_bin, "sensitive": False},
                {"name": "HUMAN_BROWSER_MODE", "value": "headed", "sensitive": False},
                {"name": "HUMAN_BROWSER_SHOW_CURSOR", "value": "true", "sensitive": False},
                {"name": "HUMAN_BROWSER_SPEED", "value": "natural", "sensitive": False},
            ]
        )
        mcp["human-browser"] = {
            "enabled": True,
            "transport": {
                "type": "stdio",
                "command": args.node_bin,
                "args": [_hb_server_path(os_name, args.home)],
                "env": hb_env,
            },
        }
        g_cmd, g_args = _graphify_mcp_spec(os_name, args.home, args.node_bin)
        mcp["graphify"] = {
            "enabled": True,
            "transport": {
                "type": "stdio",
                "command": g_cmd,
                "args": g_args,
                "env": [],
            },
        }
        atomic_write_json(dst, merged)
        return 0

    if profile == "vscode-settings":
        merged = dict(existing)
        for k, v in tmpl.items():
            if k not in merged:
                merged[k] = v
        atomic_write_json(dst, merged)
        return 0

    if profile == "hooks-file":
        rewritten = rewrite_hooks_tree(tmpl, os_name, args.home)
        atomic_write_json(dst, rewritten)
        return 0

    eprint(f"ERROR: unknown merge-json profile: {profile}")
    return 2


# --- Section-preserving TOML merger for ~/.codex/config.toml ---

def _toml_quote(val: str) -> str:
    return '"' + val.replace("\\", "\\\\").replace('"', '\\"') + '"'


_SECTION_RX = re.compile(r"^\s*\[([^\[\]]+)\]\s*(?:#.*)?$")
_KEY_RX = re.compile(r"^\s*([A-Za-z0-9_.-]+)\s*=")


def _parse_toml_sections(text: str) -> tuple[list[str], list[tuple[str, list[str]]]]:
    preamble: list[str] = []
    sections: list[tuple[str, list[str]]] = []
    cur_name: str | None = None
    cur_lines: list[str] = []
    for line in text.splitlines():
        m = _SECTION_RX.match(line)
        if m:
            if cur_name is None:
                pass
            else:
                sections.append((cur_name, cur_lines))
            cur_name = m.group(1).strip()
            cur_lines = [line]
        else:
            if cur_name is None:
                preamble.append(line)
            else:
                cur_lines.append(line)
    if cur_name is not None:
        sections.append((cur_name, cur_lines))
    return preamble, sections


def _trim_trailing_blank(lines: list[str]) -> list[str]:
    out = list(lines)
    while out and out[-1].strip() == "":
        out.pop()
    return out


def _upsert_keys_in_section(lines: list[str], defaults: list[tuple[str, str]]) -> list[str]:
    existing_keys = set()
    for line in lines[1:]:
        m = _KEY_RX.match(line)
        if m:
            existing_keys.add(m.group(1))
    out = _trim_trailing_blank(lines)
    for k, raw_val in defaults:
        if k not in existing_keys:
            out.append(f"{k} = {raw_val}")
    return out


def _validate_toml(text: str, dst: pathlib.Path) -> None:
    if tomllib is not None:
        try:
            tomllib.loads(text)
        except Exception as exc:
            eprint(f"ERROR: generated TOML for {dst} is invalid ({exc}); refusing to write.")
            sys.exit(1)
    else:
        for idx, line in enumerate(text.splitlines(), start=1):
            stripped = line.strip()
            if stripped.startswith("[") and not stripped.endswith("]"):
                eprint(f"ERROR: invalid TOML header line {idx} for {dst}; refusing to write.")
                sys.exit(1)


def cmd_merge_toml(args: argparse.Namespace) -> int:
    dst = pathlib.Path(args.dst)
    os_name = norm_os(args.os)
    target_home = pathlib.Path(args.target_home or args.home)
    snap = pathlib.Path(args.snapshot) if args.snapshot else None

    existing_text = ""
    if dst.is_file():
        existing_text = dst.read_text(encoding="utf-8")
        if tomllib is not None:
            try:
                tomllib.loads(existing_text)
            except Exception as exc:
                eprint(
                    f"ERROR: existing {dst} contains invalid TOML ({exc}); "
                    "backup preserved, refusing to overwrite."
                )
                return 1
    record_snapshot_backup(snap, target_home, dst)

    preamble, sections = _parse_toml_sections(existing_text)

    # Top-level defaults (never clobber user-modified keys, except managed auto-compact limit)
    top_defaults = [
        ("model", '"gpt-6.2-sol"'),
        ("model_reasoning_effort", '"medium"'),
        ("model_context_window", "1_050_000"),
    ]
    managed_top = {
        "model_auto_compact_token_limit": "300_000",
    }
    existing_top = set()
    updated_preamble: list[str] = []
    for line in preamble:
        m = _KEY_RX.match(line)
        if m:
            key = m.group(1)
            existing_top.add(key)
            if key in managed_top:
                updated_preamble.append(f"{key} = {managed_top[key]}")
                continue
        updated_preamble.append(line)
    preamble = _trim_trailing_blank(updated_preamble)
    for k, raw_val in top_defaults:
        if k not in existing_top:
            preamble.append(f"{k} = {raw_val}")
    for k, raw_val in managed_top.items():
        if k not in existing_top:
            preamble.append(f"{k} = {raw_val}")

    sec_map: dict[str, int] = {name: i for i, (name, _) in enumerate(sections)}

    def set_section(name: str, body: list[str]) -> None:
        full = [f"[{name}]", *body]
        if name in sec_map:
            sections[sec_map[name]] = (name, full)
        else:
            sec_map[name] = len(sections)
            sections.append((name, full))

    def ensure_section_defaults(name: str, defaults: list[tuple[str, str]]) -> None:
        if name in sec_map:
            _, cur = sections[sec_map[name]]
            sections[sec_map[name]] = (name, _upsert_keys_in_section(cur, defaults))
        else:
            body = [f"{k} = {v}" for k, v in defaults]
            set_section(name, body)

    ensure_section_defaults("desktop", [("migratedFollowUpQueueToSteer", "true")])

    if os_name == "linux" and os.path.isfile("/usr/lib/chatgpt/resources/cua_node/bin/node_repl"):
        h_pos, _ = home_forms(args.home, os_name)
        set_section(
            "mcp_servers.node_repl",
            [
                "args = []",
                'command = "/usr/lib/chatgpt/resources/cua_node/bin/node_repl"',
                'env_vars = ["BROWSER_USE_ACCESS_EXECUTOR_ID", "BROWSER_USE_ACCESS_PIPE_PATH", "BROWSER_USE_ACCESS_VERIFYING_IDENTITY"]',
                "startup_timeout_sec = 120",
            ],
        )
        set_section(
            "mcp_servers.node_repl.env",
            [
                'NODE_REPL_NATIVE_PIPE_CONNECT_TIMEOUT_MS = "1000"',
                'NODE_REPL_NODE_MODULE_DIRS = "/usr/lib/chatgpt/resources/cua_node/lib/node_modules"',
                'NODE_REPL_NODE_PATH = "/usr/lib/chatgpt/resources/cua_node/bin/node"',
                f'NODE_REPL_TRUSTED_CODE_PATHS = {_toml_quote(h_pos + "/.codex:/usr/lib/chatgpt/resources/cua_node/lib/node_modules")}',
                f'CODEX_HOME = {_toml_quote(h_pos + "/.codex")}',
                'BROWSER_USE_AVAILABLE_BACKENDS = "chrome,iab,mcpapps"',
                'BROWSER_USE_TINYSKY_ENABLED = "1"',
                'CODEX_CLI_PATH = "/usr/lib/chatgpt/resources/codex"',
                'NODE_REPL_LAZY_TRUSTED_WORKER = "0"',
            ],
        )

    set_section(
        "mcp_servers.human-browser",
        [
            f"command = {_toml_quote(args.node_bin)}",
            f"args = [{_toml_quote(_hb_server_path(os_name, args.home))}]",
        ],
    )
    hb_env_lines = []
    if os_name == "linux":
        hb_env_lines.append(f"DISPLAY = {_toml_quote(args.display)}")
    hb_env_lines.extend(
        [
            f"HUMAN_BROWSER_CHROME_PATH = {_toml_quote(args.chrome_bin)}",
            'HUMAN_BROWSER_MODE = "headed"',
            'HUMAN_BROWSER_SHOW_CURSOR = "true"',
            'HUMAN_BROWSER_SPEED = "natural"',
        ]
    )
    set_section("mcp_servers.human-browser.env", hb_env_lines)

    g_cmd, g_args = _graphify_mcp_spec(os_name, args.home, args.node_bin)
    g_args_toml = ", ".join(_toml_quote(a) for a in g_args)
    set_section(
        "mcp_servers.graphify",
        [
            f"command = {_toml_quote(g_cmd)}",
            f"args = [{g_args_toml}]",
        ],
    )

    ensure_section_defaults("model_providers", [])
    ensure_section_defaults("agents", [])
    ensure_section_defaults("tui", [("screen_reader_detection_done", "true")])
    ensure_section_defaults("features", [("memories", "false")])

    blocks: list[str] = []
    if preamble:
        blocks.append("\n".join(preamble))
    for _, lines in sections:
        trimmed = _trim_trailing_blank(lines)
        if trimmed:
            blocks.append("\n".join(trimmed))
    output = "\n\n".join(blocks) + "\n"
    _validate_toml(output, dst)
    atomic_write_text(dst, output)
    return 0


def cmd_upsert_fenced(args: argparse.Namespace) -> int:
    dst = pathlib.Path(args.file)
    target_home = pathlib.Path(args.target_home) if args.target_home else dst.parent
    snap = pathlib.Path(args.snapshot) if args.snapshot else None
    record_snapshot_backup(snap, target_home, dst)
    text = dst.read_text(encoding="utf-8") if dst.is_file() else ""
    pat = re.compile(re.escape(FENCE_START) + r".*?" + re.escape(FENCE_END), re.DOTALL)
    if pat.search(text):
        new_text = pat.sub(FENCE_BLOCK, text, count=1)
    else:
        if not text:
            sep = ""
        elif text.endswith("\n\n"):
            sep = ""
        elif text.endswith("\n"):
            sep = "\n"
        else:
            sep = "\n\n"
        new_text = text + sep + FENCE_BLOCK + "\n"
    atomic_write_text(dst, new_text)
    return 0


def _is_managed_copy(path: pathlib.Path) -> bool:
    if path.is_dir():
        return (path / MANAGED_STAMP).is_file()
    return False


def cmd_link_or_copy(args: argparse.Namespace) -> int:
    src = pathlib.Path(args.src)
    dst = pathlib.Path(args.dst)
    if not src.exists():
        return 0
    # Never clobber a real non-managed directory/file
    if dst.exists() and not dst.is_symlink() and not _is_managed_copy(dst):
        return 0
    dst.parent.mkdir(parents=True, exist_ok=True)
    # Remove existing symlink or previously managed copy before recreating
    if dst.is_symlink() or dst.is_file():
        dst.unlink()
    elif _is_managed_copy(dst):
        shutil.rmtree(dst)
    try:
        os.symlink(str(src), str(dst), target_is_directory=src.is_dir())
        return 0
    except OSError:
        pass
    # Windows junction fallback for directories
    if sys.platform.startswith("win") and src.is_dir():
        res = subprocess.run(
            ["cmd", "/c", "mklink", "/J", str(dst), str(src)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if res.returncode == 0:
            return 0
    # Final fallback: copy with managed stamp so future syncs know it is updatable
    if src.is_dir():
        shutil.copytree(str(src), str(dst))
        (dst / MANAGED_STAMP).write_text("managed-by-ai-sync\n", encoding="utf-8")
    else:
        shutil.copy2(str(src), str(dst))
    return 0


def cmd_write_launchd(args: argparse.Namespace) -> int:
    target_home = pathlib.Path(args.target_home)
    agents_dir = target_home / "Library" / "LaunchAgents"
    agents_dir.mkdir(parents=True, exist_ok=True)
    logs_dir = target_home / "Library" / "Logs" / "ai-sync"
    logs_dir.mkdir(parents=True, exist_ok=True)

    sync_plist = {
        "Label": "com.ai-sync.prod-gate-sync",
        "ProgramArguments": [
            str(target_home / ".config" / "prod-gate" / "sync-all-providers.sh"),
        ],
        "WatchPaths": [
            str(target_home / ".t3" / "userdata" / "providers" / "antigravity"),
        ],
        "StandardOutPath": str(logs_dir / "prod-gate-sync.out.log"),
        "StandardErrorPath": str(logs_dir / "prod-gate-sync.err.log"),
    }
    graph_plist = {
        "Label": "com.ai-sync.graphify-refresh",
        "ProgramArguments": [
            str(target_home / ".local" / "bin" / "graphify-sync-all"),
        ],
        "EnvironmentVariables": {
            "PATH": f"{target_home}/.local/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin",
            "PYTHONHASHSEED": "0",
        },
        "StartInterval": 3600,
        "StandardOutPath": str(logs_dir / "graphify-refresh.out.log"),
        "StandardErrorPath": str(logs_dir / "graphify-refresh.err.log"),
    }

    p1 = agents_dir / "com.ai-sync.prod-gate-sync.plist"
    p2 = agents_dir / "com.ai-sync.graphify-refresh.plist"
    atomic_write_text(p1, plistlib.dumps(sync_plist).decode("utf-8"))
    atomic_write_text(p2, plistlib.dumps(graph_plist).decode("utf-8"))
    print(f"Wrote {p1}")
    print(f"Wrote {p2}")
    return 0


def cmd_verify_configs(args: argparse.Namespace) -> int:
    home = pathlib.Path(args.target_home)
    json_files = [
        ".claude/settings.json",
        ".claude.json",
        ".codex/hooks.json",
        ".gemini/config/hooks.json",
        ".gemini/config/mcp_config.json",
        ".gemini/settings.json",
        ".cursor/hooks.json",
        ".cursor/mcp.json",
        ".cursor/cli-config.json",
        ".config/opencode/opencode.json",
        ".t3/userdata/keybindings.json",
        ".t3/userdata/settings.json",
    ]
    optional_json = [
        ".claude_own/settings.json",
        ".claude/plugins/installed_plugins.json",
        ".claude/plugins/known_marketplaces.json",
    ]
    errors: list[str] = []
    parsed = 0
    for rel in json_files:
        p = home / rel
        if not p.is_file():
            errors.append(f"missing:{rel}")
            continue
        try:
            json.loads(p.read_text(encoding="utf-8"))
            parsed += 1
        except Exception as exc:
            errors.append(f"bad-json:{rel}:{exc}")

    for rel in optional_json:
        p = home / rel
        if p.is_file():
            try:
                json.loads(p.read_text(encoding="utf-8"))
                parsed += 1
            except Exception as exc:
                errors.append(f"bad-json:{rel}:{exc}")

    if args.vscode_settings:
        vp = pathlib.Path(args.vscode_settings)
        if vp.is_file():
            try:
                json.loads(vp.read_text(encoding="utf-8"))
                parsed += 1
            except Exception as exc:
                errors.append(f"bad-json:vscode:{exc}")

    toml_p = home / ".codex" / "config.toml"
    if not toml_p.is_file():
        errors.append("missing:.codex/config.toml")
    else:
        raw_toml = toml_p.read_text(encoding="utf-8")
        if tomllib is not None:
            try:
                tomllib.loads(raw_toml)
                parsed += 1
            except Exception as exc:
                errors.append(f"bad-toml:.codex/config.toml:{exc}")
        else:
            # Basic syntax check for Python < 3.11
            bad_lines = [
                i
                for i, ln in enumerate(raw_toml.splitlines(), start=1)
                if ln.strip().startswith("[") and not ln.strip().endswith("]")
            ]
            if bad_lines:
                errors.append(f"bad-toml:.codex/config.toml:lines={bad_lines}")
            else:
                parsed += 1

    if errors:
        print("ERR " + "; ".join(errors))
        return 1
    print(f"OK parsed={parsed}")
    return 0


def cmd_verify_leaks(args: argparse.Namespace) -> int:
    home = pathlib.Path(args.target_home)
    host_node = args.host_node or ""
    os_name = norm_os(args.os)
    targets = [
        ".claude/settings.json",
        ".claude_own/settings.json",
        ".claude.json",
        ".claude/plugins/installed_plugins.json",
        ".claude/plugins/known_marketplaces.json",
        ".codex/hooks.json",
        ".codex/config.toml",
        ".gemini/config/hooks.json",
        ".gemini/config/mcp_config.json",
        ".gemini/settings.json",
        ".cursor/hooks.json",
        ".cursor/mcp.json",
        ".config/opencode/opencode.json",
        ".t3/userdata/settings.json",
        ".config/prod-gate/sync-all-providers.sh",
        ".config/prod-gate/sync-all-providers.mjs",
        ".config/prod-gate/prod-gate.mjs",
        ".config/ui-gate/ui-gate.mjs",
        ".config/ui-gate/visual-check.mjs",
        ".config/ui-gate/impeccable-bridge.mjs",
        ".config/ui-gate/ui-audit.mjs",
        ".config/ui-gate/ui-init.mjs",
        ".config/opencode/plugins/ui-gate.js",
        ".config/ui-gate/git-hooks/pre-commit",
        ".config/ui-gate/git-hooks/pre-push",
        ".config/ui-gate/git-hooks/post-commit",
        ".config/ui-gate/git-hooks/post-checkout",
        ".config/ui-gate/git-hooks/post-merge",
        ".config/ui-gate/git-hooks/post-rewrite",
        ".config/graphify-gate/graphify-gate.mjs",
        ".config/graphify-gate/git-post-hook.sh",
        ".config/graphify-gate/graphify-mcp-launcher.sh",
        ".config/graphify-gate/graphify-mcp-launcher.mjs",
        ".config/graphify-gate/claude-own-graphify-refresh.sh",
        ".local/bin/graphify-sync-all",
        ".config/systemd/user/prod-gate-sync.path",
        ".config/systemd/user/prod-gate-sync.service",
        ".config/systemd/user/graphify-refresh.service",
        ".config/systemd/user/graphify-refresh.timer",
    ]
    home_rx = re.compile(r"/home/[A-Za-z0-9._-]+")
    mac_home_rx = re.compile(r"/Users/[A-Za-z0-9._-]+")
    win_home_rx = re.compile(r"\\home\\[A-Za-z0-9._-]+")
    win_users_rx = re.compile(r"[A-Za-z]:\\Users\\[A-Za-z0-9._ -]+")

    h_pos, h_win = home_forms(str(home), os_name)
    home_name = pathlib.PureWindowsPath(h_win).name if os_name == "windows" else home.name

    leaks: list[str] = []
    for rel in targets:
        p = home / rel
        if not p.is_file():
            continue
        text = p.read_text(encoding="utf-8", errors="ignore")
        in_self_test = False
        for idx, line in enumerate(text.splitlines(), start=1):
            if rel == ".config/prod-gate/prod-gate.mjs" and re.match(
                r"function\s+runSelfTest\s*\(", line
            ):
                in_self_test = True
            if rel == ".config/prod-gate/prod-gate.mjs" and in_self_test:
                continue
            for ph in PLACEHOLDERS:
                if ph in line:
                    leaks.append(f"{rel}:{idx}:placeholder:{ph}")
            scrubbed = line
            if host_node:
                scrubbed = scrubbed.replace(host_node, "")
                scrubbed = scrubbed.replace(host_node.replace("\\", "\\\\"), "")
            scrubbed = scrubbed.replace(h_win.replace("\\", "\\\\"), "")
            scrubbed = scrubbed.replace(h_win, "")
            scrubbed = scrubbed.replace(h_pos, "")
            scrubbed = scrubbed.replace(str(home), "")
            for m in home_rx.finditer(scrubbed):
                if m.group(0) != "/home/user":
                    leaks.append(f"{rel}:{idx}:{m.group(0)}")
            for m in mac_home_rx.finditer(scrubbed):
                if m.group(0) not in ("/Users/user", "/Users/Shared"):
                    leaks.append(f"{rel}:{idx}:{m.group(0)}")
            for m in win_home_rx.finditer(scrubbed):
                target_win = r"\home" + "\\" + home_name
                if m.group(0) != target_win and m.group(0) != r"\home\user":
                    leaks.append(f"{rel}:{idx}:{m.group(0)}")
            for m in win_users_rx.finditer(scrubbed):
                val = m.group(0).rstrip()
                if val.lower() not in ("c:\\users\\user", "c:\\users\\public"):
                    leaks.append(f"{rel}:{idx}:{val}")
    if leaks:
        print("LEAKS: " + ", ".join(leaks))
        return 1
    print("OK 0 leaks")
    return 0


def cmd_verify_symlinks(args: argparse.Namespace) -> int:
    home = pathlib.Path(args.target_home)
    roots = [
        home / ".claude",
        home / ".claude_own",
        home / ".codex",
        home / ".gemini",
        home / ".cursor",
        home / ".config" / "opencode",
        home / ".openclaw",
        home / ".t3" / "userdata" / "providers" / "antigravity",
    ]
    broken: list[str] = []
    for root in roots:
        if not root.is_dir():
            continue
        for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
            dp = pathlib.Path(dirpath)
            for name in list(dirnames) + list(filenames):
                if name.endswith(".sock"):
                    continue
                cand = dp / name
                if cand.is_symlink() and not cand.exists():
                    broken.append(str(cand))
    if broken:
        print("BROKEN: " + " ".join(broken[:25]))
        return 1
    print("OK 0 broken symlinks")
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="ai-sync atomic cross-platform merger")
    sub = p.add_subparsers(dest="cmd", required=True)

    s_init = sub.add_parser("snapshot-init")
    s_init.add_argument("--target-home", required=True)
    s_init.add_argument("--backup-dir", default="")
    s_init.add_argument("--os", default="")

    s_bak = sub.add_parser("snapshot-backup")
    s_bak.add_argument("--snapshot", required=True)
    s_bak.add_argument("--target-home", required=True)
    s_bak.add_argument("--path", required=True)

    s_lst = sub.add_parser("snapshot-list")
    s_lst.add_argument("--target-home", required=True)
    s_lst.add_argument("--json", action="store_true")

    s_rb = sub.add_parser("rollback")
    s_rb.add_argument("--target-home", required=True)
    s_rb.add_argument("--snapshot", default="latest")
    s_rb.add_argument("--dry-run", action="store_true")

    def add_common_expand(sp: argparse.ArgumentParser) -> None:
        sp.add_argument("--os", default="")
        sp.add_argument("--home", required=True)
        sp.add_argument("--target-home", default="")
        sp.add_argument("--user", required=True)
        sp.add_argument("--node-bin", required=True)
        sp.add_argument("--chrome-bin", required=True)
        sp.add_argument("--display", default=":1")
        sp.add_argument("--snapshot", default="")

    s_exp = sub.add_parser("expand")
    s_exp.add_argument("--src", required=True)
    s_exp.add_argument("--dst", required=True)
    add_common_expand(s_exp)

    s_mj = sub.add_parser("merge-json")
    s_mj.add_argument("--profile", required=True)
    s_mj.add_argument("--src", default="")
    s_mj.add_argument("--dst", required=True)
    s_mj.add_argument("--keep-proxy", action="store_true")
    add_common_expand(s_mj)

    s_mt = sub.add_parser("merge-toml")
    s_mt.add_argument("--dst", required=True)
    add_common_expand(s_mt)

    s_uf = sub.add_parser("upsert-fenced")
    s_uf.add_argument("--file", required=True)
    s_uf.add_argument("--target-home", default="")
    s_uf.add_argument("--snapshot", default="")

    s_lc = sub.add_parser("link-or-copy")
    s_lc.add_argument("--src", required=True)
    s_lc.add_argument("--dst", required=True)

    s_ld = sub.add_parser("write-launchd")
    s_ld.add_argument("--target-home", required=True)

    s_vc = sub.add_parser("verify-configs")
    s_vc.add_argument("--target-home", required=True)
    s_vc.add_argument("--os", default="")
    s_vc.add_argument("--vscode-settings", default="")

    s_vl = sub.add_parser("verify-leaks")
    s_vl.add_argument("--target-home", required=True)
    s_vl.add_argument("--host-node", default="")
    s_vl.add_argument("--os", default="")

    s_vs = sub.add_parser("verify-symlinks")
    s_vs.add_argument("--target-home", required=True)

    return p


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    dispatch = {
        "snapshot-init": snapshot_init,
        "snapshot-backup": cmd_snapshot_backup,
        "snapshot-list": cmd_snapshot_list,
        "rollback": cmd_rollback,
        "expand": cmd_expand,
        "merge-json": cmd_merge_json,
        "merge-toml": cmd_merge_toml,
        "upsert-fenced": cmd_upsert_fenced,
        "link-or-copy": cmd_link_or_copy,
        "write-launchd": cmd_write_launchd,
        "verify-configs": cmd_verify_configs,
        "verify-leaks": cmd_verify_leaks,
        "verify-symlinks": cmd_verify_symlinks,
    }
    return dispatch[args.cmd](args)


if __name__ == "__main__":
    raise SystemExit(main())
