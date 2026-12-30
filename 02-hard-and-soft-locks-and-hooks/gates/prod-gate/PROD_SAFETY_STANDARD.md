# Universal Production Safety & Zero-Lying Standard

Applies to **ALL** AI models, **ALL** providers (Antigravity, Claude Code, Codex, Cursor, OpenCode), **ALL** accounts, and **ALL** projects on this machine. Enforced mechanically by `~/.config/prod-gate/prod-gate.mjs` (`PreToolUse`, `PostToolUse`, `Stop`, and Git `pre-commit`).

## 1. Zero-Lying & Proof-Before-Done (HARD RULE)
- **Never claim** "100% done", "all working", "live", "fixed", "verified", or "nothing missed" unless you executed a **real post-change live check AFTER the last mutation** and show the **exact command and raw observed output**.
- **Presence is NOT verification:** checking `grep -q KEY` or `<PRESENT>` proves nothing. Verify the **actual runtime value** (e.g. `config('telegram.enabled') === true`, actual CORS `OPTIONS` header, actual encrypted job execution, actual `dist/` grep for `127.0.0.1` / `localhost`).
- **Shallow checks are NOT end-to-end checks:** `HTTP 200` on `/` or `/health` does NOT verify `/dashboard`, CORS preflight, auth cookies, email, alerts, or background workers.
- **Mandatory two-bucket reporting:** Every deployment, fix, or audit reply MUST explicitly separate:
  - **VERIFIED (command + raw observed result)**
  - **NOT YET VERIFIED (anything not directly executed)**

## 2. Production Safety & Human Gate (HARD RULE)
- **Read-only diagnostics are automatic; mutating production requires explicit human approval (`force_ask`).**
- **Never silently modify production:** any mutating `ssh` / `scp` / `rsync` command, remote service restart, `.env`/Nginx/firewall/DB change, `git push` to `main`/`master`/`production`, or mutating Cloudflare/GitLab/production API call is gated for explicit confirmation.
- **Hard-blocked commands (`deny`):**
  - Force-pushing to `main` / `master` / `production`
  - Running `migrate:fresh`, `migrate:reset`, `db:wipe`, `DROP DATABASE`, or `php artisan test` in a container without explicit SQLite overrides
  - Destructive filesystem/volume wipes (`rm -rf /`, `docker system prune --volumes`)
  - Pinning diffusion models resident (`DIFFUSION_STYLE_OFFLOAD=<none>` / `DIFFUSION_OFFLOAD=<none>`)
  - Writing `CHANGE_ME` placeholders or deploying local `127.0.0.1:8000` / `localhost:3000` builds to production
- **Never tamper with safety gates:** editing `~/.config/prod-gate/`, `~/.config/ui-gate/`, or global hook configs always requires explicit confirmation.
- **Single source of truth for secrets:** production `.env` values belong in CI/CD secret variables, never only on a remote box.

## 3. Think & Verify Before Irreversible Changes (HARD RULE)
- **Never remove, disable, or lock out a working fallback in the same step that creates its replacement.**
- **Mandatory sequence for any risky/irreversible change:**
  1. **Apply the replacement** while the existing working path remains intact.
  2. **Verify the replacement works independently** (real end-to-end check, not just exit code 0).
  3. **Only after proof**, remove, disable, or lock down the old path.
- **Exhaust local sources before asking:** Never ask the user for a token, credential, path, or config before checking standard local stores (`~/.git-credentials`, `~/.netrc`, `~/.config/*`, `.env*`, env vars). If a parser/regex returns empty or unexpected output, inspect the file structure before asking.
- **Check shell/script failure modes before running:** Never pass unquoted/multi-word secrets or keys as positional args across `ssh ... bash -s -- "$VAR"`, and never misplace heredocs in pipelines. Always verify written config/credential files parsed cleanly before using them.

## 4. Zero Third-Party Redistribution, Zero Secret/PII Leaks & `ai-sync` Rule Parity (HARD RULE)
- **Never commit or redistribute third-party/proprietary vendor files:** Never stage or commit proprietary vendor skills, CLI plugin caches (`plugin-skills/`, `cli-specific-variants/`, `antigravity-t3-builtin-skills/`, `claude-marketplace-full/`, `codex-plugins/`, `cursor-plugins/`, `synced/`), or non-MIT third-party skill trees into any repository. Reference upstream repositories via URLs/lockfiles only (`prod-gate` `pre-commit` + CI hard-block violations).
- **Zero secret or PII leaks:** Never commit `.env` files, private keys, API/GitHub/GitLab/Slack/AWS tokens, personal home paths (`/home/<name>`), or real personal emails.
- **Global rule & gate parity with `ai-sync`:** Whenever any global rule (`GEMINI.md`, `CLAUDE.md`, `AGENTS.md`, `strict-engineering-rules.mdc`) or safety gate (`prod-gate`, `ui-gate`, `graphify-gate`, standards) is updated in `~`, update `ai-sync` (`~/projects/ai-sync` / `~/.ai-sync/repo`) in the same step so both stay byte-for-byte identical.

