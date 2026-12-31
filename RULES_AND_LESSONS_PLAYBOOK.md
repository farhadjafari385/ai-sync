# Rules, Conditions & Hard-Won Lessons Playbook

Everything distilled from the global instructions, gate scripts, hook configs, and CLI quirks gathered in this bundle. Follow these rules on every session and keep this doc handy when configuring a new AI tool or onboarding a new laptop.

## 1. Session Hygiene & Task Tracking
- **Strict Session Isolation:** Treat every chat/thread as 100% independent. Never call `t3_thread_list`, `t3_thread_search`, `t3_thread_read`, or `t3_thread_send` on other chats or read other transcripts unless the user explicitly provides a thread ID/link. Never auto-read or create `SESSION_HANDOFF.md` / `HANDOFF.md` unless explicitly requested.
- **Native T3 TODO Widget Only:** Use the built-in task tool (`update_steps` / `TodoWrite` / `update_plan`) for multi-step work. Never spam fake Markdown TODO checklists (`- [ ]`, `[-]`, `[x]`) inside chat replies.
- **No Auto-Memory Cross-Leak:** Claude disables auto-memory (`autoMemoryEnabled: false`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1"`); Codex sets `[features] memories = false`.
- **Context Compaction Settings:** T3 sets `"idleCompaction": "onReturn"` and `autoCompactWindow: "300000"` on Claude providers; `.bashrc`/`.profile` exports `AGY_CLI_AUTO_COMPACT_OVERRIDE=300K`; Claude Code sets `CLAUDE_CODE_AUTO_COMPACT_WINDOW="300000"`; Codex uses `model_context_window = 1_050_000` and `model_auto_compact_token_limit = 300_000`; Gemini CLI sets `model.compressionThreshold = 0.3`.

## 2. Zero Guessing, Anti-Lying & Two-Bucket Verification
- **Read the source of truth first:** Never guess class/method names, signatures, imports, routes, API endpoints, binary/deploy paths, config keys, CSS tokens, or live server state.
- **Audit imports after edits:** Confirm every referenced symbol in edited files is imported or in scope.
- **Execute code behind flags:** Existing green tests do not prove code sitting behind a feature flag/config guard — run a test that enables and executes that branch.
- **Inspect `git diff`** before committing or reporting done.
- **Presence is NOT verification:** Never use `grep -q KEY` or `<PRESENT>` as proof; verify actual runtime values and end-to-end behavior.
- **Mandatory two-bucket proof:** Every deploy/fix/audit reply must separate **VERIFIED (command + raw observed output)** from **NOT YET VERIFIED**.
- **Live-prod repro & recent git history first:** On any live production bug report, inspect the live failing URL/DOM/logs and recent `git log -n 10` on the deployed branch BEFORE auditing or patching speculative local causes.
- **Never verify with sanitized-only mocks:** When default, guest, or free-tier users execute additional runtime paths (ads, banners, paywalls, consent scripts, third-party DOM mutators), E2E verification MUST cover that unprivileged tier with realistic configs and third-party behavior — never paid/Pro-only mocks with external scripts stubbed off.
- **Live post-deploy verification:** After deploying a production bugfix, verify the actual live production URL/endpoint (read-only) before claiming the outage is resolved, and explicitly list any still-stubbed boundary (e.g., auth session) under **NOT YET VERIFIED**.

## 3. Production Safety & Hard/Soft Locks (`prod-gate.mjs`)
- **Read-only diagnostics run freely; production mutations require explicit human approval (`force_ask`).**
- **Human-gated (`ask` / `force_ask`):** mutating `ssh`/`scp`/`rsync`, remote service restarts or `.env`/Nginx/DB edits, `git push`, mutating Cloudflare/GitLab/GitHub/infra API calls, and editing `~/.config/prod-gate/`, `~/.config/ui-gate/`, or global hook configs.
- **Hard-blocked (`deny`):**
  - Destructive wipes (`rm -rf /`, `docker system prune --volumes`)
  - Force-pushing to `main` / `master` / `production`
  - `migrate:fresh`, `migrate:reset`, `db:wipe`, `DROP DATABASE`, or `php artisan test` in a container without explicit SQLite overrides
  - Pinning diffusion models resident (`DIFFUSION_STYLE_OFFLOAD=<none>` / `DIFFUSION_OFFLOAD=<none>`)
  - Writing `CHANGE_ME` placeholders or deploying local `127.0.0.1:8000` / `localhost:3000` dev URLs into production builds
- **Single source of truth for secrets:** Production `.env` values belong in CI/CD secret variables, never only on a remote box.
- **Keep copy logic out of gate-matching shell commands:** `prod-gate.mjs` `isGateSelfMutation` triggers `force_ask` if a shell command mixes `cp`/`python3 -c` with a gate path regex. Put bulk copy/rewrite logic inside standalone scripts (like `install.sh`).

## 4. Prove the Core Before Building the Product (`prove-core-first`)
- **Hour-0 Feasibility First** (skip for small bugfixes, refactors, CSS/copy tweaks, or routine CRUD): test the riskiest real-world core constraint first against actual production hardware, latency, dependencies, licenses, cost, and prod impact — and show the raw result before building UI/admin/catalog plumbing.
- **Stop on the first real blocker — zero fake stubs:** Never paper over missing/broken/unlicensed cores with `window.speechSynthesis`, `window.prompt/alert/confirm` (hard-blocked by `ui-gate.mjs`), silent fallbacks, or unbacked UI controls.
- **Verify real user experience, never proxies:** Green builds, unit tests, HTTP 200, byte counts, or `ImageStat` numbers prove plumbing, not UX. For AI/media edits, `prod-gate.mjs` blocks `git push` and "done" claims until a real rendered media file is inspected via `read_file`.

## 5. Production-Grade UI/UX, RTL & Subagent Briefs (`ui-gate.mjs` + `impeccable`)
- **Token-first styling:** Semantic CSS variables in `:root` / `[data-theme]`, WCAG AA contrast, intentional display + body font pairing (`tabular-nums` for numbers, monospace for IDs/keys), crisp uniform `1.5px` inline SVG icons, clean `1px` hairline borders.
- **Hard-blocked AI-slop:** Emoji icons as UI chrome, purple/indigo-to-cyan/pink synthetic gradients, `bg-clip-text text-transparent` gradient headings, neon drop-glows, `blur-3xl` floating orbs, `backdrop-filter: blur()` soup (at most once on sticky top bar), `Lorem ipsum` / `via.placeholder`, `<div onClick>`, `outline: none` without `:focus-visible`.
- **Persian / RTL native parity (`dir="rtl"` / `lang="fa"`):** Logical CSS properties ONLY (`margin-inline`, `padding-inline`, `border-inline`, `inset-inline-start/end`, `text-align: start/end` — zero physical `left`/`right`), `letter-spacing: 0`, `Vazirmatn`, `line-height: 1.72–1.85`, `<bdi dir="ltr">` around SKUs/dimensions/emails, and `ی/ک` + ZWNJ search normalization.
- **Subagents start fresh and do NOT inherit skills:** Any UI/frontend/layout/responsive subagent brief must explicitly require reading `product-design-ui-ux`, `impeccable`, `taste-skill`, `taste-copywriting`, `web-design-guidelines`, and repo theme primitives.
- **Visual proof before done/push:** For substantial web UI builds/redesigns, inspect rendered mobile (`390px` / `375px`) and desktop (`1280px`) PNGs via `read_file` and run `ui-gate.mjs --file`, `ui-gate.mjs --visual-check`, and `impeccable detect`.

## 6. Graph-First Navigation (`graphify` 0.9.132 + `graphify-gate.mjs`)
- Whenever a workspace or parent directory has `graphify-out/graph.json`, query Graphify FIRST via MCP (`query_graph`, `get_node`, `get_neighbors`, `shortest_path`, `affected`, `get_section`, `god_nodes`, etc.) or terse CLI commands (`graphify def/callers/callees/chain/importers/tests/outline/section/query`) before broad `grep`/`rg`/`find`.
- After locating the exact file/lines, read that targeted slice on disk before editing — never guess from graph summaries alone.
- Run `graphify affected` / `callers` before refactoring shared symbols.
- Dirty `graphify-out/` files are normal; ignore them via global `~/.config/git/ignore` (`graphify-out/`).
- After code edits, let git post-hooks (or `graphify update .`, AST-only, $0) keep the index fresh.
- Escape hatches (debugging only): `GRAPHIFY_GATE_DISABLE=1` and `GRAPHIFY_SKIP_HOOK=1`.

## 7. Universal Pre-Push CI Parity
- Global `core.hooksPath` points to `~/.config/ui-gate/git-hooks/`, whose `pre-push` always runs `git-lfs` first and chains to the repo's `.githooks/pre-push` (or a stack fallback) for **Lint, Typecheck/Static Analysis, Security Checks, and Tests**.
- Stop on any red gate (even pre-existing) instead of pushing onto a red pipeline.
- After every push, verify the remote SHA (`git ls-remote origin refs/heads/<branch>`) and check CI status.
- Never pass `--no-verify` silently; emergency bypasses require explicit user instruction and `PRE_PUSH_BYPASS_REASON`.

## 8. Browser Policy (`human-browser-mcp`)
- Default to `human-browser` MCP tools (`browser_open`, `browser_snapshot`, `browser_move`, `browser_hover`, `browser_click`, `browser_type`, `browser_scroll`, `browser_drag`) in `mode: "headed"` (persistent Chrome profile with cursor overlay). Use `headless` for quiet background runs or `attach` (`http://127.0.0.1:9222`) for an existing CDP Chrome window.
- Never bypass CAPTCHAs, anti-bot gates, or spoof fingerprints — pause in headed Chrome for the user to complete logins, 2FA, or CAPTCHAs manually.
- If using T3's `preview_*` tools explicitly: chain `hover` before `click`, scroll in small chunks, and use `drag` for drag targets.

## 9. CLI-Specific Quirks & Learned Pitfalls
- **Claude Code `&` background subshell ban:** Never use `( ... ) & ... wait` inside a Bash tool call — Claude Code's built-in static checker forces manual human approval even in `bypassPermissions` mode. Keep Bash commands flat and simple; avoid multiple `cd`s, process substitution (`>(...)`), complex `for` loops with redirections, or unquoted variable globs in `rm`/`xargs`.
- **Codex hook output quirk:** Keep Codex hook outputs compliant (avoid unsupported `additionalContext` fields where rejected).
- **T3 Antigravity account isolation & auto-sync:** Every new T3 Antigravity account creates a separate folder under `~/.t3/userdata/providers/antigravity/<id>`. The `prod-gate-sync.path` systemd watcher + `SessionStart` hook run `sync-all-providers.sh` to symlink `config/{GEMINI.md,hooks.json,mcp_config.json}`, ensure valid `config/skills.json`, and link core skills across all providers.
- **Compaction override:** `AGY_CLI_AUTO_COMPACT_OVERRIDE=300K` is exported in `.bashrc`/`.profile` (and `t3-server.service` on headless T3 servers).
- **No baked-in proxies or hardcoded usernames:** Proxy env vars, `OPENAI_BASE_URL`, private IPs, and user-specific `/home/<user>` paths are excluded from this bundle; `install.sh` expands `__HOME__`, `__USER__`, `__NODE_BIN__`, and `__CHROME_BIN__` dynamically at install time.
- **Debugging cap:** After 2–3 failed fix attempts on one test/build/E2E issue, stop, summarize root cause and options, and ask the user.

## 10. Master Strict Engineering Rules (`strict-engineering-rules` — 17 Laws)
- **Canonical skill:** `~/.agents/skills/strict-engineering-rules/SKILL.md` (referenced in global rules across Claude, Codex, Antigravity, Gemini CLI, Cursor, OpenCode, and OpenClaw, and symlinked into all provider skill trees).
- **The 17 Laws:** (1) Never guess; (2) Done = 100% done & proven (with secrets/PII redacted as `<REDACTED>`); (3) No unnecessary questions/option menus; (4) 100% certainty about intent & runtime behavior (labeling unexecuted scope `NOT YET VERIFIED`); (5) Never miss anything; (6) Never break anything; (7) Grounded evidence-backed confidence; (8) Short, clear, full replies; (9) Mandatory cross-service E2E testing across live boundaries (incl. failure path; stay read-only on explicit read-only tasks); (10) Security & secure code first; (11) Cross-team handoff when FE/BE/Mobile/QA/DevOps are impacted *(distinct from cross-chat `SESSION_HANDOFF.md`)*; (12) UI/UX-grade HTML test report for every test run *(skip file writes only on explicit read-only tasks)*; (13) 100% UI/UX skills & design system adherence (`1280px` & `390px`/`375px`); (14) Always use relevant skills & best practices; (15) Zero over-engineering; (16) Simplest, fastest, best-practice way; (17) Production-grade & zero-risk default until explicitly told `"this is not production"`.
- **Enforcement boundary:** 9 laws have partial mechanical enforcement via `prod-gate`, `ui-gate`, `graphify-gate`, `impeccable`, and global git hooks where wired; 8 laws remain prompt-governed via global MD/MDC rules and `SKILL.md` (see `00-INDEX/HARD_AND_SOFT_LOCKS.md` Section 5 for the exact matrix and provider coverage).
- **HTML Test Report Generator:** `~/.agents/skills/strict-engineering-rules/scripts/generate-test-report.mjs` (zero-dependency Node.js ESM, `--self-test`, non-overridable failure verdicts, automatic Bearer/Cookie/API-key/token redaction, XSS-escaped, dark/light theme toggle, `ui-gate.mjs`-clean responsive HTML).
- **Cursor native rule:** `~/.cursor/rules/strict-engineering-rules.mdc` (`alwaysApply: true`).
- **OpenClaw workspaces:** fenced `<!-- strict-engineering-rules:start -->` block placed at the **top** of all 11 workspace `AGENTS.md` files (immediately below the title heading to resist truncation).

## 11. Full-Plan Delivery Contract & Anti-5%-"DONE" Lock (`prod-gate.mjs` Lock #8 + `compaction-guard.mjs`)
- **Why big one-shot builds fail at ~25 minutes:** Models hit context compaction (`~250K` tokens compresses detailed plans into vague summaries), turn-completion bias (a green skeleton `npm run build` looks "done"), and previously `prod-gate.mjs` accepted trivial commands (`ls`/`git status`) as post-edit verification while `compaction-guard.mjs` emitted `"decision": "deny"` instead of Antigravity's `"decision": "continue"`.
- **On-disk machine-checked contract (`DELIVERY_CONTRACT.md`):** Before coding any multi-module / full-project / reviewed-plan build (`>= 3` deliverables), materialize every planned module, DB table/migration, API endpoint, UI screen, RBAC rule, and E2E test as `- [ ]` checkboxes at repo root (or `.delivery-contract.md` / `.delivery-contract.json`). Check progress anytime via `node ~/.config/prod-gate/prod-gate.mjs --check-contract`.
- **5 mechanical sub-locks enforced on `Stop`:**
  1. `INCOMPLETE_DELIVERY_CONTRACT` & `CONTRACT_SCOPE_SHRINK`: blocks stopping/declaring done while `- [ ]` items remain AND blocks silently deleting contract items to fake completion.
  2. `UNFINISHED_TODO_STEPS`: blocks stopping with `pending`/`in_progress` steps in `update_steps` / `TodoWrite` / `update_plan` (tracked in `PostToolUse` + transcript fallback).
  3. `UNFINISHED_STUB_CODE`: diff-aware scan on session-authored source files blocking `// TODO: implement`, `// FIXME`, `NotImplementedError`/`NotImplementedException`, `throw new Error("not implemented")`, `todo!()`, `"Coming soon"`, `"Under construction"`, `// stub implementation`, `// mock data for now`.
  4. `PREMATURE_DONE_DEFERRAL`: blocks "Done / Complete / Ready" replies that simultaneously admit planned modules were stubbed, mocked, or deferred to "Phase 2 / later".
  5. **Meaningful verification filter + bounded 3-retry circuit breaker:** `ls`, `git status`, `cat`, `echo`, `graphify` no longer advance `lastExecPassTs`; `compaction-guard.mjs` now emits `"decision": "continue"` on Antigravity Stop and instructs updating `DELIVERY_CONTRACT.md` before fresh-thread handoff.
- **Honest status headers:** Until 100% of contract checkboxes are verified `[x]`, never declare "DONE" — lead with `STATUS: PARTIAL (X/Y — Z% complete)`, `STATUS: CHECKPOINT (X/Y)`, or `STATUS: BLOCKED — <exact blocker>`. Execute huge builds milestone-by-milestone (with `/goal` or an independent verifier pass per milestone).

## 12. Enterprise UI/UX Zero-Defect Architecture (`ui-gate` v4 + `visual-check` v3 + `impeccable-bridge` + `prod-gate` Lock #9)
- **Why prose UI rules and v2/v3 gates missed severe live bugs:** Unlayered CSS rules after `@import "tailwindcss"` silently beat `@layer utilities` and wipe `<main>` padding to `0px`; React SPAs set `dir="rtl"` dynamically so static per-file RTL checks never fired; `visual-check` v2 stopped on unauthenticated login screens; `impeccable detect <url>` crashed under Ubuntu 24.04 AppArmor (`kernel.apparmor_restrict_unprivileged_userns=1`) and silently failed open on Antigravity hook schema mismatches; and multi-screen UI dumps bypassed senior UI model routing and high-res screenshot inspection.
- **Static & Compiled CSS Enforcement (`ui-gate.mjs` v4 + `ui-audit.mjs` v4):** Hard-blocks `TAILWIND_V4_UNLAYERED_OVERRIDE`, `UNSAFE_RAW_SAFE_AREA_PADDING`, `NO_RAW_NATIVE_SELECT_WALL`, project-level React RTL checks (`RTL_REACT_PHYSICAL_TAILWIND`, `RTL_PERSIAN_FONT_MONO`, `RTL_HARDCODED_ENGLISH_IN_I18N`), `NO_RAW_INTERNAL_ID_PRIMARY`, `NO_PRIMARY_BUTTON_SPAM`, and `NO_DOUBLE_ELEVATION` across source files and compiled `dist/assets/*.css` bundles; eliminates inflated Grade A scores on broken apps.
- **Authenticated Multi-Route Visual Proof (`visual-check.mjs` v3):** Traverses all authenticated nav routes (`--auth-script`, `--click-nav`, `--dark`, `--rtl`, `--toggle-rtl`), hard-fails login-wall-only admin runs (`VISUAL_LOGIN_WALL_ONLY`), checks `<main>` padding & edge gaps (`VISUAL_ZERO_CONTENT_PADDING` / `VISUAL_EDGE_FLUSH_CONTROL`), real WCAG 2.2 AA contrast (`VISUAL_LOW_CONTRAST`), raw prefixed ID headlines (`VISUAL_RAW_ID_HEADLINE`), Persian monospace numerals & untranslated RTL copy, primary-CTA spam, native `<select>`s, and writes tamper-evident `visual-receipt.json` (with PNG SHA-256 hashes).
- **Impeccable Bridge & OpenCode Parity (`impeccable-bridge.mjs` + `opencode-ui-gate-plugin.js`):** Translates Antigravity/Cursor hook payloads into valid strict protojson, wraps Linux AppArmor Chromium with an ephemeral `--no-sandbox` shim on `--detect-url`, and closes OpenCode's unguarded UI write path.
- **Mechanical Workflow Lock (`prod-gate.mjs` Lock #9A–E):** Enforces reading `DESIGN_STANDARD.md`/`PRODUCT.md` + `craft-floor.md` before UI edits (9A), gates major UI delegations onto the configured senior UI model in `~/.config/ui-gate/policy.json` (9B), blocks creating screen #3+ before proving flagship screen(s) (9C), and blocks `Stop` without a fresh authenticated passing `visual-receipt.json` + high-res (`MediaResolution !== "low"`) PNG inspection (9D–E).

## 13. High-Speed, Zero-Skip, Production-Secure CI/CD Pipelines (`ci-cd-pipelines`)
- **Canonical skill:** `~/.agents/skills/ci-cd-pipelines/SKILL.md` + `references/stack-patterns.md` (synced to all 8 AI CLIs & T3 accounts via `CORE_SKILLS` in `sync-all-providers.{sh,mjs}`).
- **Zero-skip speedup principle:** Never trade test/lint/security coverage for speed. Measure real traces + runner `nproc`/`free -h`/`config.toml` first; most 20–60 min CI jobs are 75–90% repeated `apt-get`/install/compile/zip-cache waste and swap thrashing.
- **Core structural wins:** Pre-bake tooling into `changes:`-scoped `:ci-base` / `:php-base` / `:verify-base` images (with slow C++/extension compiles BEFORE fast-changing layers); point caches directly at persistent runner `/cache/<repo>` volumes with `flock`/atomic-`mv` instead of zip caches; collapse fragmented tiny jobs and parallelize inside jobs (`pytest -n`, ParaTest `--parallel`, `pint --parallel`, `eslint --concurrency auto`, `docker buildx bake`); kill literal test sleeps, barrel-import bombs (`@mui/icons-material`), 2-pass `terser`/Brotli-11, and 2.7 GB CUDA wheel copies on CPU runners (while keeping full locked `pip-audit` via `uv export`).
- **Runner & rollout hygiene:** Size `concurrent` and `limit` to physical CI cores and 80% RAM ceiling so Linux never swap-thrashes; cancel dead already-failed pipelines so they never starve healthy MRs; use `resource_group` on builds/deploys; batch SSH deploys over pinned `known_hosts` with atomic `0600` `.env` and live post-deploy healthchecks; verify both cold-cache and warm-cache timings honestly.
