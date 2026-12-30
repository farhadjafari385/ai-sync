# ai-sync — Universal AI CLI Rules, Skills, Safety Gates & MCP Sync

[![Release](https://img.shields.io/github/v/release/farhadjafari385/ai-sync?color=2a5cc7&label=release)](https://github.com/farhadjafari385/ai-sync/releases/latest)
[![CI](https://github.com/farhadjafari385/ai-sync/actions/workflows/ci.yml/badge.svg)](https://github.com/farhadjafari385/ai-sync/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-b8295c.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platforms-Linux%20%7C%20macOS%20%7C%20Windows-1e293b.svg)](#quick-install)

Portable, **zero-token, zero-personal-data** installer, updater, and interactive **3D-Spin Kitsune TUI** for syncing global AI CLI rules, hard/soft safety gates (`prod-gate`, `ui-gate`, `graphify-gate`), skills, subagents, plugins, MCP servers (`human-browser-mcp`, `graphify`), and background sync schedulers across **Claude Code, Codex CLI / ChatGPT Desktop, Antigravity & Gemini CLI, Cursor, OpenCode, T3 Code, VS Code, and OpenClaw**.

- **Lossless atomic merges** for JSON & TOML configs — never wipes your OAuth logins, custom MCP servers, or Codex `[projects]` trust blocks.
- **Automatic rollback snapshots** (`~/.ai-sync/snapshots/`) before every write (`ai-sync rollback --list` / `ai-sync rollback`).
- **Auto-release check & in-CLI notifications** — checks GitHub Releases automatically (cached 6h, offline-safe) or manually via `ai-sync check-update`.

## Quick Install

**Linux & macOS (one command — clones/updates, links `ai-sync`, and launches TUI):**
```bash
curl -fsSL https://raw.githubusercontent.com/farhadjafari385/ai-sync/main/bootstrap.sh | bash
```

**Windows (PowerShell 5.1 / 7+):**
```powershell
irm https://raw.githubusercontent.com/farhadjafari385/ai-sync/main/bootstrap.ps1 | iex
```

**After installing, run from anywhere:**
```bash
ai-sync                 # Interactive 3D-Spin Kitsune TUI
ai-sync install --yes   # Non-interactive sync (use --dry-run to preview)
ai-sync setup-graphify  # Install & auto-configure Graphify MCP + hooks
ai-sync check-update    # Check GitHub for new releases now
ai-sync update          # Pull latest release from GitHub (--cli updates CLIs too)
ai-sync verify          # Run all 13 verification checks
ai-sync rollback --list # Inspect or restore automatic pre-write snapshots
```

## Screenshots

### Main Interactive TUI (3D-Spin Kitsune, Live Scope Inspector & Shortcut Bar)
![ai-sync Main TUI](docs/screenshots/tui-main.png)

### F1 Full Help Overlay (3-Step Safe Workflow & Kill/Exit Shortcuts)
![ai-sync F1 Help Overlay](docs/screenshots/tui-help.png)

### F2 Safe Dry-Run Preview (Zero Files Modified)
![ai-sync F2 Dry-Run Preview](docs/screenshots/tui-dry-run.png)

## Recommended: Graphify Knowledge Graph (Auto-Install & Auto-Config)

`ai-sync` automatically detects whether [`graphify`](https://github.com/Graphify-Labs/graphify) (`graphifyy==0.9.132`) is installed and prompts you in `ai-sync status` and the TUI if it is missing. To install `graphifyy` (via `uv`, `pipx`, or `pip3`) and **auto-configure** `graphify-gate` + `graphify` MCP entries across Claude Code, Antigravity/Gemini, and Cursor in one command:

```bash
ai-sync setup-graphify            # Install & auto-configure Graphify
ai-sync setup-graphify --dry-run  # Preview changes without writing
```

## Supported CLIs & Services

| Target | Default | Synced / Merged |
| --- | --- | --- |
| **Claude Code** (`CL`) | On | `~/.claude/{CLAUDE.md,settings.json}`, `~/.claude.json`, skills, agents, plugins (+ `~/.claude_own/` if present) |
| **Codex / ChatGPT** (`CX`) | On | `~/.codex/{AGENTS.md,hooks.json,config.toml}` (preserves `[projects]`), skills, Linux `cua_node` |
| **Antigravity / Gemini** (`AG`) | On | `~/.gemini/config/{GEMINI.md,hooks.json,mcp_config.json}`, `~/.gemini/settings.json`, SecureCoder plugin, all T3 Antigravity accounts |
| **Cursor** (`CR`) | On | `~/.cursor/rules/strict-engineering-rules.mdc`, `hooks.json`, `mcp.json`, `cli-config.json`, skills, agents, plugins |
| **OpenCode** (`OC`) | On | `~/.config/opencode/{AGENTS.md,opencode.json,plugins/{graphify.js,ui-gate.js}}`, skills, commands |
| **T3 Code** (`T3`) | On | `~/.t3/userdata/{settings.json,keybindings.json,desktop-settings.json}` (preserves `providerInstances`) |
| **VS Code** (`VS`) | Opt-in | OS-specific `User/settings.json` (`--include-vscode`) |
| **OpenClaw** (`OW`) | Opt-in | `11` sanitized workspaces + `openclaw-token-guard` (`--include-openclaw`) |

**Included Gates, Hooks, MCPs & Schedulers:**
- **Safety & UI Gates:** `prod-gate` (`221/221` assertions, incl. Lock #7 anti-leak/anti-vendor pre-commit guard, Lock #8 Delivery Contract & anti-stub guard, and Lock #9 Enterprise UI/UX workflow/model/visual-receipt lock), `ui-gate` v4 (`DESIGN_STANDARD.md` v4 + `ui-gate.mjs` v4 + `visual-check.mjs` v3 + `impeccable-bridge.mjs` + `ui-audit` v4 + `ui-init` v4 + `policy.json`), `graphify-gate`, and `scripts/check-clean-repo.mjs` (CI + `verify` hygiene/secret/license guard)
- **Global Git Hooks (`core.hooksPath`):** `pre-commit`, `pre-push`, `post-commit`, `post-checkout`, `post-merge`, `post-rewrite` + global gitignore
- **MCP Servers:** `human-browser-mcp` (portable `os.homedir()` runtime) & `graphify` (`graphifyy==0.9.132`)
- **Skills (100% original MIT only):** `3` original canonical skills (`strict-engineering-rules`, `product-design-ui-ux`, `prove-core-first`) + upstream reference manifest (`03-skills/UPSTREAM_SKILLS.md` & `agents-skill-lock.json`; zero third-party vendor files redistributed)
- **Cross-OS Schedulers:** `systemd` user units (Linux), LaunchAgents (macOS), Scheduled Tasks (Windows)

## Interactive TUI Shortcuts

| Key | Action |
| --- | --- |
| `↑` / `↓` or `j` / `k` | Move highlight rail across CLIs (live scope inspector updates) |
| `Space` | Include `[x]` or skip `[ ]` the highlighted CLI |
| `Enter` | Sync selected CLIs (atomic merge + snapshot backup) |
| `F1` / `?` / `h` | Open full help & shortcut overlay (`Esc` returns to main screen) |
| `F2` / `d` | Safe dry-run preview (writes zero files) |
| `F3` / `a` | Toggle pure ASCII / monochrome display |
| `F4` / `u` | Update bundle from GitHub |
| `F5` / `v` | Run 13-check verification suite |
| `F6` / `b` | List rollback snapshots & restore command |
| `F7` / `t` | Cycle theme (`cobalt-rose` / `rose-cobalt` / `slate-duo`) |
| `F8` / `p` | Pause / resume 3D-Spin Kitsune (4 FPS) |
| `F9` / `Ctrl+X` | **Force-kill / Abort immediately** (exit code `130`) |
| `F10` / `F12` / `Ctrl+D` / `Ctrl+C` / `Esc` / `q` | **Exit cleanly** without changes (exit code `0`) |

## Docs & Index

- [NEW_LAPTOP_SETUP.md](NEW_LAPTOP_SETUP.md) — OS prerequisites and manual setup guide
- [RULES_AND_LESSONS_PLAYBOOK.md](RULES_AND_LESSONS_PLAYBOOK.md) — distilled rules, safety locks, and CLI quirks
- [00-INDEX/HARD_AND_SOFT_LOCKS.md](00-INDEX/HARD_AND_SOFT_LOCKS.md) — enforcement matrix across gates, hooks, and CLIs
- [00-INDEX/SYMLINK_AND_PROVIDER_MAP.md](00-INDEX/SYMLINK_AND_PROVIDER_MAP.md) — provider symlinks and config mapping
- [CHANGELOG.md](CHANGELOG.md) — release history
