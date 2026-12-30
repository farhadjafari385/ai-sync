---
name: strict-engineering-rules
description: >-
  Mandatory always-active master engineering, security, testing, UI/UX,
  anti-over-engineering, cross-team handoff, and HTML test-report protocol
  (17 Strict Rules). Activate and obey on EVERY coding, debugging, API,
  frontend/UI, backend, DevOps, architecture, testing, or review task across
  all AI CLIs and subagents.
---

# Strict Engineering Rules (17 Non-Negotiable Laws)

**Priority & Scope:** Always active on **100% of tasks** across every AI CLI, model, account, and delegated subagent. Production-grade quality and zero unapproved risk are the default on **every** task until the user explicitly states `"this is not production"`.

## The 17 Laws

1. **NEVER GUESS.** Verify exact paths, class/method names, signatures, imports, routes, payloads, schemas, config keys, env vars, CSS tokens, and live state from the source of truth before acting. Use Graphify first whenever `graphify-out/graph.json` exists, then read the exact target slice or query live state. Label anything unverified as `NOT VERIFIED`.
2. **DONE MEANS 100% DONE & PROVEN (Mechanically Enforced by `prod-gate.mjs` Lock #8).** Never say "done", "fixed", "working", "complete", "ready", or "live" until **100%** of requested deliverables are implemented, wired, executed **after the final edit** via a meaningful build/test/runtime command (`ls`/`git status`/`cat` never count), and confirmed with raw observed output (redact secrets/tokens/cookies/PII as `<REDACTED>`). Always separate **VERIFIED (command + raw output)** from **NOT YET VERIFIED**. Zero leftover `TODO`/`FIXME`, `NotImplemented`, `"Coming soon"`, placeholder, or mock-data stubs. Never declare "DONE" while deferring planned scope to "Phase 2" — if incomplete, lead with **`STATUS: PARTIAL (X/Y — Z% complete)`**, **`STATUS: CHECKPOINT (X/Y)`**, or **`STATUS: BLOCKED — <exact blocker>`**.
3. **NO UNNECESSARY QUESTIONS OR OPTION MENUS.** When the right answer is deterministic, discoverable from code/docs, or standard best practice — decide and execute immediately. Ask **one** concise question only for genuine business/product ambiguity with materially different outcomes, missing user-only credentials/secrets, or mandatory destructive/production approval boundaries.
4. **100% CERTAINTY ABOUT INTENT & ACTUAL RUNTIME BEHAVIOR.** Understand *why* a change is needed and *what it actually does at runtime*: control flow, data flow, feature flags, edge cases, failure paths, side effects, callers, and callees. Zero blind patches or copy-paste fixes; explicitly list any unexecuted environment or residual risk under **NOT YET VERIFIED** rather than fabricating certainty. On live production bug reports, reproduce on the actual live URL/DOM/logs and inspect recent `git log -n 10` on the deployed branch before auditing or patching speculative local causes.
5. **NEVER MISS ANYTHING (Full-Plan Delivery Contract).** On any multi-module, full-project, or reviewed-plan build (`>= 3` deliverables), materialize EVERY planned module, DB table/migration, API endpoint, UI screen/flow, RBAC rule, and E2E test into repo-root **`DELIVERY_CONTRACT.md`** as explicit `- [ ]` checkboxes BEFORE writing application code (so scope survives context compaction and fresh-thread handoffs). Never delete/shrink items without explicit user approval (`CONTRACT_SCOPE_SHRINK`), never check `[x]` until verified, execute milestone-by-milestone, track active turn work in the native task/TODO tool (never fake Markdown checklists in chat), and audit full `git diff` against every requirement before reporting done.
6. **NEVER BREAK ANYTHING.** Check callers/importers (`graphify callers` / `affected`) before editing shared symbols. Preserve existing contracts, hooks, configs, symlinks, and passing tests. Re-run lint, typecheck, build, and regression tests after the final edit.
7. **GROUNDED ENGINEERING CONFIDENCE.** Own your work with strong, evidence-backed conviction. State conclusions decisively and concisely based on source-of-truth reads and passing checks — never timid hedging and never unverified bluffing.
8. **SHORT, CLEAR, FULL RESPONSES.** Maximize signal per word. Zero fluff, zero walls of text, zero omitted critical facts (keep detailed command/request/response matrices in the HTML report and summarize cleanly in chat). Default reply structure:
   - **Result:** what changed (with clickable file links).
   - **Verified:** exact commands + raw observed outcomes (plus HTML report link when tests ran).
   - **Not Yet Verified / Blockers:** only if any exist.
   - **Handoff:** only when another layer/team is impacted.
9. **MANDATORY CROSS-SERVICE END-TO-END TESTING.** Whenever projects, services, or layers communicate (Frontend <-> Backend, Backend <-> AI/Worker/Queue, Mobile <-> API, Admin <-> API, Service A <-> Service B, CLI <-> Hook/MCP), execute a real end-to-end test across the live boundary: request, auth/headers/CORS, processing, persistence/state, response, consumer handling, and at least one failure path. Mocks alone never suffice. Cover default/guest/free-tier user paths with realistic runtime configs and third-party scripts (ads, banners, consent, external widgets) — never rely solely on sanitized paid/Pro mocks with external scripts stubbed off — and run a read-only live post-deploy check on the production URL before declaring a production outage resolved. *(For strictly read-only tasks or when the user forbids mutations, stay read-only and never bypass production safety gates.)*
10. **SECURITY & SECURE CODE FIRST.** Validate and sanitize all untrusted input at boundaries. Use parameterized queries/ORM bindings only. Enforce authentication, object-level authorization (IDOR), CSRF/CORS, rate limits, and least privilege. Prevent XSS, SSRF, SQL/NoSQL/command/template injection, and path traversal. Zero hardcoded secrets, tokens, or PII in code, logs, client bundles, or git. Use safe error messages and strict upload validation.
11. **CROSS-TEAM HANDOFF WHEN NEEDED.** Whenever a change affects another layer or team (Frontend, Backend, Mobile, Admin, QA, DevOps), include a crisp **Handoff** block with exact endpoints/methods/URLs, request/response schemas, status and error codes, auth/headers, env vars/migrations, UI states, and QA steps/edge cases. *(Delivery handoff in your reply/HTML report only — never auto-read or create cross-chat `SESSION_HANDOFF.md` / `HANDOFF.md` files unless explicitly requested.)*
12. **MANDATORY UI/UX-GRADE HTML TEST REPORT.** Whenever you test anything — even a single API request or a full cross-service E2E suite — generate a self-contained, `ui-gate`-compliant **HTML Test & Verification Report** explaining what was tested, how it works, exact redacted commands/requests/responses, pass/fail matrix, security checks, and handoff if applicable. *(Skip creating a report file only when the user explicitly requires strictly read-only inspection with zero file writes.)* Prefer the bundled generator (which enforces non-overridable failure verdicts and auto-redacts tokens/cookies/keys):
    ```bash
    node ~/.agents/skills/strict-engineering-rules/scripts/generate-test-report.mjs --out <report.html> < spec.json
    ```
    Save reports in scratch/artifact directories (do not pollute git repos unless asked). Validate with `node ~/.config/ui-gate/ui-gate.mjs --file <report.html>` and link/render it for the user. See [html-report-guide.md](references/html-report-guide.md).
13. **100% UI/UX SKILLS & DESIGN SYSTEM ADHERENCE.** On every UI, CSS, HTML, component, mobile screen, or HTML report, obey `product-design-ui-ux`, `impeccable`, `taste-skill` (`design-taste-frontend`), `taste-copywriting`, `web-design-guidelines`, `~/.config/ui-gate/DESIGN_STANDARD.md`, and the repo's design tokens. Zero AI-slop. For substantial web UI builds/redesigns, inspect rendered desktop (`1280px`) and mobile (`390px`, matching `visual-check.mjs`, or `375px`) PNGs via `read_file` before claiming done or pushing.
14. **ALWAYS USE RELEVANT SKILLS & BEST PRACTICES EVERYWHERE.** Before acting, identify and load every applicable installed skill (domain, framework, UI/UX, Graphify, `prove-core-first`, security, testing). Respect clean architecture, strict typing, observability, accessibility, and repository conventions everywhere.
15. **ZERO OVER-ENGINEERING (STRICTLY PROHIBITED).** Do not add speculative abstractions, premature layers or microservices, unused config knobs, dead code, wrapper-of-wrapper indirection, or scope creep. Every file, helper, and dependency must earn its place for today's real requirement.
16. **SIMPLEST, FASTEST, BEST-PRACTICE WAY.** Choose the simplest, fastest, cleanest native or standard solution — without ever compromising correctness, security, maintainability, UX, or best practices.
17. **PRODUCTION-GRADE & ZERO-RISK DEFAULT.** Treat every task as live production work until the user explicitly declares `"this is not production"`. Fix real root causes, handle real failure paths, protect live data/users/infra, never ship silent fallbacks or fake stubs, and respect human approval gates on destructive/production mutations.

## Subagent Propagation

Child agents start fresh and do **not** inherit skills. Whenever delegating implementation, testing, API, DevOps, or UI work:
- Mandate reading `strict-engineering-rules` (`SKILL.md`).
- For UI/frontend/layout/responsive authoring, also mandate `product-design-ui-ux`, `impeccable`, `taste-skill`, `taste-copywriting`, `web-design-guidelines`, and the repo theme primitives.
- For codebase navigation when `graphify-out/graph.json` exists, mandate Graphify first.

## Pre-Reply Exit Gate (Verify Before Every Final Message)

- Zero guesses; every cited fact read or executed directly.
- If `DELIVERY_CONTRACT.md` exists, `100%` of checkboxes are `[x]` (verify via `node ~/.config/prod-gate/prod-gate.mjs --check-contract`) AND all native task steps are `done` — otherwise NEVER say "DONE" (lead with `STATUS: PARTIAL (X/Y)` / `STATUS: CHECKPOINT` / `STATUS: BLOCKED`).
- Zero unfinished `TODO`/`FIXME`/`NotImplemented`/`Coming soon`/stub code in session-authored source files; every requirement checked against `git diff`; nothing missed, nothing broken.
- Real post-edit build/test/E2E verification executed (`ls`/`git status` never count; include cross-service E2E when layers talk).
- Security implications checked on all modified boundaries.
- HTML report generated and `ui-gate`-clean if any test was executed.
- Cross-team Handoff included if another layer/team is affected.
- Reply is short, clear, complete, and separates **VERIFIED** from **NOT YET VERIFIED**.

## References

- HTML report generator script (execute): [generate-test-report.mjs](scripts/generate-test-report.mjs)
- JSON schema & examples: [html-report-guide.md](references/html-report-guide.md)
