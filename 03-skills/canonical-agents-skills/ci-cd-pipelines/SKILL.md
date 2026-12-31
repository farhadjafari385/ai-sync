---
name: ci-cd-pipelines
description: >-
  Enterprise blueprint for designing, building, auditing, and optimizing full,
  zero-skip, production-secure, ultra-fast CI/CD pipelines across GitLab CI,
  GitHub Actions, Docker/BuildKit, and self-hosted runners. Activate on EVERY
  CI/CD pipeline creation, optimization, Dockerfile/runner tuning, pre-push hook,
  or release-workflow task.
---

# High-Speed, Zero-Skip, Production-Secure CI/CD Pipelines

Build pipelines that are **100% complete** (zero skipped tests, lints, typechecks, security scans, or deploy verifications), **production-hardened**, and **as fast as physics allows**.

> **Detailed per-stack recipes** (Python/uv/pytest/mypy, PHP/Laravel/ParaTest, Node/Vite/React/Next/Expo, Go/BuildKit, Android/Gradle/ccache, Runner Sizing): read [references/stack-patterns.md](./references/stack-patterns.md) when working on a specific stack.

---

## Non-Negotiable Core Laws

1. **Zero Skips & Zero Security Weakening:**
   - Never speed up a pipeline by skipping tests, disabling typechecking/linting, loosening security audits (`composer audit`, `pip-audit`, `gitleaks`, `trivy`), weakening DB safety guards, or bypassing git hooks (`--no-verify` forbidden without explicit user instruction).
   - Every optimization must preserve **100% of signal**: same test count, same static analysis strictness, same vulnerability coverage, same production health checks.

2. **Measure First — Never Optimize Blind:**
   - Pull real job traces, stage wall times, queue times, and runner host CPU/RAM/swap/disk (`nproc`, `free -h`, `df -h / /var/lib/docker`, `uptime`, runner `config.toml`) BEFORE editing `.gitlab-ci.yml` or workflows.
   - Always read E2E configs (`playwright.config.*`, test harnesses) and grep `exec.LookPath`/`exec.Command` before removing `dind` services or system packages from any job.
   - Separate **execution time**, **cache/setup waste**, **CPU/swap thrashing**, and **queue wait**. A 20-minute job is often 16 minutes of repeated `apt-get`/install/cold-compile and 4 minutes of actual tests.

3. **Pre-Bake Tooling Into Digest- or Tag-Pinned CI Base Images:**
   - Never run `apt-get install`, `apk add`, `install-php-extensions`, `corepack prepare`, or Playwright/Chrome downloads on every job run.
   - Add a dedicated `prepare` / base-image job triggered ONLY by `changes: [Dockerfile.ci]` (or `web`/manual) that pushes `$CI_REGISTRY_IMAGE/ci-base:<tag>` with `--cache-from` + `BUILDKIT_INLINE_CACHE=1`.
   - Always keep a fast graceful fallback in consuming jobs (`command -v tool >/dev/null || ...`) during rollout so first-time MRs never deadlock.

4. **Host Volume Caches Over Zipped Distributed Caches:**
   - On self-hosted Docker runners with a mounted `/cache` volume, point package managers, compilers, linters, and scanners directly at `/cache/<project>/...` instead of GitLab/GitHub zip caches (zipping 40,000+ `.pnpm-store` or `node_modules` files is slower than reinstalling).
   - For pinned toolchains downloaded by bootstrap scripts, unpack once after SHA-256 verification into `/cache/<project>/unpacked/<tool>-<sha16>` (atomic `.stage.$$` + `.ready` + `mv -n`) and symlink into `.tools/` (~1s warm bootstrap vs minutes of repeated extraction); configure `/etc/apt/apt.conf.d/99ci-cache` (`Dir::Cache::archives` + `APT::Keep-Downloaded-Packages "true"`) so both `before_script` and tool installers reuse `.deb`s; cache heavy base test images (`postgres:18`) via `docker save`/`docker load` when `dind` storage is ephemeral.
   - Never name CI helper env vars inside an application's own config prefix (`APP_*`, `DFNS_*`, etc.) when the app rejects unknown prefixed vars; use neutral names (`BOOTSTRAP_*`, `CI_CACHE_*`).
   - Protect shared write caches against concurrent corruption with `flock` (e.g. `mypy` cache) or copy-in / atomic-`mv` patterns (`.eslintcache`, `.tsbuildinfo`).
   - Persist `TRIVY_CACHE_DIR=/cache/trivy` and `GRADLE_USER_HOME=/cache/<project>/gradle` (never `/tmp/...` which wipes every run).

5. **Collapse Fragmented Jobs; Parallelize Inside Jobs:**
   - On constrained runners (`limit=1–2`), splitting 1 app into 6 tiny jobs multiplies container startups, `npm ci`/`composer install`, queue waits, and cache churn.
   - Merge tightly coupled checks of the same runtime into 1 cohesive job (`api:check` = install + prisma/typecheck + build + test; `quality` = lint + audit + static analysis), then parallelize **inside** the job (`pytest -n 2`, `artisan test --parallel --processes=4`, `pint --parallel`, `eslint --concurrency auto`, `docker buildx bake`).
   - Never spin up a 1.1 GB language image to run a 20-line shell script (use `alpine`).

