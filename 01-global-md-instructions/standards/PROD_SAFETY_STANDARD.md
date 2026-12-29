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
