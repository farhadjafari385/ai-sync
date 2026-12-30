# Hard and Soft Locks & Enforcement Matrix

Snapshot of every mechanical gate, git hook, systemd unit, global ignore rule, and policy standard gathered in `02-hard-and-soft-locks-and-hooks/` (37 files, 271,101 bytes).

## 1. Core Mechanical Gates

| Gate | Script & Standard | Mode | Key Rules Enforced |
| --- | --- | --- | --- |
| **PROD-GATE** | `gates/prod-gate/prod-gate.mjs` + `compaction-guard.mjs` + `PROD_SAFETY_STANDARD.md` | Hard (`deny`), Human Gate (`ask` / `force_ask` in bundled safe default), Self-test `221/221` (+ `compaction-guard` self-test) | Blocks `rm -rf /`, force-push to `main`/`master`/`production`, non-SQLite `migrate:fresh`/`db:wipe`/`DROP DATABASE`/`php artisan test`, `DIFFUSION_*_OFFLOAD=none`, `CHANGE_ME`/localhost prod builds. Enforces two-bucket proof, Core-Proof Lock, Lock #6 skill prereq & blind `html_render` block, Lock #7 pre-commit anti-leak & anti-third-party-redistribution lock, **Lock #8 Full-Plan Delivery Contract** (`DELIVERY_CONTRACT.md` unchecked-item block, `CONTRACT_SCOPE_SHRINK`, `update_steps`/`TodoWrite`/`update_plan` completion check, diff-aware `UNFINISHED_STUB_CODE`, `PREMATURE_DONE_DEFERRAL`, meaningful verification filter, bounded 3-retry Stop breaker), and **Lock #9 Enterprise UI/UX Mechanical Governance** (9A craft-floor/contract prereq, 9B `UI_DELEGATE_WEAK_MODEL` senior-model routing via `policy.json`, 9C `UI_FLAGSHIP_GATE_UNAPPROVED` blocking screen #3+ before flagship visual receipt, 9D `UNVERIFIED_UI_VISUAL_RECEIPT` / `UNAUTHENTICATED_UI_RECEIPT` / `LOW_RES_UI_INSPECTION` blocking low-res PNG rubber-stamping on Stop). |
| **UI-GATE v4** | `gates/ui-gate/ui-gate.mjs` + `visual-check.mjs` v3 + `impeccable-bridge.mjs` + `ui-audit.mjs` v4 + `ui-init.mjs` v4 + `policy.json` + `DESIGN_STANDARD.md` v4 | Hard (`PreToolUse`, `Stop`, `pre-commit`, `pre-push`, OpenCode plugin) + Global CLIs (`ui-audit`, `ui-init`), Self-test `40/40` + `visual-check` `25/25` + `impeccable-bridge` `7/7` | Blocks AI-slop, WordPress/CRUD slop, **Tailwind CSS v4 unlayered rules overriding `@layer utilities`** (`TAILWIND_V4_UNLAYERED_OVERRIDE`), raw `padding: env(safe-area-inset-*)` wiping padding (`UNSAFE_RAW_SAFE_AREA_PADDING`), raw native `<select>` walls (`NO_RAW_NATIVE_SELECT_WALL`), project-aware React RTL physical Tailwind classes / `font-mono` breaking Persian numerals / hardcoded English in i18n views, raw prefixed hex IDs (`NO_RAW_INTERNAL_ID_PRIMARY`), `variant="primary"` inside `.map()` loops (`NO_PRIMARY_BUTTON_SPAM`), double elevation (`NO_DOUBLE_ELEVATION`), and compiled `dist/assets/*.css` unlayered overrides. `visual-check.mjs` v3 enforces authenticated multi-route traversal (`VISUAL_LOGIN_WALL_ONLY`), `<main>` content padding & edge breathing room (`VISUAL_ZERO_CONTENT_PADDING`, `VISUAL_EDGE_FLUSH_CONTROL`), WCAG 2.2 AA computed contrast (`VISUAL_LOW_CONTRAST`), Persian/RTL numeral/English checks, primary-CTA spam, degenerate single-bar charts, and writes tamper-evident `visual-receipt.json`. |
| **GRAPHIFY-GATE** | `gates/graphify-gate/graphify-gate.mjs` + `GRAPHIFY_STANDARD.md` | One-time Deny/Redirect + `SessionStart`/`PreToolUse`/`PostToolUse`, Self-test `21/21` | Performs a one-time redirect/deny on broad `grep`/`rg`/`find` toward `graphify` MCP/CLI when `graphify-out/graph.json` exists in cwd or a parent dir. Escape hatches: `GRAPHIFY_GATE_DISABLE=1`, `GRAPHIFY_SKIP_HOOK=1`. |
| **Impeccable + Bridge** | `gates/ui-gate/impeccable-bridge.mjs` + locally installed upstream `impeccable` | PostToolUse + Stop + `--detect-url` | Translates Antigravity/Cursor hook payloads into Impeccable's schema and returns strict Antigravity protojson (`{"decision":"continue"}` on Stop), plus fixes Ubuntu 24.04 AppArmor Chromium sandbox crashes on `impeccable detect <url>`. |
| **OpenCode UI & Graphify Plugins** | `gates/opencode-ui-gate-plugin.js` + `gates/opencode-graphify-plugin.js` | Hard UI gate (`execute.after`) + Graphify reminder (`execute.before`) | Runs `ui-gate.mjs --file` on OpenCode UI file edits and prepends Graphify reminders before shell searches when indexed. |
| **OpenClaw Token Guard** | `gates/openclaw-token-guard/` | Reference plugin | Archived token-guard plugin. |

