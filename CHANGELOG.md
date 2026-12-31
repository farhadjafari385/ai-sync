# Changelog

All notable changes to `ai-sync` are documented in this file.

## [1.5.0] - 2026-12-31

### Added — High-Speed, Zero-Skip, Production-Secure CI/CD Standard (`ci-cd-pipelines`)
- **New Canonical Original MIT Skill (`03-skills/canonical-agents-skills/ci-cd-pipelines/`):**
  - `SKILL.md`: 10 non-negotiable laws and 7-stage checklist for building and optimizing full, zero-skip, production-hardened, ultra-fast CI/CD pipelines across GitLab CI, GitHub Actions, Docker/BuildKit, and self-hosted runners (including disk-headroom checks, E2E harness dependency audits, neutral CI helper env var namespaces, unpacked digest-keyed symlink tool caches, `/etc/apt/apt.conf.d/99ci-cache` persistence, and parallel multi-repo CI sweeps).
  - `references/stack-patterns.md`: Battle-tested per-stack recipes covering Python (`uv`, `pytest-xdist`, `flock` `mypy`, CPU-only test venv + full locked `uv export` `pip-audit`, persistent Unix-socket test harnesses), PHP/Laravel (ParaTest `--parallel`, `Dockerfile.base` layer ordering, pre-baked `:verify-base` Playwright image), Node/TypeScript/React/Vite/Next/Expo (barrel-import bans, `esbuild` minification, Brotli-5, warm `.eslintcache`/`.tsbuildinfo`, Vitest `isolate: false`, parallel Expo exports), Go/BuildKit (`docker buildx bake` + local BuildKit cache, checksum-verified unpacked symlink bootstraps, parallel `fuzz.sh`, safe `-race` timeouts, `pipefail` safety), Android/Gradle (`GRADLE_USER_HOME` + `ccache` persistent volumes, `npm install -g --prefix`), distroless container healthcheck parity, Trivy/Gitleaks/SSH-batched deploys, and swap-safe runner sizing & rollout discipline.
- **Full Cross-Provider & Cross-OS Wiring:**
  - Added `ci-cd-pipelines` to `CORE_SKILLS` in `sync-all-providers.mjs` and `sync-all-providers.sh` (plus OpenClaw skill linking in `lib/sync.sh` and `ai-sync.ps1`).
  - Updated all 5 global CLI instruction files (`GEMINI.md`, `CLAUDE.md`, `codex/AGENTS.md`, `home/AGENTS.md`, `cursor/strict-engineering-rules.mdc`) to activate `ci-cd-pipelines` on every CI/CD, Dockerfile, runner-tuning, or release-workflow task.
  - Added Section 13 to `RULES_AND_LESSONS_PLAYBOOK.md`, updated `00-INDEX/MANIFEST.json`, and extended `verify.sh` & `verify.ps1` to verify `ci-cd-pipelines` installation and rule parity.

## [1.4.0] - 2026-12-30

### Added & Hardened — Enterprise UI/UX Zero-Defect Architecture (UI-GATE v4 + VISUAL-CHECK v3 + IMPECCABLE-BRIDGE + PROD-GATE Lock #9)
- **UI-GATE v4 (`40/40` self-tests) & UI-AUDIT v4 (`ui-gate.mjs`, `ui-audit.mjs`, `ui-init.mjs`):**
  - **Tailwind CSS v4 Cascade Layer Law (`TAILWIND_V4_UNLAYERED_OVERRIDE` & `UNSAFE_RAW_SAFE_AREA_PADDING`):** Brace-depth CSS parser hard-blocks unlayered rules after `@import "tailwindcss"` (which silently override `@layer utilities` and wipe `<main>` padding to `0px`) and blocks raw `padding: env(safe-area-inset-*)` without `calc()`/`max()`. Also audits compiled `dist/assets/*.css` bundles.
  - **Anti-Wireframe & Craft Enforcement:** Blocks raw native `<select>` walls in Golden Stack/Radix apps (`NO_RAW_NATIVE_SELECT_WALL`), `variant="primary"` inside `.map()` loops (`NO_PRIMARY_BUTTON_SPAM`), double elevation combining `1px solid` border + drop shadow on non-overlay cards (`NO_DOUBLE_ELEVATION`), and raw internal prefixed hex IDs/UUIDs as headlines (`NO_RAW_INTERNAL_ID_PRIMARY`).
  - **Project-Level React RTL Detection:** Detects RTL/bilingual repos at project root and enforces logical Tailwind classes (`RTL_REACT_PHYSICAL_TAILWIND`), blocks Latin `font-mono` breaking Persian numerals (`RTL_PERSIAN_FONT_MONO`), and blocks hardcoded English prose inside i18n-enabled views (`RTL_HARDCODED_ENGLISH_IN_I18N`).
  - **Non-Inflated `ui-audit` v4 & Clean `ui-init` v4:** Runs file-level `ui-gate` v4 + compiled CSS checks (never awards Grade A when any hard error exists); `ui-init` wraps starter CSS strictly inside `@layer base`/`@layer components` and emits modern `PRODUCT.md` sections.
