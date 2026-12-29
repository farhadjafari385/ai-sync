#!/usr/bin/env node
/**
 * Universal Graphify-First Gate & Session Orientation Tracker (Graphify 0.9.132)
 *
 * Enforces graph-first orientation on broad un-oriented codebase searches while
 * NEVER breaking targeted file reads, builds, tests, git commands, or stale/missing graphs.
 *
 * Providers supported:
 *   --stdin-antigravity-start   (SessionStart — strict protojson)
 *   --stdin-antigravity-pre     (PreToolUse  — strict protojson: decision + reason only)
 *   --stdin-antigravity-post    (PostToolUse — {})
 *   --stdin-claude-start        (SessionStart — resets on compact, optional additionalContext)
 *   --stdin-claude-pre          (PreToolUse  — once-per-session deny on broad search; advisory on Read/Glob)
 *   --stdin-claude-post         (PostToolUse — silent)
 *   --stdin-codex-pre           (PreToolUse  — NEVER emits additionalContext; once-per-session deny on broad search)
 *   --stdin-codex-post          (PostToolUse — silent)
 *   --stdin-cursor-pre          (beforeToolUse — once-per-session deny on broad search)
 *   --stdin-cursor-post         (postToolUse — silent)
 *   --self-test                 (deterministic unit test suite)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const STATE_DIR = process.env.GRAPHIFY_GATE_STATE_DIR
  || path.join(os.homedir(), '.config', 'graphify-gate', 'state');
const STAMP_TTL_MS = 600_000; // 10 min
const STATE_GC_MS = 86_400_000; // 24 h
const MIN_GRAPH_BYTES = 50;
const MAX_READ_NUDGES = 2;

const SEARCH_COMMANDS = new Set([
  'grep', 'egrep', 'fgrep', 'zgrep', 'rg', 'ripgrep', 'ag', 'ack', 'find', 'fd',
]);
const COMMAND_WRAPPERS = new Set([
  'sudo', 'command', 'exec', 'nohup', 'time', 'nice', 'ionice', 'env',
  'xargs', 'timeout', 'stdbuf', 'doas',
]);
const GRAPHIFY_READ_SUBCMDS = new Set([
  'query', 'explain', 'path', 'affected', 'god-nodes', 'cycles',
  'def', 'callers', 'callees', 'chain', 'importers', 'tests', 'outline',
  'section', 'benchmark',
]);
const GRAPHIFY_MCP_TOOLS = new Set([
  'query_graph', 'affected', 'get_node', 'get_section', 'get_neighbors',
  'get_community', 'god_nodes', 'graph_stats', 'shortest_path', 'import_cycles',
  'list_prs', 'get_pr_impact', 'triage_prs',
]);
const SOURCE_EXTS = new Set([
  '.py', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.php', '.go', '.rs',
  '.java', '.kt', '.scala', '.c', '.cc', '.cpp', '.h', '.hpp', '.cs', '.rb',
  '.swift', '.lua', '.zig', '.ex', '.exs', '.sql', '.vue', '.svelte', '.sh',
]);

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function safeRealpath(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

function sanitizeId(raw) {
  return String(raw || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
}

function extractSessionId(payload) {
  return sanitizeId(
    payload?.conversationId
    || payload?.session_id
    || payload?.sessionId
    || payload?.conversation_id
    || process.env.T3CODE_THREAD_ID
    || 'default',
  );
}

function extractToolName(payload) {
  return String(payload?.toolCall?.name || payload?.tool_name || payload?.toolName || payload?.tool || '');
}

function extractToolArgs(payload) {
  return payload?.toolCall?.args || payload?.tool_input || payload?.toolInput || payload?.input || payload?.args || {};
}

function extractCommand(args) {
  if (!args || typeof args !== 'object') return '';
  for (const key of ['CommandLine', 'command', 'cmd', 'script']) {
    if (typeof args[key] === 'string' && args[key].trim()) return args[key];
  }
  return '';
}

function extractTargetPath(args) {
  if (!args || typeof args !== 'object') return '';
  for (const key of ['file_path', 'Path', 'path', 'filePath', 'target_file']) {
    if (typeof args[key] === 'string' && args[key].trim()) return args[key];
  }
  return '';
}

function extractLeadingCd(cmd) {
  if (!cmd) return '';
  const m = cmd.match(/^\s*cd\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/);
  const raw = m ? (m[1] || m[2] || m[3] || '') : '';
  if (!raw || raw.includes('$') || raw === '-') return '';
  const expanded = raw.startsWith('~/') ? path.join(os.homedir(), raw.slice(2)) : raw;
  return path.isAbsolute(expanded) ? expanded : '';
}

function findNearestGraph(startDirs) {
  const home = safeRealpath(os.homedir());
  const visited = new Set();
  for (const rawStart of startDirs) {
    if (!rawStart || typeof rawStart !== 'string') continue;
    let dir = safeRealpath(rawStart);
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isFile()) {
        dir = path.dirname(dir);
      }
    } catch {
      continue;
    }
    while (dir && dir !== path.dirname(dir) && dir !== home) {
      if (visited.has(dir)) break;
      visited.add(dir);
      const graphDir = path.join(dir, 'graphify-out');
      const graphPath = path.join(graphDir, 'graph.json');
      try {
        const st = fs.statSync(graphPath);
        if (st.isFile() && st.size > 0) {
          const needsUpdate = fs.existsSync(path.join(graphDir, 'needs_update'));
          return {
            projectRoot: dir,
            graphDir,
            graphPath,
            size: st.size,
            mtimeMs: st.mtimeMs,
            stale: needsUpdate || st.size < MIN_GRAPH_BYTES,
          };
        }
      } catch {
        // continue walking up
      }
      dir = path.dirname(dir);
    }
  }
  return null;
}

function candidateStartDirs(payload, cmd = '') {
  const dirs = [];
  const cdDir = extractLeadingCd(cmd);
  if (cdDir) dirs.push(cdDir);
  if (typeof payload?.cwd === 'string' && payload.cwd) dirs.push(payload.cwd);
  if (Array.isArray(payload?.workspacePaths)) {
    for (const wp of payload.workspacePaths) {
      if (typeof wp === 'string' && wp) dirs.push(wp);
    }
  }
  if (Array.isArray(payload?.workspace_roots)) {
    for (const wp of payload.workspace_roots) {
      if (typeof wp === 'string' && wp) dirs.push(wp);
    }
  }
  if (process.env.CLAUDE_PROJECT_DIR) dirs.push(process.env.CLAUDE_PROJECT_DIR);
  dirs.push(process.cwd());
  return dirs;
}

function loadSummaryText(graph) {
  try {
    const sumPath = path.join(graph.graphDir, '.graphify_summary.json');
    if (fs.existsSync(sumPath)) {
      const s = JSON.parse(fs.readFileSync(sumPath, 'utf8'));
      if (typeof s.nodes === 'number' && typeof s.edges === 'number') {
        const parts = [`${s.nodes} nodes`, `${s.edges} edges`];
        if (typeof s.communities === 'number') parts.push(`${s.communities} communities`);
        if (typeof s.updatedAt === 'string') parts.push(`updated ${s.updatedAt.slice(0, 10)}`);
        return parts.join(', ');
      }
    }
  } catch {
    // fallback to mtime
  }
  const day = new Date(graph.mtimeMs).toISOString().slice(0, 10);
  const mb = (graph.size / (1024 * 1024)).toFixed(1);
  return `${mb} MB, updated ${day}`;
}

function statePathFor(sid) {
  return path.join(STATE_DIR, `${sanitizeId(sid)}.json`);
}

function gcStateDir() {
  try {
    const now = Date.now();
    for (const entry of fs.readdirSync(STATE_DIR)) {
      const fp = path.join(STATE_DIR, entry);
      try {
        if (now - fs.statSync(fp).mtimeMs > STATE_GC_MS) fs.unlinkSync(fp);
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

function loadState(sid, graphPath = '') {
  const empty = { oriented: false, redirectedOnce: false, nudges: 0, lastGraphPath: graphPath, updatedAt: Date.now() };
  try {
    const fp = statePathFor(sid);
    if (!fs.existsSync(fp)) return empty;
    const raw = JSON.parse(fs.readFileSync(fp, 'utf8'));
    if (!raw || typeof raw !== 'object') return empty;
    if (graphPath && raw.lastGraphPath && raw.lastGraphPath !== graphPath) {
      return empty;
    }
    return {
      oriented: Boolean(raw.oriented),
      redirectedOnce: Boolean(raw.redirectedOnce),
      nudges: Number.isFinite(raw.nudges) ? raw.nudges : 0,
      lastGraphPath: graphPath || raw.lastGraphPath || '',
      updatedAt: Date.now(),
    };
  } catch {
    return empty;
  }
}

function saveState(sid, st) {
  try {
    const existed = fs.existsSync(STATE_DIR);
    fs.mkdirSync(STATE_DIR, { recursive: true });
    st.updatedAt = Date.now();
    const fp = statePathFor(sid);
    const isNew = !fs.existsSync(fp);
    fs.writeFileSync(fp, JSON.stringify(st), 'utf8');
    if (!existed || isNew) gcStateDir();
  } catch {
    // fail open
  }
}

function isQueryStampFresh(graphDir) {
  try {
    const stamp = path.join(graphDir, 'cache', 'last_query_stamp');
    const st = fs.statSync(stamp);
    return (Date.now() - st.mtimeMs) < STAMP_TTL_MS;
  } catch {
    return false;
  }
}

function touchQueryStamp(graphDir) {
  try {
    const cacheDir = path.join(graphDir, 'cache');
    fs.mkdirSync(cacheDir, { recursive: true });
    const stamp = path.join(cacheDir, 'last_query_stamp');
    const now = new Date();
    try {
      fs.utimesSync(stamp, now, now);
    } catch {
      fs.writeFileSync(stamp, String(Date.now()), 'utf8');
    }
  } catch {
    // fail open
  }
}

function isGraphifyCliRead(cmd) {
  if (!cmd || typeof cmd !== 'string') return false;
  return /(?:^|[;&|]\s*|\$\(\s*|\/\s*)(?:\/[^\s'"]*\/)?graphify\s+(query|explain|path|affected|god-nodes|cycles|def|callers|callees|chain|importers|tests|outline|section|benchmark)\b/.test(cmd);
}

function isGraphifyMcpTool(toolName) {
  if (!toolName) return false;
  const lower = toolName.toLowerCase();
  if (lower.startsWith('mcp__graphify__') || lower.startsWith('mcp_graphify_')) return true;
  if (GRAPHIFY_MCP_TOOLS.has(lower)) return true;
  for (const t of GRAPHIFY_MCP_TOOLS) {
    if (lower.endsWith(`_${t}`) || lower.endsWith(`__${t}`)) return true;
  }
  return false;
}

function stripHeredocs(cmd) {
  let text = String(cmd || '');
  const opener = /<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/g;
  let match;
  while ((match = opener.exec(text)) !== null) {
    const nl = text.indexOf('\n', match.index + match[0].length);
    if (nl === -1) break;
    const word = match[2];
    const termRe = new RegExp(`^\\s*${word}\\s*$`, 'm');
    const tail = text.slice(nl + 1);
    const tm = termRe.exec(tail);
    if (!tm) {
      text = text.slice(0, nl + 1);
      break;
    }
    text = text.slice(0, nl + 1) + tail.slice(tm.index + tm[0].length);
    opener.lastIndex = nl + 1;
  }
  return text;
}

function tokenizePreservingQuotes(segment) {
  const tokens = [];
  const re = /"([^"]*)"|'([^']*)'|([^\s]+)/g;
  let m;
  while ((m = re.exec(segment)) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3]);
  }
  return tokens;
}

function isInsideDir(targetPath, baseDir) {
  const rel = path.relative(safeRealpath(baseDir), safeRealpath(targetPath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function resolveCandidate(raw, baseDir) {
  if (!raw) return '';
  if (raw === '~') return os.homedir();
  if (raw.startsWith('~/')) return path.join(os.homedir(), raw.slice(2));
  if (path.isAbsolute(raw)) return raw;
  return path.resolve(baseDir, raw);
}

function isPathScopedOutsideOrGraphOut(targetPath, graph, baseDir) {
  const resolved = resolveCandidate(targetPath, baseDir);
  if (!isInsideDir(resolved, graph.projectRoot)) return true;
  if (isInsideDir(resolved, graph.graphDir)) return true;
  return false;
}

function isBroadSearchCommand(cmd, graph, cwd) {
  if (!cmd || typeof cmd !== 'string') return false;
  const cleaned = stripHeredocs(cmd);
  // Split while remembering whether a segment is reading stdin from a single pipe `|`.
  const parts = cleaned.split(/(\|\|?|[;&\n]|\$\(|`|\(|\)|\{|\})/);
  let currentCwd = cwd || graph.projectRoot;
  let piped = false;

  for (let i = 0; i < parts.length; i += 2) {
    if (i > 0) {
      const sep = parts[i - 1];
      piped = sep === '|';
    }
    const rawSeg = parts[i].trim();
    if (!rawSeg) continue;
    const tokens = tokenizePreservingQuotes(rawSeg);
    if (tokens.length === 0) continue;

    // Skip env assignments and wrappers
    let idx = 0;
    while (idx < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx])) idx++;
    while (idx < tokens.length) {
      const base = path.basename(tokens[idx]).toLowerCase();
      if (!COMMAND_WRAPPERS.has(base)) break;
      idx++;
      while (idx < tokens.length && tokens[idx].startsWith('-')) {
        const flag = tokens[idx++];
        if ((base === 'timeout' || base === 'env' || base === 'nice') && /^-[nu]$/.test(flag) && idx < tokens.length) {
          idx++;
        }
      }
      if (base === 'timeout' && idx < tokens.length && /^\d+[smhd]?$/.test(tokens[idx])) idx++;
    }
    if (idx >= tokens.length) continue;

    const exe = path.basename(tokens[idx]).toLowerCase().replace(/\.exe$/, '');
    const args = tokens.slice(idx + 1);

    // Track `cd <dir>` within compound commands (e.g. `cd /tmp && grep ...`)
    if (exe === 'cd' && args[0] && !args[0].includes('$') && args[0] !== '-') {
      currentCwd = resolveCandidate(args[0], currentCwd);
      continue;
    }

    // Never treat graphify itself or piped output filters as broad codebase search
    if (exe === 'graphify' || piped) continue;
    if (!SEARCH_COMMANDS.has(exe)) continue;

    // Allow shallow find/fd (-maxdepth 0 or 1) since that's just a single-dir listing
    if (exe === 'find' || exe === 'fd') {
      const maxIdx = args.findIndex((a) => a === '-maxdepth' || a === '--max-depth' || a === '-d');
      if (maxIdx !== -1 && (args[maxIdx + 1] === '0' || args[maxIdx + 1] === '1')) {
        continue;
      }
    }

    // Inspect literal path operands; if ALL explicit path targets are outside projectRoot
    // or inside graphify-out/, allow without redirect.
    const pathArgs = [];
    let afterPattern = (exe === 'find' || exe === 'fd');
    for (let j = 0; j < args.length; j++) {
      const a = args[j];
      if (a === '--') {
        if (j + 1 < args.length && !afterPattern) { j++; afterPattern = true; }
        continue;
      }
      if (a.startsWith('-')) {
        if ((exe === 'find' || exe === 'fd') && (a === '-name' || a === '-iname' || a === '-path' || a === '-type' || a === '-maxdepth' || a === '-mindepth' || a === '-not' || a === '-d' || a === '-t' || a === '-e')) {
          j++;
          continue;
        }
        if ((a === '-e' || a === '-f' || a === '--regexp' || a === '--file') && (exe === 'grep' || exe === 'egrep' || exe === 'fgrep' || exe === 'rg')) {
          afterPattern = true;
          j++;
          continue;
        }
        if ((a === '-g' || a === '--glob' || a === '-t' || a === '--type' || a === '-m' || a === '--max-count' || a === '-A' || a === '-B' || a === '-C' || a === '--include' || a === '--exclude' || a === '--exclude-dir') && j + 1 < args.length) {
          j++;
          continue;
        }
        continue;
      }
      if (exe === 'find') {
        if (a === '!' || a === '(' || a === ')' || a === '-o' || a === '-a') continue;
        pathArgs.push(a);
        continue;
      }
      if (!afterPattern) {
        afterPattern = true;
        continue;
      }
      pathArgs.push(a);
    }

    // If single explicit target is an existing file, allow targeted search
    if (pathArgs.length === 1) {
      const resolved = resolveCandidate(pathArgs[0], currentCwd);
      try {
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) continue;
      } catch {
        // ignore
      }
    }

    if (pathArgs.length > 0) {
      const anyRelevant = pathArgs.some((p) => !isPathScopedOutsideOrGraphOut(p, graph, currentCwd));
      if (!anyRelevant) continue;
    } else if (!isInsideDir(currentCwd, graph.projectRoot)) {
      continue;
    }

    return true;
  }
  return false;
}

function isBroadGrepTool(args, graph, cwd) {
  const rawPath = extractTargetPath(args);
  if (!rawPath) return true;
  const resolved = resolveCandidate(rawPath, cwd || graph.projectRoot);
  if (!isInsideDir(resolved, graph.projectRoot)) return false;
  if (isInsideDir(resolved, graph.graphDir)) return false;
  try {
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) return false;
  } catch {
    // ignore
  }
  return true;
}

function isSourceReadTarget(args, graph, cwd) {
  const rawPath = extractTargetPath(args);
  if (!rawPath) return false;
  const resolved = resolveCandidate(rawPath, cwd || graph.projectRoot);
  if (!isInsideDir(resolved, graph.projectRoot)) return false;
  if (isInsideDir(resolved, graph.graphDir)) return false;
  const ext = path.extname(resolved).toLowerCase();
  return SOURCE_EXTS.has(ext);
}

function redirectReason(graph) {
  return `[graphify] Knowledge graph available at ${graph.graphPath}. `
    + 'Query it first via MCP (query_graph, get_node, affected, shortest_path) '
    + 'or CLI (graphify def NAME, graphify callers NAME, graphify query "<question>", '
    + 'graphify outline FILE) to pinpoint exact files with fewer tokens, then read '
    + 'only the target lines before editing. (One-time redirect; retrying this search is allowed.)';
}

function evaluate(mode, payload, env = process.env) {
  if (env.GRAPHIFY_GATE_DISABLE === '1') {
    return { action: 'silent' };
  }

  const toolName = extractToolName(payload);
  const args = extractToolArgs(payload);
  const cmd = extractCommand(args);
  const startDirs = candidateStartDirs(payload, cmd);
  const graph = findNearestGraph(startDirs);
  const sid = extractSessionId(payload);

  // PostToolUse handlers: mark orientation on Graphify MCP or CLI reads
  if (mode.endsWith('-post')) {
    const usedGraph = isGraphifyMcpTool(toolName) || isGraphifyCliRead(cmd);
    if (usedGraph && graph) {
      const st = loadState(sid, graph.graphPath);
      st.oriented = true;
      st.lastGraphPath = graph.graphPath;
      saveState(sid, st);
      touchQueryStamp(graph.graphDir);
    }
    return { action: 'silent' };
  }

  // SessionStart handlers
  if (mode === '--stdin-antigravity-start') {
    if (!graph) return { action: 'empty_obj' };
    const summary = loadSummaryText(graph);
    const staleNote = graph.stale ? ' (stale — run `graphify update .` after reading disk)' : '';
    const msg = `[graphify] Knowledge graph active at ${graph.graphPath} (${summary})${staleNote}. `
      + 'Use `query_graph` (MCP) or `graphify def`/`callers`/`importers`/`outline`/`query` BEFORE broad grep/find or multi-file reads, '
      + 'then read only the exact target lines before editing.';
    return {
      action: 'json',
      body: { injectSteps: [{ systemMessage: { systemMessage: msg } }] },
    };
  }

  if (mode === '--stdin-claude-start') {
    if (payload?.source === 'compact' && graph) {
      saveState(sid, { oriented: false, redirectedOnce: false, nudges: 0, lastGraphPath: graph.graphPath, updatedAt: Date.now() });
    }
    if (!graph) return { action: 'silent' };
    const summary = loadSummaryText(graph);
    return {
      action: 'json',
      body: {
        hookSpecificOutput: {
          hookEventName: 'SessionStart',
          additionalContext: `[graphify] Knowledge graph active at ${graph.graphPath} (${summary}). Prefer graphify MCP/CLI terse lookups (def, callers, query_graph) before broad grep/find, then read target lines directly.`,
        },
      },
    };
  }

  // PreToolUse handlers
  if (!graph || graph.stale) {
    return { action: 'allow' };
  }

  const cwd = (typeof payload?.cwd === 'string' && payload.cwd) ? payload.cwd : graph.projectRoot;
  const st = loadState(sid, graph.graphPath);
  const oriented = st.oriented;

  if (mode === '--stdin-antigravity-pre') {
    if (/^run_command$/i.test(toolName) && isBroadSearchCommand(cmd, graph, cwd)) {
      if (!oriented && !st.redirectedOnce) {
        st.redirectedOnce = true;
        saveState(sid, st);
        return { action: 'json', body: { decision: 'deny', reason: redirectReason(graph) } };
      }
    }
    return { action: 'allow' };
  }

  if (mode === '--stdin-claude-pre') {
    const isBash = /^bash$/i.test(toolName);
    const isGrep = /^grep$/i.test(toolName);
    const isReadOrGlob = /^(read|glob)$/i.test(toolName);

    if ((isBash && isBroadSearchCommand(cmd, graph, cwd)) || (isGrep && isBroadGrepTool(args, graph, cwd))) {
      if (!oriented && !st.redirectedOnce) {
        st.redirectedOnce = true;
        saveState(sid, st);
        return {
          action: 'json',
          body: {
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              permissionDecision: 'deny',
              permissionDecisionReason: redirectReason(graph),
            },
          },
        };
      }
      return { action: 'silent' };
    }

    if (isReadOrGlob && !oriented && st.nudges < MAX_READ_NUDGES && isSourceReadTarget(args, graph, cwd)) {
      st.nudges += 1;
      saveState(sid, st);
      return {
        action: 'json',
        body: {
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            additionalContext: `[graphify] Index at ${graph.graphPath}. Prefer query_graph (MCP) or graphify def/callers/outline/query before browsing raw files; read target lines directly once located.`,
          },
        },
      };
    }
    return { action: 'silent' };
  }

  if (mode === '--stdin-codex-pre') {
    // CRITICAL: Codex Desktop rejects `additionalContext` on PreToolUse — NEVER emit it!
    if (isBroadSearchCommand(cmd, graph, cwd)) {
      if (!oriented && !st.redirectedOnce) {
        st.redirectedOnce = true;
        saveState(sid, st);
        return {
          action: 'json',
          body: {
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              permissionDecision: 'deny',
              permissionDecisionReason: redirectReason(graph),
            },
          },
        };
      }
    }
    return { action: 'silent' };
  }

  if (mode === '--stdin-cursor-pre') {
    const isSearchTool = /^(grep|ripgrep)$/i.test(toolName);
    if ((isSearchTool && isBroadGrepTool(args, graph, cwd)) || (cmd && isBroadSearchCommand(cmd, graph, cwd))) {
      if (!oriented && !st.redirectedOnce) {
        st.redirectedOnce = true;
        saveState(sid, st);
        const reason = redirectReason(graph);
        return {
          action: 'json',
          body: { permission: 'deny', userMessage: reason, agentMessage: reason },
        };
      }
    }
    return { action: 'silent' };
  }

  return { action: 'allow' };
}

function runSelfTest() {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'graphify-gate-test-'));
  const origStateDir = process.env.GRAPHIFY_GATE_STATE_DIR;
  let passed = 0;
  let failed = 0;

  function assert(cond, msg) {
    if (cond) {
      passed++;
    } else {
      failed++;
      console.error('FAIL:', msg);
    }
  }

  try {
    const proj = path.join(tmpBase, 'proj');
    const sub = path.join(proj, 'src');
    const unindexed = path.join(tmpBase, 'plain');
    fs.mkdirSync(path.join(proj, 'graphify-out'), { recursive: true });
    fs.mkdirSync(sub, { recursive: true });
    fs.mkdirSync(unindexed, { recursive: true });
    const gPath = path.join(proj, 'graphify-out', 'graph.json');
    fs.writeFileSync(gPath, JSON.stringify({ nodes: [{ id: 'a' }, { id: 'b' }], links: [{ source: 'a', target: 'b' }] }));
    fs.writeFileSync(path.join(proj, 'graphify-out', '.graphify_summary.json'), JSON.stringify({ nodes: 2, edges: 1, communities: 1, updatedAt: '2026-12-22T00:00:00Z' }));
    fs.writeFileSync(path.join(sub, 'app.ts'), 'export const x = 1;\n');

    // Override state dir via symlink-safe temp
    const testState = path.join(tmpBase, 'state');
    fs.mkdirSync(testState, { recursive: true });
    // Note: STATE_DIR is captured at module load; use unique session IDs and clean up after
    const pfx = `selftest_${Date.now()}_`;

    // 1. Antigravity SessionStart — strict protojson
    const agStart = evaluate('--stdin-antigravity-start', { cwd: sub, conversationId: pfx + 'ag1' });
    assert(agStart.action === 'json', 'ag start returns json');
    assert(Array.isArray(agStart.body?.injectSteps) && agStart.body.injectSteps[0]?.systemMessage?.systemMessage?.includes('2 nodes, 1 edges'), 'ag start injects summary');
    assert(Object.keys(agStart.body).every((k) => ['injectSteps', 'terminationBehavior'].includes(k)), 'ag start uses strict protojson keys only');

    // 2. Antigravity PreToolUse — broad search denies once, retry allows, strict keys
    const agPre1 = evaluate('--stdin-antigravity-pre', { cwd: proj, conversationId: pfx + 'ag2', toolCall: { name: 'run_command', args: { CommandLine: 'rg AuthService src/' } } });
    assert(agPre1.body?.decision === 'deny' && typeof agPre1.body?.reason === 'string', 'ag pre denies first broad search');
    assert(Object.keys(agPre1.body).every((k) => ['decision', 'reason'].includes(k)), 'ag pre strict keys only (no additionalContext)');

    const agPre2 = evaluate('--stdin-antigravity-pre', { cwd: proj, conversationId: pfx + 'ag2', toolCall: { name: 'run_command', args: { CommandLine: 'rg AuthService src/' } } });
    assert(agPre2.action === 'allow', 'ag pre allows retry after one-time deny');

    // 3. Antigravity PostToolUse MCP marks oriented for THAT session + touches stamp (without silencing a brand-new session)
    evaluate('--stdin-antigravity-post', { cwd: proj, conversationId: pfx + 'ag3', toolCall: { name: 'mcp_graphify_query_graph', args: { question: 'auth' } } });
    const agPre3 = evaluate('--stdin-antigravity-pre', { cwd: proj, conversationId: pfx + 'ag3', toolCall: { name: 'run_command', args: { CommandLine: 'grep -rn auth src/' } } });
    assert(agPre3.action === 'allow', 'ag pre allows search after MCP query_graph');
    assert(isQueryStampFresh(path.join(proj, 'graphify-out')), 'post touches last_query_stamp');

    // 4. Piped filter search is allowed (not broad codebase search)
    const agPipe = evaluate('--stdin-antigravity-pre', { cwd: proj, conversationId: pfx + 'ag4', toolCall: { name: 'run_command', args: { CommandLine: 'ls -la | grep ts' } } });
    assert(agPipe.action === 'allow', 'piped grep filter is allowed');

    // 5. Non-indexed dir is allowed
    const agPlain = evaluate('--stdin-antigravity-pre', { cwd: unindexed, conversationId: pfx + 'ag5', toolCall: { name: 'run_command', args: { CommandLine: 'rg foo .' } } });
    assert(agPlain.action === 'allow', 'unindexed dir is allowed');

    // 6. Codex PreToolUse — NEVER emits additionalContext
    const cxPre1 = evaluate('--stdin-codex-pre', { cwd: proj, session_id: pfx + 'cx1', tool_name: 'Bash', tool_input: { command: 'rg foo src/' } });
    assert(cxPre1.body?.hookSpecificOutput?.permissionDecision === 'deny', 'codex pre denies first broad search');
    assert(!('additionalContext' in (cxPre1.body?.hookSpecificOutput || {})), 'codex pre NEVER emits additionalContext');
    const cxPre2 = evaluate('--stdin-codex-pre', { cwd: proj, session_id: pfx + 'cx1', tool_name: 'Bash', tool_input: { command: 'rg foo src/' } });
    assert(cxPre2.action === 'silent', 'codex pre allows retry');

    // 7. Claude PreToolUse — broad Grep denies once; Read gives advisory nudge (never denies)
    const clGrep = evaluate('--stdin-claude-pre', { cwd: proj, session_id: pfx + 'cl1', tool_name: 'Grep', tool_input: { pattern: 'foo', path: sub } });
    assert(clGrep.body?.hookSpecificOutput?.permissionDecision === 'deny', 'claude Grep on dir denies once');
    const clRead = evaluate('--stdin-claude-pre', { cwd: proj, session_id: pfx + 'cl2', tool_name: 'Read', tool_input: { file_path: path.join(sub, 'app.ts') } });
    assert(Boolean(clRead.body?.hookSpecificOutput?.additionalContext) && !clRead.body?.hookSpecificOutput?.permissionDecision, 'claude Read nudges without denying');

    // 8. Cursor beforeToolUse — broad search denies once
    const cuPre1 = evaluate('--stdin-cursor-pre', { cwd: proj, conversation_id: pfx + 'cu1', tool_name: 'Shell', tool_input: { command: 'find . -name "*.ts"' } });
    assert(cuPre1.body?.permission === 'deny', 'cursor denies first broad find');
    const cuPre2 = evaluate('--stdin-cursor-pre', { cwd: proj, conversation_id: pfx + 'cu1', tool_name: 'Shell', tool_input: { command: 'find . -name "*.ts"' } });
    assert(cuPre2.action === 'silent', 'cursor allows retry');

    // 9. Targeted single-file grep is allowed; find -maxdepth 1 is allowed
    const singleFile = evaluate('--stdin-codex-pre', { cwd: proj, session_id: pfx + 'cx2', tool_name: 'Bash', tool_input: { command: `grep -n export ${path.join(sub, 'app.ts')}` } });
    assert(singleFile.action === 'silent', 'single-file grep allowed');
    const shallowFind = evaluate('--stdin-codex-pre', { cwd: proj, session_id: pfx + 'cx3', tool_name: 'Bash', tool_input: { command: 'find . -maxdepth 1 -type f' } });
    assert(shallowFind.action === 'silent', 'find -maxdepth 1 allowed');

    // 10. Escape hatch GRAPHIFY_GATE_DISABLE=1
    const disabled = evaluate('--stdin-antigravity-pre', { cwd: proj, conversationId: pfx + 'dis', toolCall: { name: 'run_command', args: { CommandLine: 'rg foo .' } } }, { ...process.env, GRAPHIFY_GATE_DISABLE: '1' });
    assert(disabled.action === 'silent', 'GRAPHIFY_GATE_DISABLE=1 bypasses gate');

    // 11. Stale graph (needs_update present) bypasses redirect
    fs.writeFileSync(path.join(proj, 'graphify-out', 'needs_update'), '1');
    const staleRes = evaluate('--stdin-antigravity-pre', { cwd: proj, conversationId: pfx + 'stale', toolCall: { name: 'run_command', args: { CommandLine: 'rg foo .' } } });
    assert(staleRes.action === 'allow', 'stale graph never blocks');

    // 12. Clean up selftest state files
    for (const f of fs.readdirSync(STATE_DIR).filter((n) => n.startsWith(pfx))) {
      fs.unlinkSync(path.join(STATE_DIR, f));
    }
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
    if (origStateDir === undefined) delete process.env.GRAPHIFY_GATE_STATE_DIR;
    else process.env.GRAPHIFY_GATE_STATE_DIR = origStateDir;
  }

  console.log(`GRAPHIFY-GATE SELF-TEST: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

const mode = process.argv[2] || '';
if (mode === '--self-test') {
  runSelfTest();
}

const raw = readStdin();
let payload = {};
if (raw.trim()) {
  try {
    payload = JSON.parse(raw);
  } catch {
    payload = {};
  }
}

try {
  const res = evaluate(mode, payload);
  if (res.action === 'json') {
    process.stdout.write(JSON.stringify(res.body) + '\n');
  } else if (res.action === 'empty_obj') {
    process.stdout.write('{}\n');
  } else if (res.action === 'allow' && (mode.startsWith('--stdin-antigravity-'))) {
    process.stdout.write(mode.endsWith('-pre') ? '{"decision":"allow"}\n' : '{}\n');
  } else if (mode === '--stdin-antigravity-post') {
    process.stdout.write('{}\n');
  }
} catch {
  // Fail open always
  if (mode === '--stdin-antigravity-pre') {
    process.stdout.write('{"decision":"allow"}\n');
  } else if (mode.startsWith('--stdin-antigravity-')) {
    process.stdout.write('{}\n');
  }
}
process.exit(0);