## 2. Global Git Hooks & Ignore Rules (`core.hooksPath`)

Global `~/.gitconfig` sets `core.hooksPath` to `$HOME/.config/ui-gate/git-hooks/`.

| File | Behavior |
| --- | --- |
| `pre-commit` | Runs `ui-gate.mjs --git-staged` and `prod-gate.mjs --git-staged`, then chains to repo `.git/hooks/pre-commit` if executable. |
| `pre-push` | Runs `git-lfs` when present, chains to repo `.githooks/pre-push` (or a lightweight stack fallback when no repo hook exists — repos without a custom `.githooks/pre-push` should add one for full security/test parity), caches clean working trees, logs emergency bypasses (`PRE_PUSH_BYPASS_REASON`). |
| `post-commit`, `post-checkout`, `post-merge`, `post-rewrite` | Delegate to `$HOME/.config/graphify-gate/git-post-hook.sh` to run detached `graphify update .` on the repo and parent workspace graph (falls back to `python3` if uv venv python missing). |
| `systemd-and-git-wiring/git-global-ignore` | Contains `**/.claude/settings.local.json` and `graphify-out/` (ensured idempotently by `install.sh`). |

## 3. Provider Hook Coverage

| Provider | Config File in Bundle | Hooks Wired |
| --- | --- | --- |
| **Claude Code** | `provider-hook-configs/claude-settings.json` | `SessionStart` (`impeccable`, `sync-all-providers.sh`, `graphify-gate`), `PreToolUse` (`ui-gate`, `prod-gate`), `PostToolUse` (`impeccable`, `prod-gate`), `Stop` (`impeccable`, `ui-gate`, `prod-gate`). Proxy env vars stripped. |
| **Secondary Claude** | `provider-hook-configs/claude_own-settings.json` | Same hook wiring plus `enabledPlugins` and `extraKnownMarketplaces` (proxy env vars stripped). |
| **Codex CLI** | `provider-hook-configs/codex-hooks.json` | `SessionStart` (`sync-all-providers.sh`), `PreToolUse` (`ui-gate`, `prod-gate`), `PostToolUse` (`impeccable`, `prod-gate`), `Stop` (`impeccable`, `ui-gate`, `prod-gate`). |
| **Gemini / Antigravity** | `provider-hook-configs/gemini-antigravity-hooks.json` | `SessionStart` (`sync-all-providers.sh --json`, `graphify-gate`), `PreToolUse` (`ui-gate`, `prod-gate`, `graphify-gate`), `PostToolUse` (`impeccable`, `prod-gate`, `graphify-gate`), `Stop` (`impeccable`, `ui-gate`, `prod-gate`). |
| **Gemini CLI (standalone)** | `provider-hook-configs/gemini-cli-settings.json` | `BeforeTool` (`graphify hook-guard gemini`) + `graphify` MCP server. |
| **Cursor** | `provider-hook-configs/cursor-hooks.json` | `beforeToolUse` (`ui-gate`, `prod-gate`), `postToolUse` (`impeccable`, `prod-gate`), `stop` (`ui-gate`, `prod-gate`). |

## 4. Background Automation (Systemd User Units)

| Unit | Purpose |
| --- | --- |
| `prod-gate-sync.path` | Watches `$HOME/.t3/userdata/providers/antigravity` and triggers `prod-gate-sync.service` on account changes. |
| `prod-gate-sync.service` | Oneshot running `$HOME/.config/prod-gate/sync-all-providers.sh`. |
| `graphify-refresh.service` | Idle-priority oneshot running `$HOME/.local/bin/graphify-sync-all`. |
| `graphify-refresh.timer` | Triggers `graphify-refresh.service` 10 min after boot and hourly thereafter. |

