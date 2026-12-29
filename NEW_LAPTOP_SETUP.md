# New Laptop Setup Guide (Zero-Token, Zero-Personal-Data Portable Bundle)

This bundle replicates the AI CLI, T3 Code, hard/soft safety gates, global rules, Graphify code-graph wiring, `human-browser-mcp` runtime, and skills — with **zero tokens, cookies, OAuth files, personal identifiers, company URLs, private project files, logs, or caches included**.

## 1. Tested Source Environment Versions

| Tool | Tested Version | Notes |
| --- | --- | --- |
| Node.js | `v20.20.0` | Required `>= 20` for gate hooks and `human-browser-mcp` |
| npm | `10.8.2` | Runs `npm ci` for `human-browser-mcp` |
| Python | `3.12.3` | Needed by `install.sh`, `verify.sh`, `graphify-sync-all` |
| uv | `0.11.26` | Installs `graphifyy==0.9.132` and runs `uvx mcp-atlassian` |
| Graphify | `0.9.132` (`graphifyy v0.9.132`) | Exposes `graphify` and `graphify-mcp` in `~/.local/bin` |
| Git | `2.43.0` | Global `core.hooksPath` enforces hooks across all repos |
| Git LFS | `3.8.1` | Chained first by global `pre-push` hook |
| jq | `1.7` | Recommended JSON inspection tool |
| Google Chrome | `158.0.8127.36` | Used by `human-browser-mcp` and `visual-check.mjs` |
| Claude Code | `2.1.358` | Reads `~/.claude/CLAUDE.md`, `settings.json`, `~/.claude.json` |
| Codex CLI | `0.180.0` | Reads `~/.codex/AGENTS.md`, `config.toml`, `hooks.json` |
| OpenCode | `v2.4.4` | Reads `~/.config/opencode/{AGENTS.md,opencode.json,plugins/graphify.js}` |
| T3 Code | `v0.1.18-nightly.20261223.6701` | Reads `~/.t3/userdata/{settings,keybindings}.json` |

## 2. Base Prerequisites on a Fresh Linux Laptop

```bash
# System tools
sudo apt update && sudo apt install -y git git-lfs jq python3 curl flock
git lfs install

# Node.js >= 20 (via nvm recommended, or distro/NodeSource)
# Verify: node -v && npm -v

# uv (manages Python tools like graphifyy)
curl -LsSf https://astral.sh/uv/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"

# Google Chrome (or chromium as fallback; installer auto-detects both)
# Install your preferred AI CLIs & T3 Code: claude, codex, opencode, cursor, gemini, T3 Code
```

## 3. Install This Bundle Safely (Linux, macOS & Windows)

Copy the `AI-CLI-T3-Rules-Skills-Locks` folder to the new machine, then use `ai-sync` (or the backward-compatible `install.sh` / `install.ps1` wrappers). All config updates are **lossless atomic merges** with rollback snapshots stored in `~/.ai-sync/snapshots/`.

### Linux & macOS

```bash
# One-command install & launch (Linux & macOS)
curl -fsSL https://raw.githubusercontent.com/farhadjafari385/ai-sync/main/bootstrap.sh | bash

# Or from a local clone:
cd ~/.ai-sync/repo

# Interactive 3D-Spin Kitsune (4 FPS) TUI (F1 help, F2 dry-run, F9/Ctrl+X kill, F10/Ctrl+D/C/Esc/q exit)
./ai-sync

# Preview every action without writing anything
./ai-sync install --dry-run
# (or: ./install.sh --dry-run)

# Full portable install + lossless merges + scheduler (systemd on Linux, launchd on macOS)
./ai-sync install --yes
# (optional: --include-vscode --include-openclaw --skip-tools --skip-scheduler --no-extra-skills --keep-proxy)

# Verify all 12 checks
./ai-sync verify
# (or: ./verify.sh)

# Roll back the latest install if needed
./ai-sync rollback --list
./ai-sync rollback

# Update bundle (and opt-in native CLIs)
./ai-sync update --bundle [--remote <git-url-or-tarball-url>]
./ai-sync update --cli
```

### Windows (PowerShell 5.1 / 7+ or CMD)

```powershell
cd $HOME\Desktop\AI-CLI-T3-Rules-Skills-Locks

# Interactive 3D-Spin Kitsune (4 FPS) TUI (or run ai-sync.cmd from CMD)
.\ai-sync.ps1

# Preview and install non-interactively
.\install.ps1 -DryRun
.\install.ps1 -SkipScheduler:$false

# Verify all 12 checks / rollback
.\verify.ps1
.\ai-sync.ps1 rollback -List
```

### Useful Installer Flags

