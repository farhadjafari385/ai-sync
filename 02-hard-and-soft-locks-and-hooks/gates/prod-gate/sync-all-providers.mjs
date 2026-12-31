#!/usr/bin/env node
/**
 * Cross-platform Node.js ESM twin of sync-all-providers.sh (Linux, macOS, Windows).
 * Idempotently syncs canonical global rules, hooks, MCP configs, skills.json, and
 * core shared skills across ALL AI providers and T3 Antigravity accounts.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const JSON_MODE = process.argv.includes('--json');
const HOME = process.env.HOME || process.env.USERPROFILE || os.homedir();
const MANAGED_STAMP = '.ai-sync-managed';

const CANON_GEMINI_MD = path.join(HOME, '.gemini', 'config', 'GEMINI.md');
const CANON_HOOKS_JSON = path.join(HOME, '.gemini', 'config', 'hooks.json');
const CANON_MCP_JSON = path.join(HOME, '.gemini', 'config', 'mcp_config.json');
const CANON_CLAUDE_MD = path.join(HOME, '.claude', 'CLAUDE.md');
const CANON_CODEX_AGENTS = path.join(HOME, '.codex', 'AGENTS.md');
const CANON_SKILLS_DIR = path.join(HOME, '.gemini', 'config', 'skills');

const CORE_SKILLS = [
  'ci-cd-pipelines',
  'graphify',
  'impeccable',
  'product-design-ui-ux',
  'prove-core-first',
  'strict-engineering-rules',
  'taste-copywriting',
  'taste-skill',
  'web-design-guidelines',
];

function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function lstatSafe(p) {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
}

function existsSafe(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

function isManagedCopy(p) {
  return isDir(p) && existsSafe(path.join(p, MANAGED_STAMP));
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

function linkOrCopy(src, dst, preserveRealDir = false) {
  if (!existsSafe(src)) return;
  const st = lstatSafe(dst);
  if (st) {
    if (!st.isSymbolicLink() && preserveRealDir && st.isDirectory() && !isManagedCopy(dst)) {
      return;
    }
    if (st.isSymbolicLink() || st.isFile()) {
      fs.unlinkSync(dst);
    } else if (st.isDirectory()) {
      if (isManagedCopy(dst)) {
        fs.rmSync(dst, { recursive: true, force: true });
      } else if (preserveRealDir) {
        return;
      } else {
        fs.rmSync(dst, { recursive: true, force: true });
      }
    }
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const srcIsDir = isDir(src);
  try {
    fs.symlinkSync(src, dst, srcIsDir ? 'dir' : 'file');
    return;
  } catch {
    // Windows without Developer Mode/Admin: fall back to NTFS junction or stamped copy
  }
  if (process.platform === 'win32' && srcIsDir) {
    try {
      fs.symlinkSync(src, dst, 'junction');
      return;
    } catch {
      // Fall through to stamped copy
    }
  }
  if (srcIsDir) {
    copyDirRecursive(src, dst);
    fs.writeFileSync(path.join(dst, MANAGED_STAMP), 'managed-by-ai-sync\n', 'utf8');
  } else {
    fs.copyFileSync(src, dst);
  }
}

function isValidJsonFile(p) {
  try {
    const raw = fs.readFileSync(p, 'utf8');
    if (!raw.trim()) return false;
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

// 1. Sync EVERY T3 Code isolated Antigravity account
const agRoot = path.join(HOME, '.t3', 'userdata', 'providers', 'antigravity');
if (isDir(agRoot)) {
  for (const entry of fs.readdirSync(agRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const acctDir = path.join(agRoot, entry.name);
    const cfgDir = path.join(acctDir, 'config');
    fs.mkdirSync(cfgDir, { recursive: true });
    linkOrCopy(CANON_GEMINI_MD, path.join(acctDir, 'GEMINI.md'));
    linkOrCopy(CANON_GEMINI_MD, path.join(cfgDir, 'GEMINI.md'));
    linkOrCopy(CANON_HOOKS_JSON, path.join(cfgDir, 'hooks.json'));
    linkOrCopy(CANON_MCP_JSON, path.join(cfgDir, 'mcp_config.json'));
    const skillsCfg = path.join(cfgDir, 'skills.json');
    if (!isValidJsonFile(skillsCfg)) {
      fs.writeFileSync(
        skillsCfg,
        JSON.stringify({ entries: [{ path: CANON_SKILLS_DIR }] }) + '\n',
        'utf8'
      );
    }
  }
}

// 2. Sync secondary Claude account if present (~/.claude_own)
const claudeOwn = path.join(HOME, '.claude_own');
if (isDir(claudeOwn)) {
  linkOrCopy(CANON_CLAUDE_MD, path.join(claudeOwn, 'CLAUDE.md'));
}

// 3. Sync OpenCode global AGENTS.md and standalone Gemini CLI GEMINI.md
const openCodeDir = path.join(HOME, '.config', 'opencode');
if (isDir(openCodeDir)) {
  linkOrCopy(CANON_CODEX_AGENTS, path.join(openCodeDir, 'AGENTS.md'));
}
const geminiDir = path.join(HOME, '.gemini');
if (isDir(geminiDir)) {
  linkOrCopy(CANON_GEMINI_MD, path.join(geminiDir, 'GEMINI.md'));
}

// 4. Sync core canonical skills across all existing provider skill directories
const providerSkillDirs = [
  path.join(HOME, '.claude', 'skills'),
  path.join(HOME, '.claude_own', 'skills'),
  path.join(HOME, '.codex', 'skills'),
  path.join(HOME, '.gemini', 'config', 'skills'),
  path.join(HOME, '.gemini', 'skills'),
  path.join(HOME, '.config', 'opencode', 'skills'),
  path.join(HOME, '.cursor', 'skills'),
  path.join(HOME, '.openclaw', 'skills'),
];

for (const sdir of providerSkillDirs) {
  if (!isDir(sdir)) continue;
  for (const skill of CORE_SKILLS) {
    const src = path.join(HOME, '.agents', 'skills', skill);
    const dst = path.join(sdir, skill);
    if (!isDir(src)) continue;
    const st = lstatSafe(dst);
    if (!st || st.isSymbolicLink() || isManagedCopy(dst)) {
      linkOrCopy(src, dst, true);
    }
  }
}

if (JSON_MODE) {
  process.stdout.write('{}\n');
}