## 5. Strict Engineering Rules (17 Laws) — Mechanical vs Soft Enforcement Matrix

None of the 17 laws is 100% mechanically guaranteed across every AI provider/CLI; **10 laws have partial mechanical enforcement** where hooks are wired, and **7 laws remain prompt-governed (soft)** via global MD/MDC rules and `strict-engineering-rules/SKILL.md`:

| Law(s) | Enforcement | Scope & Known Limitations |
| --- | --- | --- |
| **#1 Never guess** | Partial | `graphify-gate` redirects broad searches once when indexed; verifying exact source files remains agent discipline. |
| **#2 Done = proven**, **#5 Never miss anything**, **#7 Grounded confidence** | Partial (Strong) | `prod-gate` Lock #8 Stop hook enforces `DELIVERY_CONTRACT.md` completion & anti-scope-shrink, `update_steps`/`TodoWrite`/`update_plan` completion, diff-aware TODO/stub/`NotImplemented`/`"Coming soon"` scanning on session-authored source files, anti-silent-deferral ("Done + Phase 2"), meaningful post-edit verification (rejecting `ls`/`git status` spoofing), and media inspection; still cannot prove semantic business correctness without tests. |
| **#4 Runtime certainty**, **#17 Production-grade default** | Partial | Hard `deny` rules block catastrophic wipes, force-push main/master/prod, non-SQLite resets, and `DIFFUSION_*_OFFLOAD=none`; bundled `prod-gate.mjs` also enforces `force_ask` on prod mutations and core-proof entrypoints. |
| **#6 Never break anything** | Partial | Global `pre-commit` (`ui-gate` + `prod-gate`) and `pre-push` hooks guard regressions; repos without `.githooks/pre-push` rely on lightweight fallback checks. |
| **#10 Security first** | Partial | Blocks staged private keys, `.env` files, and selected destructive commands; HTML report generator auto-redacts common tokens/cookies/keys; not a full SAST/DAST scanner. |
| **#13 UI/UX & design system**, **#14 Relevant skills** | Strong (Mechanical — UI-GATE v4 + VISUAL-CHECK v3 + Lock #9) | `ui-gate` v4 + `impeccable-bridge` + OpenCode `ui-gate` plugin + Git `pre-commit`/`pre-push` enforce Tailwind v4 `@layer`, zero raw `<select>` walls, project-level RTL, single primary CTA, and no double elevation; `visual-check` v3 enforces authenticated multi-route traversal, `<main>` padding, WCAG AA contrast, RTL numeral glyphs, and tamper-evident `visual-receipt.json`; `prod-gate` Lock #9 enforces craft-floor skill prereqs, senior UI model routing (`UI_DELEGATE_WEAK_MODEL`), 1-flagship-screen-first (`UI_FLAGSHIP_GATE_UNAPPROVED`), and high-res PNG + receipt Stop verification (`LOW_RES_UI_INSPECTION`). |
| **#3, #8, #9, #11, #12, #15, #16** | Soft (Prompt) | No-unnecessary-questions, concise formatting, cross-service E2E traversal, cross-team handoffs, per-test HTML report invocation, zero over-engineering, and simplest best-practice choice are enforced via always-loaded global instructions and `strict-engineering-rules/SKILL.md`. |

**Provider hook gaps to be aware of:** Standalone Gemini CLI wires Graphify `BeforeTool` only (no prod/UI hooks); OpenCode wires Graphify reminder plugin only (no pre/post/stop prod/UI hooks); Codex has prod/UI/Impeccable hooks but no Graphify event hook; Cursor has prod/UI/Impeccable hooks + `alwaysApply` rule but no Graphify session hook; OpenClaw uses `token-guard` for budget/polling limits and places strict rules at the top of each workspace `AGENTS.md`.

## 6. Portability & Privacy Notes
- All personal paths, usernames, company/project names, synced-account UUIDs, and test fixtures in the bundled `prod-gate.mjs`, OpenClaw workspaces, and `MANIFEST.json` are anonymized (`/home/user`, `app`, `ai-engine`, `www.example.com`, `<claude-account-*>`) while preserving all 147/147 self-test assertions.
- Config templates use `__HOME__`, `__USER__`, `__NODE_BIN__`, and `__CHROME_BIN__` placeholders expanded at install time by `install.sh`.
