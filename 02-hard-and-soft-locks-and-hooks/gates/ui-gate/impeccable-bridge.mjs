#!/usr/bin/env node
/**
 * Impeccable Cross-Provider Hook Bridge & Ubuntu AppArmor Sandbox Helper (Original MIT)
 *
 * Bridges Antigravity/Cursor hook schemas cleanly to a locally installed upstream
 * `impeccable` CLI (if present; never vendors third-party code) so:
 *   1. Antigravity camelCase PostToolUse / Stop payloads translate to Impeccable's
 *      expected stdin schema and findings return as valid strict Antigravity protojson
 *      ({"decision":"continue","reason":"..."} on Stop) instead of silently failing open.
 *   2. `impeccable detect <url>` works on Linux hosts with Ubuntu 23.10+/24.04 AppArmor
 *      unprivileged userns restrictions (`kernel.apparmor_restrict_unprivileged_userns = 1`)
 *      via an ephemeral `--no-sandbox` Chromium launcher shim.
 *
 * Zero external dependencies — pure Node.js ESM.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const STATE_DIR = path.join(os.homedir(), '.config', 'ui-gate', 'state');

export function findImpeccableBin(homeDir = os.homedir()) {
  const candidates = [
    path.join(homeDir, '.agents', 'skills', 'impeccable', 'scripts', process.platform === 'win32' ? 'impeccable.cmd' : 'impeccable'),
    path.join(homeDir, '.gemini', 'config', 'skills', 'impeccable', 'scripts', process.platform === 'win32' ? 'impeccable.cmd' : 'impeccable'),
    path.join(homeDir, '.claude', 'skills', 'impeccable', 'scripts', process.platform === 'win32' ? 'impeccable.cmd' : 'impeccable'),
    path.join(homeDir, '.cursor', 'skills', 'impeccable', 'scripts', process.platform === 'win32' ? 'impeccable.cmd' : 'impeccable'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

export function findBrowserBin(homeDir = os.homedir()) {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
    try {
      const p = execSync(`which ${bin}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (p) return p;
    } catch {
      // continue
    }
  }
  const pwRoot = path.join(homeDir, '.cache', 'ms-playwright');
  if (fs.existsSync(pwRoot)) {
    try {
      const dirs = fs.readdirSync(pwRoot).sort().reverse();
      const relCandidates = [
        ['chrome-linux', 'chrome'],
        ['chrome-linux64', 'chrome'],
        ['chrome-headless-shell-linux64', 'chrome-headless-shell'],
      ];
      for (const d of dirs) {
        if (!d.startsWith('chromium')) continue;
        for (const parts of relCandidates) {
          const cand = path.join(pwRoot, d, ...parts);
          if (fs.existsSync(cand)) return cand;
        }
      }
    } catch {
      // ignore
    }
  }
  return null;
}

function isAppArmorUsernsRestricted() {
  if (process.platform !== 'linux') return false;
  try {
    const val = fs.readFileSync('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8').trim();
    return val === '1';
  } catch {
    return false;
  }
}

export function translateAntigravityToImpeccable(payload, phase) {
  const args = payload?.toolCall?.args || {};
  const filePath = args.Path || args.path || args.TargetFile || args.file_path || args.filePath || '';
  const cwd = payload?.cwd || (Array.isArray(payload?.workspacePaths) && payload.workspacePaths[0]) || process.cwd();
  const sessionId = payload?.conversationId || payload?.sessionId || 'antigravity-default';

  if (phase === 'post') {
    const toolName = /edit|replace/i.test(String(payload?.toolCall?.name || '')) ? 'Edit' : 'Write';
    return {
      hook_event_name: 'PostToolUse',
      session_id: sessionId,
      cwd,
      tool_name: toolName,
      tool_input: { file_path: filePath },
    };
  }
  return {
    hook_event_name: 'Stop',
    session_id: sessionId,
    cwd,
    stop_hook_active: Boolean(payload?.continuationActive),
  };
}

export function extractImpeccableFindings(stdoutText, stderrText) {
  const combined = `${stdoutText || ''}\n${stderrText || ''}`.trim();
  if (!combined) return '';
  // Try parsing Claude/Cursor hook JSON outputs first
  try {
    const parsed = JSON.parse(stdoutText);
    const msg =
      parsed?.hookSpecificOutput?.additionalContext ||
      parsed?.additionalContext ||
      parsed?.additional_context ||
      parsed?.reason ||
      parsed?.systemMessage ||
      '';
    if (typeof msg === 'string' && msg.trim()) {
      // Ignore clean ack lines
      if (/^impeccable:\s*(clean|0 findings|ok)/i.test(msg.trim())) return '';
      return msg.trim();
    }
    return '';
  } catch {
    // Plain-text output: surface only actionable findings (not empty or clean acks)
    if (/(?:finding|violation|contrast|overflow|anti-pattern|error|warn)/i.test(combined) && !/0\s+finding/i.test(combined)) {
      return combined.slice(0, 2000);
    }
    return '';
  }
}

function pendingFile(sessionId) {
  const safe = String(sessionId || 'default').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  return path.join(STATE_DIR, `impeccable-pending-${safe}.json`);
}

function savePendingFinding(sessionId, finding) {
  if (!finding) return;
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
    const fp = pendingFile(sessionId);
    let list = [];
    if (fs.existsSync(fp)) {
      try { list = JSON.parse(fs.readFileSync(fp, 'utf8')); } catch { list = []; }
    }
    if (!Array.isArray(list)) list = [];
    if (!list.includes(finding)) list.push(finding);
    fs.writeFileSync(fp, JSON.stringify(list.slice(-5)), { mode: 0o600 });
  } catch {
    // ignore state I/O issues
  }
}

function drainPendingFindings(sessionId) {
  try {
    const fp = pendingFile(sessionId);
    if (!fs.existsSync(fp)) return [];
    const list = JSON.parse(fs.readFileSync(fp, 'utf8'));
    fs.unlinkSync(fp);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function readStdin() {
  try { return fs.readFileSync(0, 'utf8'); } catch { return ''; }
}

function runBridgePost(provider) {
  const raw = readStdin();
  const outOk = () => {
    if (provider === 'antigravity') console.log('{}');
    process.exit(0);
  };
  if (!raw.trim()) outOk();

  const bin = findImpeccableBin();
  if (!bin) outOk();

  let payload;
  try { payload = JSON.parse(raw); } catch { outOk(); }

  const translated = provider === 'antigravity'
    ? translateAntigravityToImpeccable(payload, 'post')
    : {
        hook_event_name: 'PostToolUse',
        session_id: payload?.session_id || payload?.conversation_id || 'cursor-default',
        cwd: payload?.cwd || (Array.isArray(payload?.workspace_roots) && payload.workspace_roots[0]) || process.cwd(),
        tool_name: 'Write',
        tool_input: {
          file_path: payload?.tool_input?.file_path || payload?.tool_input?.path || payload?.toolInput?.path || ''
        },
      };

  if (!translated.tool_input.file_path) outOk();

  const res = spawnSync(bin, ['hook'], {
    input: JSON.stringify(translated),
    cwd: fs.existsSync(translated.cwd) ? translated.cwd : process.cwd(),
    encoding: 'utf8',
    timeout: 4500,
  });

  const finding = extractImpeccableFindings(res.stdout, res.stderr);
  if (finding) {
    if (provider === 'antigravity') {
      savePendingFinding(translated.session_id, finding);
    } else if (provider === 'cursor') {
      console.log(JSON.stringify({ additional_context: finding }));
      process.exit(0);
    }
  }
  outOk();
}

function runBridgeStop(provider) {
  const raw = readStdin();
  const allowOut = () => {
    if (provider === 'antigravity') console.log(JSON.stringify({ decision: 'allow' }));
    process.exit(0);
  };
  if (!raw.trim()) allowOut();

  let payload;
  try { payload = JSON.parse(raw); } catch { allowOut(); }
  if (provider === 'antigravity' && (payload?.continuationActive || (payload?.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL'))) {
    allowOut();
  }

  const translated = translateAntigravityToImpeccable(payload, 'stop');
  const pending = drainPendingFindings(translated.session_id);
  const bin = findImpeccableBin();
  let stopFinding = '';

  if (bin) {
    const res = spawnSync(bin, ['hook'], {
      input: JSON.stringify(translated),
      cwd: fs.existsSync(translated.cwd) ? translated.cwd : process.cwd(),
      encoding: 'utf8',
      timeout: 25000,
    });
    stopFinding = extractImpeccableFindings(res.stdout, res.stderr);
  }

  const all = [...pending, ...(stopFinding ? [stopFinding] : [])];
  if (all.length > 0 && provider === 'antigravity') {
    console.log(JSON.stringify({
      decision: 'continue',
      reason: `IMPECCABLE DESIGN FINDINGS:\n${all.join('\n\n')}`,
    }));
    process.exit(0);
  }
  allowOut();
}

export function createNoSandboxBrowserShim(browserBin) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'impeccable-chrome-shim-'));
  const shimPath = path.join(dir, 'chromium-nosandbox');
  const escaped = browserBin.replace(/'/g, "'\\''");
  fs.writeFileSync(shimPath, `#!/usr/bin/env sh\nexec '${escaped}' --no-sandbox --disable-setuid-sandbox "$@"\n`, { mode: 0o755 });
  return { dir, shimPath };
}

function runDetectUrl(targetUrl, extraArgs = []) {
  const bin = findImpeccableBin();
  if (!bin) {
    console.error('impeccable-bridge: local upstream impeccable CLI not installed (see 03-skills/UPSTREAM_SKILLS.md).');
    process.exit(2);
  }
  const env = { ...process.env };
  let shim = null;
  if (isAppArmorUsernsRestricted()) {
    const browserBin = findBrowserBin();
    if (browserBin) {
      shim = createNoSandboxBrowserShim(browserBin);
      env.CHROME_PATH = shim.shimPath;
      env.CHROMIUM_PATH = shim.shimPath;
      env.PUPPETEER_EXECUTABLE_PATH = shim.shimPath;
      env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = shim.shimPath;
    }
  }
  try {
    const res = spawnSync(bin, ['detect', targetUrl, ...extraArgs], {
      env,
      stdio: 'inherit',
    });
    process.exit(res.status ?? 1);
  } finally {
    if (shim) {
      try { fs.rmSync(shim.dir, { recursive: true, force: true }); } catch {}
    }
  }
}

function runSelfTest() {
  let passed = 0;
  let failed = 0;
  const assert = (cond, msg) => {
    if (cond) passed++;
    else { failed++; console.error(`IMPECCABLE-BRIDGE SELF-TEST FAIL: ${msg}`); }
  };

  // 1. Antigravity PostToolUse payload translation
  const postTr = translateAntigravityToImpeccable({
    conversationId: 'conv-123',
    cwd: '/tmp/app',
    toolCall: { name: 'edit_file', args: { Path: '/tmp/app/src/Card.tsx' } }
  }, 'post');
  assert(
    postTr.hook_event_name === 'PostToolUse' &&
    postTr.tool_name === 'Edit' &&
    postTr.tool_input.file_path === '/tmp/app/src/Card.tsx' &&
    postTr.session_id === 'conv-123',
    'PostToolUse translation mismatch'
  );

  // 2. Antigravity Stop payload translation
  const stopTr = translateAntigravityToImpeccable({
    conversationId: 'conv-123',
    cwd: '/tmp/app',
    continuationActive: false,
  }, 'stop');
  assert(stopTr.hook_event_name === 'Stop' && stopTr.stop_hook_active === false, 'Stop translation mismatch');

  // 3. Findings extractor handles JSON hookSpecificOutput, clean ack, and plain text
  const f1 = extractImpeccableFindings(JSON.stringify({ hookSpecificOutput: { additionalContext: 'Low contrast detected in Card.tsx' } }), '');
  assert(f1.includes('Low contrast'), 'JSON additionalContext extraction failed');
  const f2 = extractImpeccableFindings(JSON.stringify({ additionalContext: 'impeccable: clean' }), '');
  assert(f2 === '', 'clean ack should produce empty finding');
  const f3 = extractImpeccableFindings('', '2 findings: low-contrast on button');
  assert(f3.includes('low-contrast'), 'stderr finding extraction failed');

  // 4. AppArmor no-sandbox shim creation & cleanup
  const shim = createNoSandboxBrowserShim('/usr/bin/chromium');
  try {
    const txt = fs.readFileSync(shim.shimPath, 'utf8');
    assert(txt.includes('--no-sandbox') && txt.includes('/usr/bin/chromium'), 'shim content invalid');
  } finally {
    fs.rmSync(shim.dir, { recursive: true, force: true });
  }

  // 5. Missing impeccable binary graceful fallback test
  assert(findImpeccableBin('/nonexistent-home-path-xyz') === null, 'missing bin should return null');

  if (failed > 0) {
    console.error(`IMPECCABLE-BRIDGE SELF-TEST FAILED (${failed} failure(s))`);
    process.exit(1);
  }
  console.log(`IMPECCABLE-BRIDGE SELF-TEST PASSED: ${passed}/${passed} assertions OK`);
  process.exit(0);
}

const isDirectRun = (() => {
  try {
    if (!process.argv[1]) return false;
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  const mode = process.argv[2] || '';
  if (mode === '--self-test') runSelfTest();
  else if (mode === '--stdin-antigravity-post') runBridgePost('antigravity');
  else if (mode === '--stdin-antigravity-stop') runBridgeStop('antigravity');
  else if (mode === '--stdin-cursor-post') runBridgePost('cursor');
  else if (mode === '--detect-url' && process.argv[3]) runDetectUrl(process.argv[3], process.argv.slice(4));
  else {
    console.error('Usage: impeccable-bridge.mjs [--self-test | --stdin-antigravity-post | --stdin-antigravity-stop | --stdin-cursor-post | --detect-url <url>]');
    process.exit(1);
  }
}
