# Changelog

All notable changes to `ai-sync` are documented in this file.

## [1.3.0] - 2026-12-30

### Added & Hardened — Anti-Premature-Done & Full-Plan Delivery Contract Lock (Lock #8)
- **PROD-GATE Lock #8 (`194/194` self-tests) in `prod-gate.mjs`:**
  - **On-disk Delivery Contract Guard (`INCOMPLETE_DELIVERY_CONTRACT` & `CONTRACT_SCOPE_SHRINK`):** Automatically inspects repo-root `DELIVERY_CONTRACT.md` / `.delivery-contract.md` / `DELIVERY_CHECKLIST.md` / `.delivery-contract.json` on `Stop`, hard-blocking premature "DONE" claims while any `- [ ]` deliverable remains unchecked and hard-blocking silent deletion/shrinking of planned checklist items. Adds `--check-contract [path]` CLI status check.
  - **Built-in Task Checklist Guard (`UNFINISHED_TODO_STEPS`):** Tracks `update_steps` (Antigravity), `TodoWrite` (Claude/Cursor), and `update_plan` (Codex) in `PostToolUse` + transcript fallback and blocks stopping with `pending` or `in_progress` steps.
  - **Diff-Aware Stub / Skeleton Scanner (`UNFINISHED_STUB_CODE`):** Scans session-authored source files (added `+` git diff lines on tracked files, full content on new files; excludes tests/docs/gates) and blocks `// TODO: implement`, `// FIXME`, `NotImplementedError`/`NotImplementedException`, `throw new Error("not implemented")`, `todo!()`, `"Coming soon"`, `"Under construction"`, `// stub implementation`, and `// mock data for now`.
  - **Anti-Silent-Deferral Guard (`PREMATURE_DONE_DEFERRAL`):** Blocks replies that declare "done/complete/ready" while admitting planned modules were stubbed, mocked, or deferred to "Phase 2 / later".
  - **Meaningful Verification Filter & 3-Retry Stop Breaker:** Rejects trivial shell commands (`ls`, `git status`, `cat`, `echo`, `graphify`) from spoofing post-edit verification (`lastExecPassTs`) and upgrades `Stop` continuation from 1-shot shrug-off to a bounded 3-retry circuit breaker.
