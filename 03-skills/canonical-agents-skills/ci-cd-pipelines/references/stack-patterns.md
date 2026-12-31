# CI/CD Stack-Specific Optimization & Security Recipes

Concrete, production-verified patterns complementing [SKILL.md](../SKILL.md). Every pattern preserves **100% of test, lint, and security coverage**.

---

## 1. Python (`uv` + `ruff` + `mypy` + `pytest` + `pip-audit`)

- **Pre-bake `Dockerfile.ci`:** Start from `ghcr.io/astral-sh/uv:<ver>-python3.12-bookworm-slim` and install `ffmpeg`, `libgl1`, `libglib2.0-0`, `git` once in the image instead of running `apt-get` every job.
- **CPU-only unit-test venv + full locked audit:**
  - Define a `runtime-cpu` extra (e.g., `onnxruntime` instead of `onnxruntime-gpu` + 2.7 GB `nvidia-*` CUDA wheels) for CPU-only CI runners (`-m "not gpu"`).
  - Preserve **100% production CVE auditing** by auditing the full locked graph without unpacking CUDA wheels:
    ```sh
    uv export --frozen --no-emit-project --extra runtime --extra dev -o /tmp/audit-requirements.txt
    uv run pip-audit -r /tmp/audit-requirements.txt --no-deps --disable-pip \
      --cache-dir /cache/<repo>/pip-audit --timeout 60 --strict --progress-spinner off
    ```
- **Warm incremental `mypy` with `flock`:**
  ```sh
  flock /cache/<repo>/.mypy.lock uv run mypy --cache-dir /cache/<repo>/mypy-cache src
  ```
  Cuts cold ~68–240s `mypy` runs to **<2s warm**.
- **Parallel `pytest` + fix top slow tests:**
  - Add `pytest-xdist` and run `uv run pytest -n 2 -q tests/unit ...` (match `-n` to container CPU cap).
  - Replace literal retry sleeps (`WAIT_S = 30.0`) with monkeypatched `0.05s` in unit tests.
  - Promote expensive `ffmpeg`/media fixtures to `scope="module"`.
  - Replace per-call Python subprocess fakes inside shell-script harness tests with a single persistent Unix-socket helper (keeps 100% real bash script & embedded Python execution, cuts ~2,000 Python startups from 8–12m to <15s).
- **Avoid unnecessary GPU image rebuilds:** Do not put `uv.lock` in `changes:` of unrelated `llm`/`diffusion` image jobs unless those targets actually changed, or split lockfiles/extras cleanly.

---

## 2. PHP / Laravel (`composer` + `pint` + `phpstan` + `ParaTest`)

- **Pre-bake `Dockerfile.base` (`:php-base`) and `Dockerfile.verify` (`:verify-base`):**
  - Bake `composer`, `python3`, `py3-yaml`, and all compiled PHP extensions (`swoole`, `gd`, `pdo_pgsql`, `redis`) into `:php-base`. Put fast-changing `apk add` layers **AFTER** slow `pecl install swoole` layers (and pass `MAKEFLAGS="-j$(nproc)"`) so base rebuilds reuse the compiled Swoole cache!
  - Bake Playwright + Chromium + `openssh-client` + `curl` into `:verify-base` so `verify:production` runs in **~25s** instead of **7+ min** downloading Playwright every run.
- **Collapse `lint` + `security_checks` + `phpstan` into one `quality` job:**
  - Persist `COMPOSER_CACHE_DIR=/cache/<repo>/composer` and PHPStan `tmpDir: /cache/<repo>/phpstan`.
  - Run `./vendor/bin/pint --parallel --test`, `composer audit --locked --abandoned=report`, and `./vendor/bin/phpstan analyse`.