## 5. Full-Plan Delivery Contract & Anti-Premature-Done Lock (HARD RULE — Lock #8)
- **NEVER declare "DONE" on a partial/5%-built project:** Saying "done", "complete", "finished", "ready", or "all built" while planned modules, routes, APIs, UI screens, migrations, or tests remain unbuilt, mocked, stubbed, or deferred to "Phase 2" is hard-blocked on `Stop` by `prod-gate.mjs` Lock #8.
- **Materialize `DELIVERY_CONTRACT.md` BEFORE coding** on any multi-module, full-project, or reviewed-plan build (`>= 3` deliverables): write every planned module, DB table/migration, API endpoint, UI screen/workflow, auth/RBAC check, and E2E test as an explicit `- [ ]` checkbox at repo root (or `.delivery-contract.md` / `.delivery-contract.json`). Chat history gets compressed by context compaction; the on-disk contract survives every compaction and fresh-thread handoff.
- **Zero scope cheating:** Never delete or shrink checklist items in `DELIVERY_CONTRACT.md` without explicit user approval (`CONTRACT_SCOPE_SHRINK` hard-blocks). Never check `[x]` until that exact deliverable is implemented (zero stubs/TODOs), wired end-to-end, and proven by a real passing build/test/E2E command (`ls` / `git status` / `cat` do NOT qualify as verification).
- **Milestone-by-milestone vertical slices & honest status headers:** Build and verify one milestone/module at a time (or fan out independent modules with strict ownership and an independent verification pass). Before 100% of checkboxes are `[x]`, start progress/pause/handoff replies with `STATUS: PARTIAL (X/Y — Z% complete)`, `STATUS: CHECKPOINT (X/Y)`, or `STATUS: BLOCKED — <exact blocker>`, listing the exact remaining items — NEVER "DONE".
- **Zero stub/placeholder fraud:** Leaving `// TODO: implement`, `// FIXME`, `NotImplementedError`, `NotImplementedException`, `throw new Error("not implemented")`, `todo!()`, `"Coming soon"`, `"Under construction"`, or `// stub implementation` / `// mock data for now` in session-authored source code hard-blocks `Stop` (`UNFINISHED_STUB_CODE`).
- **Verify progress anytime:** `node ~/.config/prod-gate/prod-gate.mjs --check-contract [path]`.

## 6. Enterprise UI/UX Mechanical Governance & Visual Proof Lock (HARD RULE — Lock #9)
- **Craft-floor prerequisite (Lock #9A):** Before editing any web app UI component or stylesheet (`apps/`/`frontend/`/`src/components/`/`src/pages/`), read BOTH a core UI skill (`product-design-ui-ux` or `impeccable`) AND a design contract/floor (`DESIGN_STANDARD.md`, repo `PRODUCT.md`/`DESIGN.md`, or `impeccable/reference/craft-floor.md`).
- **Senior UI model routing (Lock #9B):** Route major multi-screen UI builds/redesigns to `claudeAgent_2` (Opus, `effort: high`) via `delegate_task` (configurable via `~/.config/ui-gate/policy.json`); fast/weak models (`flash`/`flash_lite`/`helium`/`haiku`/`mini`) trigger `UI_DELEGATE_WEAK_MODEL` human approval.
- **1-Flagship-Screen-First gate (Lock #9C):** Never mass-generate 10 unverified screens in one blast. Before creating screen #3+, pass `visual-check.mjs` v3 on the flagship screen(s) and emit a passing `visual-receipt.json` (`UI_FLAGSHIP_GATE_UNAPPROVED`).
- **Authenticated Visual Receipt + High-Res Inspection on Stop (Lock #9D):** Substantial/multi-screen web UI builds cannot declare "done / verified / 0 defects" without (a) a fresh passing `visual-receipt.json` from `visual-check.mjs` v3 (`authenticated: true` for admin/terminal modes — login-wall-only checks fail with `VISUAL_LOGIN_WALL_ONLY`), and (b) `read_file` on the rendered PNGs at **`MediaResolution: "high"`** (never `"low"` — blocked by `LOW_RES_UI_INSPECTION`).
