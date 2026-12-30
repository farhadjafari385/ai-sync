# Hard and Soft Locks & Enforcement Matrix

Snapshot of every mechanical gate, git hook, systemd unit, global ignore rule, and policy standard gathered in `02-hard-and-soft-locks-and-hooks/` (37 files, 271,101 bytes).

## 1. Core Mechanical Gates

| Gate | Script & Standard | Mode | Key Rules Enforced |
| --- | --- | --- | --- |
| **PROD-GATE** | `gates/prod-gate/prod-gate.mjs` + `compaction-guard.mjs` + `PROD_SAFETY_STANDARD.md` | Hard (`deny`), Human Gate (`ask` / `force_ask` in bundled safe default), Self-test `194/194` (+ `compaction-guard` self-test) | Blocks `rm -rf /`, force-push to `main`/`master`/`production`, non-SQLite `migrate:fresh`/`db:wipe`/`DROP DATABASE`/`php artisan test`, `DIFFUSION_*_OFFLOAD=none`, `CHANGE_ME`/localhost prod builds. Enforces two-bucket proof, Core-Proof Lock, Lock #6 skill prereq & blind `html_render` block, Lock #7 pre-commit anti-leak & anti-third-party-redistribution lock, **Lock #8 Full-Plan Delivery Contract (`DELIVERY_CONTRACT.md` unchecked-item block, anti-scope-shrink `CONTRACT_SCOPE_SHRINK`, `update_steps`/`TodoWrite`/`update_plan` completion check, diff-aware `UNFINISHED_STUB_CODE` TODO/NotImplemented/"Coming soon" scanner, `PREMATURE_DONE_DEFERRAL` "Done + Phase 2" lie block, meaningful verification filter banning `ls`/`git status` spoofing, bounded 3-retry Stop circuit breaker, `--check-contract` CLI)**, UI delegation brief check, visual/media `read_file` checks, and `compaction-guard.mjs` (`decision: "continue"` on Antigravity Stop). |
| **UI-GATE v3** | `gates/ui-gate/ui-gate.mjs` + `visual-check.mjs` + `ui-audit.mjs` + `ui-init.mjs` + `DESIGN_STANDARD.md` | Hard (`PreToolUse`, `Stop`, `pre-commit`) + Global CLIs (`ui-audit`, `ui-init`), Self-test `19/19` | Blocks AI-slop (emoji UI chrome, purple/indigo gradients, `bg-clip-text`, neon glows, excessive `backdrop-filter`, `Lorem ipsum`, `Inter`-only defaults, `<div onClick>`, `outline: none` without `:focus-visible`, `window.alert/confirm/prompt/speechSynthesis`, RTL physical `left`/`right` leaks) AND WordPress/CRUD slop (`availability ?? "in_stock"`, raw UUID primary table cells, `--audit-project` checks for >1,500 LOC raw CSS with 0 UI lib, CSS selector collisions, competing `design/` systems, synthetic mock PNGs, DOM-freezing `.outerHTML` tests). `visual-check.mjs` v2 verifies `1440px` & `390px` overflow, text collisions, broken/synthetic solid-box `<img>`, raw UUID table cells, typography ratio, and saves PNGs (`--out-dir`). |
| **GRAPHIFY-GATE** | `gates/graphify-gate/graphify-gate.mjs` + `GRAPHIFY_STANDARD.md` | One-time Deny/Redirect + `SessionStart`/`PreToolUse`/`PostToolUse`, Self-test `21/21` | Performs a one-time redirect/deny on broad `grep`/`rg`/`find` toward `graphify` MCP/CLI when `graphify-out/graph.json` exists in cwd or a parent dir. Escape hatches: `GRAPHIFY_GATE_DISABLE=1`, `GRAPHIFY_SKIP_HOOK=1`. |
| **Impeccable** | CLI-specific `scripts/impeccable hook` | PostToolUse + Stop | Immediate-tier checks on UI edits and full-rule deep pass on `Stop`. |
| **OpenCode Graphify Plugin** | `gates/opencode-graphify-plugin.js` | Soft reminder (`execute.before`) | Prepends a Graphify reminder before the first shell command when a project/parent `graphify-out/graph.json` exists. |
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
| **#13 UI/UX & design system**, **#14 Relevant skills** | Partial | `ui-gate` + `impeccable` lint UI writes; `prod-gate` guards substantial web UI edits (`800` new / `2,000` edit chars) and UI-authoring delegation briefs (`product-design-ui-ux`, `impeccable`, `taste-skill`). Non-UI and read-only delegations rely on prompt discipline for `strict-engineering-rules`. |
| **#3, #8, #9, #11, #12, #15, #16** | Soft (Prompt) | No-unnecessary-questions, concise formatting, cross-service E2E traversal, cross-team handoffs, per-test HTML report invocation, zero over-engineering, and simplest best-practice choice are enforced via always-loaded global instructions and `strict-engineering-rules/SKILL.md`. |

**Provider hook gaps to be aware of:** Standalone Gemini CLI wires Graphify `BeforeTool` only (no prod/UI hooks); OpenCode wires Graphify reminder plugin only (no pre/post/stop prod/UI hooks); Codex has prod/UI/Impeccable hooks but no Graphify event hook; Cursor has prod/UI/Impeccable hooks + `alwaysApply` rule but no Graphify session hook; OpenClaw uses `token-guard` for budget/polling limits and places strict rules at the top of each workspace `AGENTS.md`.

## 6. Portability & Privacy Notes
- All personal paths, usernames, company/project names, synced-account UUIDs, and test fixtures in the bundled `prod-gate.mjs`, OpenClaw workspaces, and `MANIFEST.json` are anonymized (`/home/user`, `app`, `ai-engine`, `www.example.com`, `<claude-account-*>`) while preserving all 147/147 self-test assertions.
- Config templates use `__HOME__`, `__USER__`, `__NODE_BIN__`, and `__CHROME_BIN__` placeholders expanded at install time by `install.sh`.