| Flag | Effect |
| --- | --- |
| `--dry-run` | Prints planned actions only; writes zero files to `$HOME` |
| `--skip-tools` | Skips `uv tool install graphifyy==0.9.132` and `npm ci` in `human-browser-mcp` |
| `--skip-systemd` | Writes the 4 unit files but skips `systemctl --user enable --now` |
| `--keep-proxy` | No-op unless you manually add proxy env vars to `claude-settings.json` (proxy vars are stripped from the bundle) |
| `--no-extra-skills` | Legacy compatibility no-op (third-party vendor skills are no longer redistributed; see `03-skills/UPSTREAM_SKILLS.md`) |
| `--backup-dir <dir>` | Custom backup folder for pre-existing regular files (default: `~/.ai-setup-backup-<timestamp>`) |

`./install.sh` is **idempotent** and backs up pre-existing regular files (including `.bashrc`, `.profile`, and replaced config templates) to `~/.ai-setup-backup-<timestamp>` before modifying them:
- **Safely merged (existing logins & custom keys preserved; aborts cleanly instead of wiping if existing JSON is corrupt):** `~/.claude.json` (`oauthAccount` and unrelated keys kept), `~/.claude/settings.json` (custom top-level keys & custom `env` entries kept while enforcing bundle `hooks` and non-proxy defaults), and `~/.t3/userdata/settings.json` (`providerInstances`, `favorites`, and custom MCPs kept).
- **Backed up & written from clean portable templates:** `~/.codex/config.toml`, `~/.gemini/config/mcp_config.json`, `~/.gemini/settings.json`, `~/.cursor/mcp.json`, `~/.config/opencode/opencode.json`, and `~/.t3/userdata/keybindings.json`.
- **Never clobbers CLI-specific `impeccable`/`product-design-ui-ux` directory variants** and avoids duplicating `.bashrc`/`.profile` fences or `~/.config/git/ignore` entries.

### Generating Strict HTML Test Reports (`strict-engineering-rules`)

```bash
# Self-test the bundled zero-dependency report generator (strict verdict + secret redaction)
node ~/.agents/skills/strict-engineering-rules/scripts/generate-test-report.mjs --self-test

# Generate & UI-gate validate a report from a JSON spec
node ~/.agents/skills/strict-engineering-rules/scripts/generate-test-report.mjs \
  --input /tmp/spec.json --out /tmp/test-report.html
node ~/.config/ui-gate/ui-gate.mjs --file /tmp/test-report.html
```
See `~/.agents/skills/strict-engineering-rules/references/html-report-guide.md` for the full JSON schema.

## 4. Manual Configuration & Sign-Ins (Intentionally Excluded)

- **Git identity:** run `git config --global user.name "Your Name"` and `git config --global user.email "you@example.com"`.
- **Claude Code:** run `claude` to sign in fresh.
- **Codex CLI:** run `codex login` to sign in fresh.
- **T3 Code:** sign in to your providers and any isolated Antigravity accounts. Whenever T3 creates a new account folder under `~/.t3/userdata/providers/antigravity/<id>`, `prod-gate-sync.path` (or running `~/.config/prod-gate/sync-all-providers.sh`) automatically symlinks `config/{GEMINI.md,hooks.json,mcp_config.json}` and ensures a valid `config/skills.json`.
- **Optional internal MCPs (Jira/Confluence/Ollama):** not included in this scrubbed bundle. Add your own `uvx mcp-atlassian` or Ollama endpoint configs manually if needed.

## 5. Network & Local Display Notes

- **No local proxy assumptions:** proxy env vars (`HTTP_PROXY`/`HTTPS_PROXY`) and custom `OPENAI_BASE_URL` overrides are excluded so fresh laptops connect normally without broken local tunnels.
- **Headed `human-browser-mcp`:** defaults to `DISPLAY` from your current session (falling back to `:1`) and `HUMAN_BROWSER_MODE=headed`. For headless servers or quiet runs, switch to `mode: "headless"`.

## 6. Post-Setup Optional Items

- **Graphify project indexes:** run `graphify index .` inside each cloned repo; global `post-commit`/`post-checkout`/`post-merge`/`post-rewrite` hooks keep them fresh. Add your repo paths to `PROJECTS` in `~/.local/bin/graphify-sync-all` for the hourly timer.
- **OpenClaw (optional, manual restore):** sanitized workspace role templates (`04-subagents-and-personas/openclaw-workspaces/`, with all 11 workspaces placing the 17 strict rules block at the top of `AGENTS.md`, plus 10 sanitized role playbooks under `*/skills/*-playbook/SKILL.md`; `DREAMS.md`, project paths, and Telegram/owner IDs stripped) and `token-guard` plugin (`02-hard-and-soft-locks-and-hooks/gates/openclaw-token-guard/`) are archived for manual setup. Fill in your own group/owner IDs and project registry if you deploy OpenClaw.
- **Upstream third-party skills (never redistributed):** Optional third-party skills and CLI plugin marketplaces are intentionally excluded from this repo; install them directly from their official upstreams via `03-skills/UPSTREAM_SKILLS.md`.
