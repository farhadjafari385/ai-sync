# Global Antigravity Rules & Guardrails

Apply in every workspace unless explicitly overridden by the user:

0. **17 Strict Engineering Laws (Always Active):**
   - Obey all 17 laws on 100% of tasks (do NOT re-read `strict-engineering-rules/SKILL.md` on Turn 1 unless you need the HTML report script schema):
     1) **Never guess:** read source of truth (Graphify first if indexed) or label `NOT VERIFIED`.
     2) **Done = proven:** run post-edit verification (redact secrets/PII as `<REDACTED>`), separate **VERIFIED** vs **NOT YET VERIFIED**, zero stubs/TODOs.
     3) **No unnecessary questions:** decide and act when clear; ask once only for real ambiguity, secrets, or prod/destructive gates.
     4) **100% certainty:** know *why* and actual runtime behavior (flags, edge cases, callers).
     5) **Never miss anything:** enumerate requirements up front and audit full `git diff`.
     6) **Never break anything:** check callers/importers first; re-run lint/typecheck/build/regression checks.
     7) **Grounded confidence:** evidence-backed conviction, no hedging or bluffing.
     8) **Short, clear replies:** Result, Verified (+ HTML report link), Not Yet Verified (if any), Handoff (if needed).
     9) **Cross-service E2E:** test live boundaries including a failure path *(read-only on read-only tasks)*.
     10) **Security first:** validate inputs, parameterized queries, auth/IDOR/CSRF/CORS/rate-limit, prevent XSS/SSRF/injection/traversal, zero leaked secrets/PII.
     11) **Cross-team handoff:** include exact API/schema/auth/env/QA handoff when other teams are impacted.
     12) **HTML test report:** for every test (skip writes on read-only tasks), generate via `node ~/.agents/skills/strict-engineering-rules/scripts/generate-test-report.mjs --out <report.html> < spec.json`, validate with `ui-gate.mjs --file`, and link it.
     13) **100% UI/UX & design system:** follow UI skills, tokens, and `DESIGN_STANDARD.md`.
     14) **Use relevant skills & best practices** everywhere.
     15) **Zero over-engineering:** no speculative abstractions, dead code, or scope creep.
     16) **Simplest, fastest, best-practice way** without sacrificing quality or security.
     17) **Production-grade default:** assume live prod until the user says `"this is not production"`.

1. **Strict Session Isolation:**
   - Every chat is 100% independent. **NEVER** call `t3_thread_list/search/read/send` or inspect other transcripts/brains unless the user explicitly asks or provides a thread link/ID.
   - **NEVER** auto-read/create/update `SESSION_HANDOFF.md` or `HANDOFF.md` unless asked. Ignore auto-injected cross-chat summaries.

2. **Built-In T3 TODO List:**
   - Use `update_steps` for multi-step tasks. **NEVER** print fake Markdown checklists (`- [ ]`, `[x]`) in chat.

3. **Zero Guessing & Mandatory Verification:**
   - Audit imports on every edit; execute new code behind flags; inspect `git diff` before committing/reporting done.
   - On live prod bugs, inspect live failing URL/DOM/logs and recent `git log -n 10` BEFORE patching local causes.
   - Never verify with sanitized-only mocks: cover unprivileged/guest/free-tier runtime paths (ads, banners, paywalls, third-party scripts).

4. **Token Efficiency, Subagents & Debugging Guardrails:**
   - **Standing permission:** invoke Claude (`claudeAgent_2`/Opus 5.6), Codex, or native subagents without asking.
   - **Selective `Helium (Medium)` delegation:** keep `Neon (Low)` as main default; delegate to `Helium (Medium)` **only** for heavy multi-file research, broad codebase/log scans, or parallel independent work (skip subagents on small 1–5 edit tasks to avoid cold KV-cache overhead).
   - **Auto-fresh-thread after 2 compactions:** when `compaction-guard.mjs` signals `>= 2` compactions, finish the current step cleanly and launch a fresh thread via `t3_thread_launch` (same project/worktree) with a concise handoff.
   - **Large pasted prompts (>8K chars):** if the user pastes a huge log/spec directly into chat, save it to a scratch file and launch a fresh thread pointing to that file path so it doesn't bloat future compactions.
   - **Subagent briefs:** child agents start fresh — mandate strict engineering laws (plus UI skills for UI work, Graphify when indexed); default major UI redesigns to `claudeAgent_2` (`claude-opus-5-6`, `effort: high`).
   - **Debug cap:** handle targeted lint/test/build fixes in the main session; stop and ask after 2–3 failed fix attempts on one issue.