- **Parallel PHPUnit via `brianium/paratest`:**
  - Tune PostgreSQL service container for ephemeral test speed:
    `command: ["postgres", "-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off"]`
  - Run:
    ```sh
    php -d memory_limit=512M artisan test --ansi --parallel --recreate-databases --processes=4 --passthru-php="'-d' 'memory_limit=512M'"
    ```
  - Ensure `TestCase::ensureTestSchema()` allows per-worker databases (`*_test*` regex) while preserving the strict non-production DB name guard, and remove redundant `RefreshDatabase` traits on tests already inheriting `DatabaseTransactions`.

---

## 3. Node / TypeScript / React / Vite / Next.js / Expo

- **Kill barrel-import bombs (`@mui/icons-material`, large icon/UI barrels):**
  - Replace `import { Foo, Bar } from '@mui/icons-material'` with direct subpath imports (`import Foo from '@mui/icons-material/Foo'`). Cuts Vite/TSC/ESLint module graphs by 60–85% (e.g. 15,202 → 4,692 modules).
  - Lock it permanently with an ESLint `no-restricted-imports` rule.
- **Fast Vite production builds without losing output quality:**
  - Prefer `minify: 'esbuild'` + `esbuild: { drop: ['console', 'debugger'] }` over 2-pass `terser` (5–10× faster, lower RAM).
  - Use Brotli quality `4–5` instead of `11` (`vite-plugin-compression2`) and set `reportCompressedSize: false` in CI.
- **Warm incremental ESLint & `tsc -b` caches:**
  - Copy in `/cache/<repo>/eslintcache` → run `eslint --cache --cache-location /tmp/eslintcache --concurrency auto .` → atomic `mv -f` back.
  - Use identical `tsc -b` flags across `quality` and `build` jobs so `.tsbuildinfo` cache signatures match and warm runs take seconds.
  - Persist `COREPACK_HOME=/cache/corepack`, `PNPM_STORE_DIR=/cache/pnpm-store`, `npm_config_cache=/cache/<repo>/npm`, and Next.js `.next/cache`.
- **Fast Vitest:** Use `isolate: false` (or `pool: 'threads'`) when unit tests clean up properly (`afterEach(cleanup)`), cutting per-file worker startup overhead by 3–5×.
- **Monorepos & multi-channel Expo:** Merge lightweight sibling apps (`admin` + `panel` + `miniapp`) into one `web-apps` job on constrained runners, and run independent `expo export` channels in parallel subshells (waiting on all PIDs and propagating exit codes).

---

## 4. Go + Multi-Service Docker / BuildKit (`buildx bake`)

- **Single `docker buildx bake` graph for multi-binary repos:**
  - Instead of separate `images-go` + `image-ops` jobs compiling the same Go workspace twice inside ephemeral `dind`, combine all targets into ONE `buildx bake` invocation sharing a single Go builder stage and local `/cache/<repo>/buildkit` cache (`type=local,src=...,dest=...,mode=max`).
- **Warm Go caches:** Always persist `GOMODCACHE=/cache/<repo>/gomod`, `GOCACHE=/cache/<repo>/gocache`, and `GOLANGCI_LINT_CACHE=/cache/<repo>/golangci-lint`.
- **Checksum-verified unpacked symlink bootstrap caches:**
  - Cache downloaded tarballs/zips under `/cache/<repo>/bootstrap/downloads` and verify SHA-256 on **every** cache hit (delete and fail/re-fetch on mismatch — zero trust in mutable cache).
  - Unpack verified archives once into `/cache/<repo>/bootstrap/unpacked/<tool>-<ver>-<sha16>` (atomic `.stage.$$` + `.ready` + `mv -n`) and `ln -sfn` into `.tools/` (~1s warm bootstrap vs minutes of repeated extraction).
  - Key compiled toolchains (`gotools`, `pebble`) and `node_modules` caches by a SHA-256 hash of lockfiles + toolchain version.
  - Keep CI helper env vars outside app-validated prefixes (`BOOTSTRAP_*`, never `APP_*`/`DFNS_*`).
