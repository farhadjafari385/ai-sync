# Symlink, Skill & Provider Map

Documents how canonical instructions, skills, MCP servers, and T3 Antigravity accounts are wired portably by `install.sh` + `sync-all-providers.sh`.

## 1. Canonical Global Rules & Symlinks

| Canonical File | Symlinked / Synced To |
| --- | --- |
| `~/.gemini/config/GEMINI.md` | `~/.gemini/GEMINI.md`, and every `~/.t3/userdata/providers/antigravity/<id>/{GEMINI.md,config/GEMINI.md}` |
| `~/.gemini/config/hooks.json` | Every `~/.t3/userdata/providers/antigravity/<id>/config/hooks.json` |
| `~/.gemini/config/mcp_config.json` | Every `~/.t3/userdata/providers/antigravity/<id>/config/mcp_config.json` |
| `~/.claude/CLAUDE.md` | `~/.claude_own/CLAUDE.md` (when present) |
| `~/.codex/AGENTS.md` | `~/.config/opencode/AGENTS.md` |
| `~/.cursor/rules/strict-engineering-rules.mdc` | Installed directly (`alwaysApply: true`) by `install.sh` |
| `~/.gemini/config/skills` | Referenced via `{"entries":[{"path":"$HOME/.gemini/config/skills"}]}` in every Antigravity account's `config/skills.json` |

## 2. T3 Code Antigravity Account Wiring Pattern

See `05-cli-and-t3-configs/t3-code/antigravity-accounts-summary.json` (anonymized `<account-1>`..`<account-6>`, zero tokens/hashes):
- Each isolated account directory under `~/.t3/userdata/providers/antigravity/<id>` should symlink `config/{GEMINI.md,hooks.json,mcp_config.json}` -> `~/.gemini/config/*`.
- Note learned from the source setup: some newly created accounts lacked `config/skills.json` or top-level `GEMINI.md` or omitted `"auto"` from `t3-runtime-modes.json`.
- **Portable fix in `install.sh`:** installs the canonical `02-hard-and-soft-locks-and-hooks/gates/prod-gate/sync-all-providers.sh` (single source of truth), which automatically creates/repairs missing or invalid `config/skills.json` and top-level `GEMINI.md` on EVERY Antigravity account directory; `verify.sh` Check 11 validates top-level `GEMINI.md`, `config/{GEMINI.md,hooks.json,mcp_config.json}`, and valid existing skill paths in `config/skills.json`.

## 3. Skills Inventory (`03-skills/` — 100% Original MIT Skills Only)

Third-party vendor skills, proprietary provider built-ins, and plugin marketplace caches are **never redistributed** in `ai-sync` (enforced by `scripts/check-clean-repo.mjs`, GitHub Actions CI, and `prod-gate` `pre-commit`).

| Subtree | Notes |
| --- | --- |
| `UPSTREAM_SKILLS.md` | Official upstream links and install commands for optional community skills (zero third-party files vendored). |
| `agents-skill-lock.json` | Provenance lockfile installed to `~/.agents/.skill-lock.json` (upstream GitHub URLs only). |
| `canonical-agents-skills/` | 3 original MIT canonical skills (`strict-engineering-rules`, `product-design-ui-ux`, `prove-core-first`). |

## 4. Provider Skill Symlink Strategy in `install.sh`

1. Copies `canonical-agents-skills/` (the 3 original MIT skills) into `~/.agents/skills/`.
2. Symlinks every canonical skill in `~/.agents/skills/` into `~/.claude/skills`, `~/.codex/skills`, `~/.gemini/config/skills`, `~/.gemini/skills`, `~/.cursor/skills`, and `~/.config/opencode/skills` **only where no real directory already exists**, plus `strict-engineering-rules` into `~/.openclaw/skills` when present.
3. Ensures `strict-engineering-rules/scripts/generate-test-report.mjs` is executable (`chmod 755`).
4. `sync-all-providers.sh` keeps installed canonical skills linked across all existing provider skill directories (incl. `~/.openclaw/skills` when present) on every session start and account update.

## 5. MCP Server Wiring (`human-browser` & `graphify`)

| Tool | Config File | Wiring in `install.sh` |
| --- | --- | --- |
| **Claude Code** | `~/.claude.json` | Safely Python-merges `mcpServers.{human-browser,graphify}` only (preserves `oauthAccount` and all other keys). |
| **Codex CLI** | `~/.codex/config.toml` | Clean portable TOML with `human-browser`, `graphify`, and conditional `node_repl` (only if binary exists). |
| **Gemini / Antigravity** | `~/.gemini/config/mcp_config.json` | Expands `__HOME__`, `__NODE_BIN__`, `__CHROME_BIN__`; symlinked into all T3 Antigravity accounts. |
| **Gemini CLI** | `~/.gemini/settings.json` | Expands `__HOME__` for `graphify` MCP launcher and `hook-guard`. |
| **Cursor** | `~/.cursor/mcp.json` | Expands `__HOME__` for `graphify` MCP launcher path. |
| **OpenCode** | `~/.config/opencode/opencode.json` | Expands `__HOME__`, `__NODE_BIN__`, `__CHROME_BIN__` for `human-browser` and `graphify`. |
| **T3 Code** | `~/.t3/userdata/settings.json` | Safely Python-merges `idleCompaction: "onReturn"` and `mcpServers.{human-browser,graphify}` (preserves existing `providerInstances`, `favorites`, and any user-added MCPs). |