- **Fixed `compaction-guard.mjs` Antigravity `Stop` hook bug:** Emits `"decision": "continue"` on Antigravity (previously `"deny"`, which Antigravity ignored), `"block"` on Claude/Codex, reminds agents to update `DELIVERY_CONTRACT.md` before fresh-thread handoff, and runs in `verify.sh`, `lib/verify.sh`, `verify.ps1`, and CI.
- **Universal rule & hook parity:** Updated `PROD_SAFETY_STANDARD.md` (Section 5), `GEMINI.md` (Rule #11), `CLAUDE.md`, `codex/AGENTS.md`, `home/AGENTS.md`, `cursor/strict-engineering-rules.mdc`, `strict-engineering-rules/SKILL.md`, `RULES_AND_LESSONS_PLAYBOOK.md`, `HARD_AND_SOFT_LOCKS.md`, and all 5 provider hook configs (`PostToolUse` matchers for `update_steps`/`TodoWrite`/`update_plan`).

## [1.2.0] - 2026-12-29

### Security & Clean-Repo Overhaul
- **Purged all third-party/vendor skill and plugin caches (~256 MB removed):** Stripped `03-skills/{plugin-skills,cli-specific-variants,antigravity-t3-builtin-skills}`, all third-party skills from `canonical-agents-skills/`, and third-party `impeccable-*` subagents from `04-subagents-and-personas/`. `ai-sync` now ships **only original MIT-licensed rules, gates, hooks, MCPs, and 3 canonical skills** (`strict-engineering-rules`, `product-design-ui-ux`, `prove-core-first`) plus an upstream URL guide (`03-skills/UPSTREAM_SKILLS.md`).
- **New `scripts/check-clean-repo.mjs` guard (CI + `verify` Check #13):** Mechanically blocks proprietary/non-redistributable vendor licenses (Anthropic/OpenAI `All rights reserved` / no-extract clauses), vendor plugin cache directories, hardcoded secret tokens/keys/real `.env` files, personal home paths/emails, and file/repo bloat (>2 MB/file or >15 MB total).
- **Upgraded `prod-gate.mjs` Lock #7 (`160/160` self-tests):** Global `pre-commit` (`--git-staged`) now blocks staging proprietary vendor licenses, third-party CLI plugin caches, and hardcoded GitHub/AI/Google/GitLab/Slack/AWS tokens across every repository.
- **Updated `PROD_SAFETY_STANDARD.md` (Section 4) & all 5 global rule files:** Added mandatory zero-redistribution, zero-leak, and `ai-sync` rule-parity rule.
- **Fixed broken Graphify link in `README.md`** (now points to `https://github.com/Graphify-Labs/graphify`) and recreated repository history cleanly without legacy vendor objects.

## [1.1.0] - 2026-12-29

### Added
- **Enterprise UI/UX Platform v3 (`DESIGN_STANDARD.md` v3 + unified `product-design-ui-ux` v3):**
  - Eliminated drifted CLI-specific DevOps/VPN copies of `product-design-ui-ux` (`--dfns-*`) and added `product-design-ui-ux` to `CORE_SKILLS` in `sync-all-providers.{sh,mjs}` so Claude, Codex, Antigravity/Gemini, Cursor, and OpenCode all share ONE canonical skill.
  - Defined explicit 4-level skill precedence (`PRODUCT.md`+`DESIGN.md` -> `impeccable` -> `product-design-ui-ux` v3 -> `taste-copywriting`+`web-design-guidelines`), 5 surface archetypes (`commerce`, `marketing`, `admin`, `terminal`, `mobile`), and the Default Frontend Golden Stack (Tailwind v4 + Radix/Base UI/shadcn + Lucide + Recharts/ECharts + TanStack Table).
- **Anti-Wireframe Mechanical Gates (`ui-gate.mjs` v3 & `visual-check.mjs` v2):**
  - Added per-file checks (`NO_SILENT_IN_STOCK_FALLBACK`, `NO_RAW_UUID_PRIMARY_CELL`) and full project architectural audit (`--audit-project`) catching missing `PRODUCT.md`/`DESIGN.md`, competing `design/` prototypes, vendored stale DevOps skills, >1,500 LOC raw CSS with 0 UI library, CSS `@layer` selector collisions, dual token vocabularies, raw UUID table rows, synthetic mock PNG generators, and DOM-freezing `.outerHTML` tests.
  - Upgraded `visual-check.mjs` v2 with broken/synthetic 1-3 color placeholder image detection, rendered raw-UUID table checks, typography hierarchy ratio check, mobile tap-target check, and `--out-dir`/`--dark` screenshot export.
- **Global CLIs (`ui-audit` & `ui-init`):** Installed to `~/.local/bin/` for one-command auditing across existing repos (`ui-audit --all-under ~/projects`) and Golden Stack scaffolding for all new projects (`ui-init --mode commerce|admin|marketing|terminal|mobile --with-starter`).
- **Synced `prod-gate.mjs` (`154/154`):** Backported Lock #6 (`classifySkillPrereq`, `BLIND_HTML_RENDER`, post-edit code verification) and aligned UI delegation skill matching with `DESIGN_STANDARD.md` / `PRODUCT.md`.

## [1.0.1] - 2026-12-29

### Added
- **Section 3: Think & Verify Before Irreversible Changes (HARD RULE)** in `PROD_SAFETY_STANDARD.md` — mandates applying any replacement while keeping the working fallback intact, proving the replacement independently end-to-end, and only then disabling/removing the old path.

## [1.0.0] - 2026-12-28

### Added
- **Cross-platform `ai-sync` CLI & 3D-Spin Kitsune TUI** (`ai-sync`, `lib/*.sh`, `lib/merge.py`, `ai-sync.ps1`, `ai-sync.cmd`) supporting Linux, macOS (Bash 3.2+), and Windows (PowerShell 5.1 / 7+).
- **One-command bootstrap** (`bootstrap.sh` for Linux/macOS, `bootstrap.ps1` for Windows).
- **GitHub release auto-check & in-CLI notifications** (`check-update`, cached 6h check on launch, `F4` / `ai-sync update` pull + re-sync).
- **Lossless atomic JSON/TOML config mergers** with automatic rollback snapshots (`~/.ai-sync/snapshots/`), preserving OAuth logins, custom MCP servers, and Codex `[projects]` trust blocks.
- **8 supported AI CLIs / editors:** Claude Code (+ `~/.claude_own`), Codex CLI / ChatGPT Desktop, Antigravity & Gemini CLI (with multi-account T3 wiring), Cursor, OpenCode, T3 Code, plus opt-in VS Code and OpenClaw.
- **Safety gates, hooks, skills & MCPs:** `prod-gate` (`147/147` assertions), `ui-gate`, `graphify-gate`, 6 global Git hooks, `human-browser-mcp`, `22` canonical skills (+ `12` promotable skills), and cross-OS background schedulers (`systemd` / `launchd` / Windows Scheduled Tasks).
- **Full keyboard shortcuts & UX:** Live focused-CLI inspector, `F1` help overlay, `F2` safe dry-run, `F4` update, `F5` 12-check verify, `F6` rollback, `F7` theme, `F8` pause, `F9`/`Ctrl+X` force-kill (`130`), and `F10`/`F12`/`Ctrl+D`/`Ctrl+C`/`Esc`/`q` clean exit (`0`).
