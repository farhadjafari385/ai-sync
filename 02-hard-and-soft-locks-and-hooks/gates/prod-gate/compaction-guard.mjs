#!/usr/bin/env node
/**
 * Compaction Guard Hook for Antigravity (Stop hook).
 * Counts CHECKPOINT entries in the active session's transcript.jsonl.
 * Once a thread reaches >= 2 compactions, fires ONCE per compaction count to
 * prompt a clean fresh-thread handoff via t3_thread_launch, preventing
 * marathon-thread post-compact token bloat.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const THRESHOLD = Number(process.env.COMPACTION_GUARD_THRESHOLD || 2);
const STATE_DIR = process.env.COMPACTION_GUARD_STATE_DIR
  || path.join(os.homedir(), '.config', 'prod-gate', 'state');

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function sanitizeId(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}

function findTranscript(convId) {
  if (!convId) return null;
  const home = os.homedir();
  const candidates = [
    path.join(home, '.gemini', 'antigravity', 'brain', convId, '.system_generated', 'logs', 'transcript.jsonl'),
  ];
  const t3Root = path.join(home, '.t3', 'userdata', 'providers', 'antigravity');
  try {
    if (fs.existsSync(t3Root)) {
      for (const acct of fs.readdirSync(t3Root)) {
        candidates.push(
          path.join(t3Root, acct, 'antigravity-acp', 'brain', convId, '.system_generated', 'logs', 'transcript.jsonl')
        );
      }
    }
  } catch {
    // ignore
  }
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function countCompactions(transcriptPath) {
  try {
    const raw = fs.readFileSync(transcriptPath, 'utf8');
    const matches = raw.match(/"CHECKPOINT"/g);
    return matches ? matches.length : 0;
  } catch {
    return 0;
  }
}

function loadState(stateFile) {
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch {
    return { warnedCount: 0 };
  }
}

function saveState(stateFile, state) {
  try {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function allow() {
  console.log(JSON.stringify({ decision: 'allow' }));
  process.exit(0);
}

function buildBlockResponse(provider, count, threshold) {
  const decision = provider === 'claude' || provider === 'codex' ? 'block' : 'continue';
  return {
    decision,
    reason: `COMPACTION_GUARD: This thread has compacted ${count} times (>= ${threshold}). Update DELIVERY_CONTRACT.md (if present) with exact completed vs remaining items, finish your current atomic step cleanly, report STATUS: CHECKPOINT (X/Y) instead of DONE, and launch a fresh thread via t3_thread_launch (same project/worktree) pointing to the contract file so zero planned scope is lost.`
  };
}

const args = process.argv.slice(2);
const provider = args.includes('--stdin-claude-stop')
  ? 'claude'
  : (args.includes('--stdin-codex-stop') ? 'codex' : 'antigravity');

if (args.includes('--self-test')) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-test-'));
  const fakeTranscript = path.join(tmpDir, 'transcript.jsonl');
  fs.writeFileSync(fakeTranscript, '{"type":"CHECKPOINT"}\n{"type":"USER"}\n{"type":"CHECKPOINT"}\n');
  const n = countCompactions(fakeTranscript);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  if (n !== 2) {
    console.error(`FAIL: expected 2 compactions, got ${n}`);
    process.exit(1);
  }
  const agyResp = buildBlockResponse('antigravity', 2, 2);
  if (agyResp.decision !== 'continue') {
    console.error(`FAIL: Antigravity Stop hook must emit decision=continue, got ${agyResp.decision}`);
    process.exit(1);
  }
  const claudeResp = buildBlockResponse('claude', 2, 2);
  if (claudeResp.decision !== 'block') {
    console.error(`FAIL: Claude Stop hook must emit decision=block, got ${claudeResp.decision}`);
    process.exit(1);
  }
  console.log('PASS: compaction-guard self-test (count=2, antigravity=continue, claude=block)');
  process.exit(0);
}

const raw = readStdin();
if (!raw.trim()) allow();

try {
  const payload = JSON.parse(raw);
  if (payload.continuationActive || payload.stop_hook_active || (payload.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL')) {
    allow();
  }
  const convId = sanitizeId(payload.conversationId || payload.session_id || payload.sessionId);
  if (!convId) allow();

  const transcriptPath = payload.transcriptPath && fs.existsSync(payload.transcriptPath)
    ? payload.transcriptPath
    : findTranscript(convId);
  if (!transcriptPath) allow();

  const count = countCompactions(transcriptPath);
  if (count < THRESHOLD) allow();

  const stateFile = path.join(STATE_DIR, `compaction-guard-${convId}.json`);
  const state = loadState(stateFile);
  if (state.warnedCount >= count) allow();

  saveState(stateFile, { warnedCount: count, updatedAt: Date.now() });
  console.log(JSON.stringify(buildBlockResponse(provider, count, THRESHOLD)));
  process.exit(0);
} catch {
  allow();
}