- **VISUAL-CHECK v3 (`25/25` self-tests incl. live Chromium fixtures):**
  - Adds authenticated multi-route traversal (`--auth-script`, `--cookie`, `--routes`, `--click-nav`, `--dark`, `--rtl`, `--toggle-rtl`) and hard-fails login-wall-only runs in `admin`/`terminal` modes (`VISUAL_LOGIN_WALL_ONLY`).
  - Verifies `<main>` content padding (`>= 12px`) and sidebar/topbar/viewport edge gaps (`>= 8px`, `VISUAL_ZERO_CONTENT_PADDING` / `VISUAL_EDGE_FLUSH_CONTROL`), real WCAG 2.2 AA computed contrast (`VISUAL_LOW_CONTRAST`), raw prefixed hex ID headlines anywhere in `<main>` (`VISUAL_RAW_ID_HEADLINE`), Persian monospace numeral & untranslated RTL checks (`VISUAL_RTL_MONO_PERSIAN_NUMERAL`, `VISUAL_RTL_UNTRANSLATED_ENGLISH`), primary-CTA spam (`VISUAL_PRIMARY_CTA_SPAM`), visible raw `<select>`s (`VISUAL_NATIVE_SELECT_RENDERED`), degenerate single-bar full-width charts (`VISUAL_DEGENERATE_CHART`), and writes tamper-evident `visual-receipt.json` (with PNG SHA-256 hashes).
- **Original MIT Impeccable Bridge (`impeccable-bridge.mjs`, `7/7` self-tests):**
  - Translates Antigravity/Cursor hook payloads to locally installed upstream `impeccable` and emits strict Antigravity protojson (`{"decision":"continue"}` on Stop) instead of silently failing open.
  - Fixes Ubuntu 23.10+/24.04 AppArmor unprivileged userns Chromium sandbox crashes on `--detect-url` via an ephemeral `--no-sandbox` launcher shim.
- **PROD-GATE Lock #9 (`221/221` self-tests):**
  - **9A (`SKILL_PREREQ_MISSING` v2):** App UI edits require reading both a UI skill AND `DESIGN_STANDARD.md` / `PRODUCT.md` / `DESIGN.md` / `craft-floor.md`.
  - **9B (`UI_DELEGATE_WEAK_MODEL`):** Gates delegating UI builds to fast/weak models (`flash`, `helium`, `haiku`, `mini`) or non-Opus multi-screen builds (`policy.json` configurable, defaults to `claudeAgent_2` Opus) and fixes monorepo `apps/*` UI path detection.
  - **9C (`UI_FLAGSHIP_GATE_UNAPPROVED`):** Blocks creating screen #3+ before proving flagship screen(s) with a passing `visual-check` v3 receipt.
  - **9D (`UNVERIFIED_UI_VISUAL_RECEIPT`, `UNAUTHENTICATED_UI_RECEIPT`, `LOW_RES_UI_INSPECTION`):** Blocks `Stop` on substantial/multi-screen UI builds without a fresh authenticated passing `visual-receipt.json` and high-res (`MediaResolution !== "low"`) screenshot `read_file`.
- **Full Provider & Git Parity:** Added `opencode-ui-gate-plugin.js`, Git `pre-push` `ui-audit` v4 gate for changed frontend repos, `impeccable` symlink syncing in `sync-all-providers.{sh,mjs}`, updated `DESIGN_STANDARD.md` v4, `product-design-ui-ux` v4, `PROD_SAFETY_STANDARD.md` §6, `HARD_AND_SOFT_LOCKS.md`, and all 5 global CLI rule files.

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