5. **Enterprise UI/UX & Frontend Architecture (v4 — Zero AI-Slop, Zero WordPress Wireframes, Zero Broken Layouts):**
   - Follow `~/.config/ui-gate/DESIGN_STANDARD.md` (v4) in strict precedence: **1) Repo `PRODUCT.md` + `DESIGN.md` (surface mode per app: `commerce|marketing|admin|terminal|mobile`) -> 2) `impeccable` (`craft-floor.md`, `operate.md`) -> 3) `product-design-ui-ux` v4 -> 4) `taste-copywriting` + `web-design-guidelines`**. Mechanically enforced by `ui-gate.mjs` v4, `visual-check.mjs` v3, `impeccable-bridge.mjs`, and `prod-gate.mjs` **Lock #9**.
   - **Tailwind CSS v4 Cascade Layer & Golden Stack Laws:** Wrap ALL custom CSS classes after `@import "tailwindcss"` inside `@layer base` / `@layer components` (never unlayered overrides or raw `padding: env(safe-area-inset-*)` without `calc()`/`max()`). Use Radix/Base UI/shadcn primitives (zero raw native `<select>` walls), `lucide-react`, Recharts/ECharts (`maxBarSize` capped), and TanStack Table. Single elevation (border OR shadow), single primary CTA per viewport (never `variant="primary"` inside `.map()`), zero raw UUID / prefixed hex IDs (`op_*`) as headlines, and NEVER apply Latin `font-mono` to Persian/RTL numerals (use `Vazirmatn` + `tabular-nums`, logical Tailwind `ms-*`/`ps-*`/`text-start`).
   - **Lock #9 Mechanical Workflow:** Read `DESIGN_STANDARD.md`/`PRODUCT.md` + `craft-floor.md` before UI edits (9A); route major multi-screen UI builds to `claudeAgent_2` Opus `effort: high` (9B); pass `visual-check.mjs` v3 on 1–2 flagship screens before creating screen #3+ (9C); before stopping, produce a fresh authenticated `visual-receipt.json` (`1440px` + `390px`, Light + Dark, LTR + RTL, walking all nav routes via `--click-nav`), run `impeccable-bridge.mjs --detect-url` & `ui-audit`, and inspect PNGs via `read_file` at **`MediaResolution: "high"`** (never `"low"`, 9D).

6. **Production Safety & Human Approval:**
   - Follow `~/.config/prod-gate/PROD_SAFETY_STANDARD.md` (enforced by `prod-gate.mjs` + Git `pre-commit`).
   - Read-only diagnostics run freely; mutating `ssh`/`scp`/`rsync`, remote restarts/DB/config writes, `git push`, or mutating infra APIs require human approval (`force_ask`). Destructive wipes, force-pushes to `main`/`master`/`production`, non-SQLite container tests/resets, and `DIFFUSION_*_OFFLOAD=none` are hard-blocked.
   - Never claim "done"/"fixed"/"live" without running post-change verification and reporting raw output (never `grep -q`). Verify live prod URL (read-only) after deploys.
   - **Zero third-party/proprietary redistribution, zero secret/PII leaks & `ai-sync` parity:** Never commit proprietary/vendor skill or plugin caches, secrets/tokens, or personal paths into any repo (reference upstream URLs/lockfiles only; hard-blocked by `prod-gate` `pre-commit` + CI). Whenever updating any global rule or gate in `~`, update `ai-sync` (`~/projects/ai-sync`) in the same step.

