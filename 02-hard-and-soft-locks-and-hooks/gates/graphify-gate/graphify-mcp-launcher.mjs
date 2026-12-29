#!/usr/bin/env node
/**
 * Cross-platform stdio MCP launcher for Graphify 0.9.132 (Linux, macOS, Windows).
 * Resolves the nearest project or parent workspace graph.json (stopping before HOME
 * and filesystem root), falling back to ~/.graphify/global-graph.json, or pure
 * multi-project mode.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = process.env.HOME || process.env.USERPROFILE || os.homedir();
const GLOBAL_GRAPH = path.join(HOME, '.graphify', 'global-graph.json');

function isNonEmptyFile(p) {
  try {
    const st = fs.statSync(p);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

function findGraphifyMcpBin() {
  const names = process.platform === 'win32'
    ? ['graphify-mcp.exe', 'graphify-mcp.cmd', 'graphify-mcp']
    : ['graphify-mcp'];
  const pathEnv = process.env.PATH || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const cand = path.join(dir, name);
      try {
        if (fs.statSync(cand).isFile()) return cand;
      } catch {
        // continue
      }
    }
  }
  const fallbacks = [
    path.join(HOME, '.local', 'bin', process.platform === 'win32' ? 'graphify-mcp.exe' : 'graphify-mcp'),
    path.join(HOME, '.local', 'share', 'uv', 'tools', 'graphifyy', process.platform === 'win32' ? 'Scripts' : 'bin', process.platform === 'win32' ? 'graphify-mcp.exe' : 'graphify-mcp'),
  ];
  for (const cand of fallbacks) {
    try {
      if (fs.statSync(cand).isFile()) return cand;
    } catch {
      // continue
    }
  }
  return process.platform === 'win32' ? 'graphify-mcp.exe' : 'graphify-mcp';
}

function resolveGraphArgs() {
  // 1. Honour explicit GRAPHIFY_OUT when it points to a real graph.json
  const explicit = process.env.GRAPHIFY_OUT;
  if (explicit) {
    const nested = path.join(explicit, 'graph.json');
    if (isNonEmptyFile(nested)) return ['--graph', nested];
    if (path.extname(explicit).toLowerCase() === '.json' && isNonEmptyFile(explicit)) {
      return ['--graph', explicit];
    }
  }

  // 2. Walk up from cwd (exclusive of HOME and filesystem root)
  let dir = process.cwd();
  let homeReal = HOME;
  try {
    dir = fs.realpathSync(dir);
  } catch {
    // keep raw cwd
  }
  try {
    homeReal = fs.realpathSync(HOME);
  } catch {
    // keep raw HOME
  }

  const normCmp = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
  while (dir) {
    const root = path.parse(dir).root;
    if (normCmp(dir) === normCmp(root) || normCmp(dir) === normCmp(homeReal)) {
      break;
    }
    const cand = path.join(dir, 'graphify-out', 'graph.json');
    if (isNonEmptyFile(cand)) return ['--graph', cand];
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  // 3. Fallback to global cross-project graph
  if (isNonEmptyFile(GLOBAL_GRAPH)) return ['--graph', GLOBAL_GRAPH];

  // 4. Pure multi-project mode
  return [];
}

const bin = findGraphifyMcpBin();
const args = resolveGraphArgs();
const useShell = process.platform === 'win32' && bin.toLowerCase().endsWith('.cmd');
const child = spawn(bin, args, { stdio: 'inherit', shell: useShell });

child.on('error', (err) => {
  process.stderr.write(`graphify-mcp-launcher: failed to start ${bin}: ${err.message}\n`);
  process.exit(127);
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code == null ? 0 : code);
});