6. **Eliminate Synthetic & Structural Bottlenecks in Tests & Builds:**
   - Audit the slowest 10 tests first: replace literal `sleep()` / 30s default retry waits with monkeypatched short timeouts, promote expensive media/DB fixtures to `scope="module"`/`scope="session"`, and replace per-call subprocess spawning (`2,000+` Python starts) with a persistent Unix-socket/in-process helper while still exercising 100% of the real script under test.
   - Eliminate barrel-import bombs (e.g., `@mui/icons-material` barrel imports multiplying Vite/TSC/ESLint module graphs 5–8×) and add an ESLint `no-restricted-imports` rule to prevent regressions.
   - Use fast native minifiers (`esbuild` over 2-pass `terser`), moderate pre-compression (Brotli level `4–5` over `11`), and matching incremental `tsc -b` flags across MR and default-branch jobs so `.tsbuildinfo` stays warm.
   - Do not install 2–3 GB of GPU/CUDA wheels on CPU-only unit-test runners: sync a CPU-only extra for `pytest`, and audit the **full** locked production graph (`uv export --frozen --extra runtime --extra dev` → `pip-audit`).

7. **Runner Sizing, Swap Protection & Contention Control:**
   - Size global `concurrent` and per-runner `limit` to physical CI CPU cores and RAM (e.g., on a shared 6-CPU / 11 GiB host with 4 CI cores: `concurrent = 3`, main runner `limit = 2`, heavy/deploy runners `limit = 1`).
   - Check host disk headroom (`df -h`); when disk is >85% full, avoid adding new multi-GB Docker images and prefer host-volume unpacked caches.
   - Over-subscribing RAM forces Linux swap thrashing, making every concurrent job 2–3× slower.
   - Always serialize heavy image builds and production deploys with `resource_group` so two builds/deploys never race on the same host or Docker daemon.
   - Cancel superseded or already-failed long pipelines (`auto_cancel` / `interruptible: true`) immediately so dead runs never starve healthy MRs; sweep multi-repo CI status in parallel (`ThreadPoolExecutor`) rather than sequentially.

8. **Strict Pipeline & Supply-Chain Security:**
   - Pin third-party images/actions/binaries by digest or SHA-256 checksum (verify checksums on cached artifacts too; delete & re-fetch on mismatch).
   - Disable lifecycle scripts on untrusted installs where supported (`npm ci --ignore-scripts` or `.npmrc` `ignore-scripts=true`), run locked dependency audits (`composer audit --locked`, `pip-audit --strict`, `trivy`), and enforce secret scanning (`gitleaks`) on every commit/MR.
   - Never embed secrets/tokens in `.gitlab-ci.yml`, Dockerfiles, or image layers; strip job tokens from git remotes before running untrusted build scripts; sync production `.env` atomically (`chmod 0600`) over SSH stdin from protected CI File variables.
   - Batch remote deploy SSH commands over a single multiplexed connection (`ControlMaster` or single heredoc) with pinned `known_hosts` (`StrictHostKeyChecking=yes`) and atomic symlink/blue-green switch + post-deploy live health verification + automatic rollback on failure.

9. **Path-Scoped `changes:` Rules & Smart Triggering:**
   - Scope expensive GPU/native/base-image jobs strictly to the exact files that affect them (`changes:`), with manual/commit-tag escape hatches (`[build diffusion]`, `workflow: rules`).
   - Never trigger a 45-minute native/GPU rebuild on a README or unrelated CI tweak, and always ensure default-branch deploys still trigger when their runtime surfaces change.

10. **Full Pre-Push Parity & Safe Rollout Verification:**
    - Mirror CI locally via `.githooks/pre-push` (chained from global hooks): lint, typecheck, security, unit tests, and YAML/Dockerfile validation (`docker build --check`, `bash -n`, `yaml.safe_load`) BEFORE pushing.
    - When optimizing multiple repos or dirty workspaces, work in clean isolated git worktrees branched from `origin/<default>` so active local edits are never clobbered.
    - Verify **both** MR pipeline green AND post-merge default-branch pipeline + live deploy green, recording measured Before vs. After timings (cold cache vs. warm cache).
    - Separate one-time bootstrap/base-image rebuild costs from recurring commit times when reporting results.

---

## Standard Pipeline Architecture Checklist

Every production repository pipeline should cover these stages cleanly:

| Stage | Required Checks (Zero Skips) | Fast-Path Design |
|---|---|---|
| **1. `prepare`** *(conditional)* | Pre-baked CI base image (`Dockerfile.ci`) | Runs ONLY on `changes: [Dockerfile.ci]`; BuildKit inline cache |
| **2. `quality` / `validate`** | Format/lint, static analysis/typecheck, architecture/import contracts, secret scan (`gitleaks`), compose/manifest security, locked dep audit (`composer audit` / `pip-audit` / `npm audit`) | Single container with pre-baked image + `/cache/<repo>/` incremental caches (`eslintcache`, `.tsbuildinfo`, `phpstan`, `mypy`) |
| **3. `test`** | Full unit + integration tests against real service containers (`postgres` with `fsync=off`, `redis`) | Parallel workers (`pytest -n`, ParaTest, Vitest `isolate: false`/threads), zero literal sleeps, module-scoped heavy fixtures |
| **4. `build`** | Production app/container artifacts | Multi-stage Dockerfile, `docker buildx bake` for multi-binary repos, local `/cache/<repo>/buildkit` or registry inline cache, `resource_group` |
| **5. `scan`** | Container/image vulnerability scan (`trivy`, CRITICAL/HIGH gate) | Persistent `TRIVY_CACHE_DIR=/cache/trivy` |
| **6. `deploy`** *(default branch/tags)* | Atomic release sync, DB migrations, blue-green/rolling switch, `resource_group` | Batched SSH (1–2 calls, not 7+), pinned `known_hosts`, atomic `0600` `.env` |
| **7. `verify` & `rollback`** | Live post-deploy HTTP/health/smoke/Playwright check; automated/manual rollback | Pre-baked `:verify-base` image (~25s instead of 7m `npm install playwright`) |