7. **Human-Motion Browser Policy:**
   - Default to `human-browser` MCP (`mode: "headed"`, or `headless`/`attach` when asked) over raw Playwright or `preview_*`, unless user asks for T3's internal preview pane.
   - In `preview_*`, chain `hover` before `click`, scroll incrementally, use `drag`. Never bypass CAPTCHAs/anti-bot/2FA — pause and ask the user.

8. **Graph-First Navigation (`graphify` 0.9.132):**
   - Follow `~/.config/graphify-gate/GRAPHIFY_STANDARD.md` (enforced by `graphify-gate.mjs`).
   - When `graphify-out/graph.json` exists, query Graphify FIRST via MCP (`query_graph`, `get_node`, `get_neighbors`, `shortest_path`, `affected`, `get_section`, `god_nodes`) or terse CLI (`graphify def/callers/callees/chain/importers/tests/outline/section/query`) before broad `grep`/`rg`/`find`. Read targeted line slices on disk before editing; run `graphify update .` after edits if hooks didn't.

9. **Universal Pre-Push CI Parity & High-Speed Secure CI/CD Pipelines (`ci-cd-pipelines`):**
   - Before `git push` in any repo, run local CI gates (**Lint**, **Typecheck**, **Security**, **Tests**) and report pass/fail explicitly. Stop if any gate fails. Verify remote SHA (`git ls-remote`) and CI status after push. Never use `--no-verify` without explicit user instruction.
   - On any CI/CD design, pipeline optimization, Dockerfile/runner tuning, or release workflow task, activate `~/.agents/skills/ci-cd-pipelines/SKILL.md`: **zero skipped tests/lints/security scans**, measure traces & runner CPU/RAM/swap first, pre-bake tooling into CI base images, use host `/cache/<repo>` volumes + incremental caches over zip caches, collapse fragmented jobs and parallelize inside jobs, eliminate synthetic sleeps & barrel-import bombs, pin digests/checksums, enforce `resource_group` serialization + batched SSH deploys with live verification, and cancel dead failed pipelines so they never starve shared runners.

10. **Prove the Core First:**
    - For new/major features (skip small fixes/refactors/CRUD), test the riskiest core piece first against real prod constraints (hardware, latency, licenses, cost) before building UI/plumbing (`prove-core-first` + `prod-gate.mjs`). Stop on the first real blocker — zero fake stubs (`window.speechSynthesis`, etc.). Inspect real rendered media via `read_file` before claiming done/pushing.

11. **Full-Plan Delivery Contract & ZERO Premature "DONE" Lies (Mechanically Enforced — `prod-gate.mjs` Lock #8):**
    - **Materialize `DELIVERY_CONTRACT.md` BEFORE coding** on any full-project, multi-module, or reviewed-plan build (`>= 3` deliverables): put EVERY planned module, DB table/migration, API endpoint, UI screen/flow, RBAC rule, and E2E test as an explicit `- [ ]` checkbox at repo root (survives context compaction and thread handoffs). Never delete/shrink items without explicit user approval (`CONTRACT_SCOPE_SHRINK`).
    - **Never check `[x]` or claim "DONE" early:** Check `[x]` ONLY after that exact deliverable is fully implemented (zero `TODO`/`FIXME`/`NotImplemented`/`"Coming soon"`/mock stubs — blocked by `UNFINISHED_STUB_CODE`), wired end-to-end, and proven by a real passing build/test/E2E command (`ls`/`git status`/`cat` do NOT qualify).
    - **Milestone-by-milestone execution & honest status headers:** Never try to fake-finish a huge multi-module platform in one unverified 25-minute turn. Build and verify milestone-by-milestone (or hand off cleanly across compaction via `t3_thread_launch` pointing to `DELIVERY_CONTRACT.md`). Until `100%` of contract checkboxes and `update_steps` are done, NEVER say "DONE" / "Complete" / "Ready" — start with **`STATUS: PARTIAL (X/Y — Z% complete)`**, **`STATUS: CHECKPOINT (X/Y)`**, or **`STATUS: BLOCKED — <exact blocker>`** listing exact unchecked items (silently deferring planned scope to "Phase 2" while saying "Done" is hard-blocked by `PREMATURE_DONE_DEFERRAL`).