- **Parallel multi-target Go fuzzing (zero skips):** Support `FUZZ_CONCURRENCY=2` + `FUZZ_PARALLEL=2` in `fuzz.sh` so 40 targets × full `30s` finish in ~19m instead of hitting 45m timeouts, while keeping default `1`/`4` locally.
- **Avoid `set -o pipefail` + `head -1 | grep -q` SIGPIPE bugs:** Capture command output into a variable (`ver="$(tool version)"`, `first="${ver%%$'\n'*}"`) before checking with `grep -q`.
- **Safe `-race` test timeouts:** Avoid tight `<100ms` TLS/handshake timeouts in unit tests that flake under `-race` on 2-vCPU CI containers.
- **Conditional `dind` & `apt` packages:** Only attach `docker:dind` (with `DOCKER_TLS_CERTDIR: ""`, `DOCKER_HOST: tcp://docker:2375`) and install `docker.io` on jobs that actually invoke Docker; install net tools (`nftables`, `nmap`, `gnutls-bin`) only on jobs whose tests call them; cache `.deb`s via `/etc/apt/apt.conf.d/99ci-cache` and base test DB images via `docker save`/`docker load`.

---

## 5. Android / React Native / Expo Native Builds

- **Never put `GRADLE_USER_HOME` in `/tmp`:** Mount a persistent Docker volume (`mobile-android-cache:/cache/mobile`) and persist:
  - `GRADLE_USER_HOME=/cache/mobile/gradle`
  - `CCACHE_DIR=/cache/mobile/ccache` (for CMake / NDK C++ builds)
  - `PNPM_STORE_DIR=/cache/pnpm-store` (never zip 44,000+ store files!)
- **Global CLI installs into cached prefixes:** Always pass `-g` (`npm install -g --prefix "$CACHE_ROOT/npm-global" pnpm@9`) so binaries land in `$CACHE_ROOT/npm-global/bin/pnpm` (without `-g`, npm installs into `node_modules/.bin` and fails with `exit 127`), and verify `test -x` locally.
- **Avoid redundant sequential Gradle passes:** Build shared native C++ / React Native codegen once and reuse Gradle configuration/build caches across APK + AAB assembly instead of cleaning between passes.

---

## 6. Docker, Security Scanning & Deploy Hygiene

- **Trivy cache:** Always set `TRIVY_CACHE_DIR: /cache/trivy` so the 500 MB vulnerability DB isn't re-downloaded every scan (5–7 min → ~20–40s).
- **Batched SSH deploys:** Replace 6–8 sequential `ssh` invocations with 1–2 batched SSH scripts (or `ControlMaster=auto`) with `StrictHostKeyChecking=yes` + pinned `KNOWN_HOSTS` and `chmod 600` key/env handling.
- **Healthcheck parity (especially distroless images):** Ensure every container's Docker Compose `healthcheck` binary (`wget`, `curl`, `node`, `pg_isready`, `imgproxy health`) actually exists inside the target image. Distroless Node images (`gcr.io/distroless/nodejs22-debian12:nonroot`) lack `sh`/`wget`/`curl`; use the runtime directly and verify with `docker exec`:
  ```yaml
  healthcheck:
    test: ["CMD", "/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:3000/readyz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
  ```
- **Clean up dead/legacy pipelines:** Permanently disable CI/CD and archive retired repos so broken legacy pipelines never waste runner slots.

---

## 7. Self-Hosted Runner Capacity & Rollout Discipline

- **CPU & RAM sizing rule of thumb:**
  - Reserve cores for co-located production workloads (`cpuset_cpus`).
  - Keep `concurrent × avg_job_ram <= 80% of available physical RAM` so Linux never swaps (swap thrashing slows every running job 2–3×).
  - Verify live runner state (`gitlab-runner verify`, `free -h`, `uptime`) after any `config.toml` reload (`kill -HUP 1`).
- **Rollout discipline across multi-repo fleets:**
  - Always work in isolated git worktrees (`git worktree add`) when primary workspaces have uncommitted work.
  - Cancel already-failed pipelines that would otherwise hog shared runner slots for hours while healthy MRs wait.
  - Track both **cold-cache first run** (including one-time base-image builds) and **warm-cache recurring run** separately in the final Before/After report.
