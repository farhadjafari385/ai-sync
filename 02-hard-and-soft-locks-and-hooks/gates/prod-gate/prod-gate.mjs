#!/usr/bin/env node
/**
 * Universal Deterministic Production Safety & Anti-Lying Gate (v1.0)
 * Enforces hard prod guardrails and post-change verification across:
 *   - Antigravity (all T3 accounts + standalone via ~/.gemini/config/hooks.json)
 *   - Claude Code (~/.claude + ~/.claude_own via settings.json)
 *   - Codex (~/.codex/hooks.json)
 *   - Cursor (~/.cursor/hooks.json)
 *   - Git global pre-commit (~/.config/ui-gate/git-hooks/pre-commit)
 *
 * Zero external dependencies — pure Node.js ESM.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';

const STATE_DIR = path.join(os.homedir(), '.config', 'prod-gate', 'state');
const STATE_TTL_MS = 24 * 60 * 60 * 1000;

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function ensureStateDir() {
  fs.mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
}

function sanitizeId(raw) {
  return String(raw || 'default').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 96) || 'default';
}

function statePath(sessionId) {
  return path.join(STATE_DIR, `${sanitizeId(sessionId)}.json`);
}

function loadState(sessionId) {
  try {
    const p = statePath(sessionId);
    if (!fs.existsSync(p)) return defaultState();
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (Date.now() - (data.updatedAt || 0) > STATE_TTL_MS) return defaultState();
    return { ...defaultState(), ...data };
  } catch {
    return defaultState();
  }
}

function defaultState() {
  return {
    mutatedProd: false,
    lastMutationTs: 0,
    lastMutationCmd: '',
    lastVerificationTs: 0,
    lastVerificationCmd: '',
    lastCommandFailed: false,
    lastFailedCmd: '',
    builtDistDirs: [],
    coreProofApprovedTs: 0,
    aiMediaEditedTs: 0,
    aiMediaEditedFiles: [],
    mediaInspectedTs: 0,
    mediaInspectedFile: '',
    mediaInspectedLowRes: false,
    uiVisualEditedTs: 0,
    uiVisualEditedFiles: [],
    uiEditedChars: 0,
    newUiScreenFiles: [],
    readSkills: [],
    readDesignRefs: [],
    visualReceiptTs: 0,
    visualReceiptPath: '',
    visualReceiptStatus: '',
    visualReceiptMode: '',
    visualReceiptAuthenticated: false,
    visualReceiptRoutes: 0,
    visualReceiptRtl: false,
    visualReceiptDark: false,
    uiGateCheckedTs: 0,
    lastCodeEditTs: 0,
    lastCodeEditFiles: [],
    lastExecPassTs: 0,
    contractMinTotal: {},
    contractTouchedTs: 0,
    editedSourceFiles: [],
    todoSteps: [],
    todoUpdatedTs: 0,
    stopBlockCount: 0,
    updatedAt: Date.now(),
  };
}

function saveState(sessionId, state) {
  try {
    ensureStateDir();
    state.updatedAt = Date.now();
    const p = statePath(sessionId);
    const tmp = `${p}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, p);
    // Opportunistic prune of stale state files
    const now = Date.now();
    for (const f of fs.readdirSync(STATE_DIR)) {
      if (!f.endsWith('.json')) continue;
      const fp = path.join(STATE_DIR, f);
      try {
        const st = fs.statSync(fp);
        if (now - st.mtimeMs > STATE_TTL_MS) fs.unlinkSync(fp);
      } catch {
        // ignore
      }
    }
  } catch {
    // never crash hook on state I/O
  }
}

function extractSessionId(payload) {
  return (
    payload?.conversationId ||
    payload?.session_id ||
    payload?.sessionId ||
    payload?.thread_id ||
    payload?.transcriptPath ||
    payload?.transcript_path ||
    'default'
  );
}

function extractToolName(payload) {
  return String(
    payload?.toolCall?.name ||
    payload?.tool_name ||
    payload?.toolName ||
    payload?.name ||
    ''
  );
}

function extractToolArgs(payload) {
  return (
    payload?.toolCall?.args ||
    payload?.tool_input ||
    payload?.toolInput ||
    payload?.input ||
    payload?.args ||
    {}
  );
}

function extractCommand(args) {
  if (!args || typeof args !== 'object') return '';
  return String(
    args.CommandLine ||
    args.command ||
    args.cmd ||
    args.script ||
    ''
  );
}

function extractFilePath(args) {
  if (!args || typeof args !== 'object') return '';
  return String(
    args.Path ||
    args.file_path ||
    args.filePath ||
    args.TargetFile ||
    args.path ||
    ''
  );
}

// ============================================================================
// COMMAND CLASSIFICATION ENGINE
// ============================================================================

const GATE_SELF_PATHS_RE = /(\.config\/(prod-gate|ui-gate)|\.gemini\/config\/(hooks\.json|GEMINI\.md)|\.t3\/userdata\/providers\/antigravity\/[^/]+\/config\/(hooks\.json|GEMINI\.md)|\.claude(_own|_secondary)?\/(settings\.json|CLAUDE\.md)|\.codex\/(hooks\.json|AGENTS\.md)|\.cursor\/hooks\.json|\.config\/opencode\/AGENTS\.md)/i;
const NEW_FEATURE_ENTRYPOINT_RE = /(?:^|\/)(?:pages|Controllers|features)\/[^/]+(?:\/[^/]+)*\.(tsx|jsx|php|py)$|(?:^|\/)services\/diffusion\/[^/]+\.py$/i;
const NON_ENTRYPOINT_EXCLUSION_RE = /(?:^|\/)(?:tests?|__tests__|spec|brain|scratch|\.config)\/|\.(test|spec)\.[a-z]+$|Test\.php$|\/test_[^/]+\.py$/i;
const AI_MEDIA_PIPELINE_RE = /(?:^|\/)(?:ai-engine\/src\/engine\/(?:features|services\/diffusion|media)\/|engine\/app\/(?:features|modules)\/)[^/]+\.py$/i;
const REAL_MEDIA_FILE_RE = /\.(png|jpe?g|webp|gif|bmp|mp4|webm|mov|mkv|wav|mp3|ogg|m4a|flac)$/i;
const IS_CREATE_TOOL_RE = /^(write_file|write_to_file|Write)$/i;
const IS_WRITE_OR_EDIT_TOOL_RE = /^(write_file|edit_file|write_to_file|replace_file_content|multi_replace_file_content|Write|Edit|MultiEdit|StrReplace|apply_patch)$/i;
const IS_READ_TOOL_RE = /^(read_file|Read|view_file)$/i;
const WEB_UI_SOURCE_RE = /\.(?:tsx|jsx|vue|svelte|astro|html|htm|css|scss|sass|less)$/i;
const MOBILE_RN_PATH_RE = /(?:^|\/)mobile\//i;
const UI_SUBSTANTIAL_CHARS = 2000;
const UI_NEW_FILE_MIN_CHARS = 800;
const IS_DELEGATION_TOOL_RE = /^(?:(?:mcp[_-]{1,2}t3-code[_-]{1,2})?delegate_task|invoke_subagent|Agent|Task|spawn_agent)$/i;
const NON_AUTHORING_ROLE_RE = /^(research|explore|review|test|plan|guide|image-generator|claude-code-guide|statusline-setup)$/i;
const DELEGATE_UI_FILE_RE = /(?:^|[\s"'`([\/])[^\s"'`]*\.(?:tsx|jsx|vue|svelte|astro|css|scss|sass|less|html|htm)\b|(?:^|[\s"'`([\/])(?:apps\/[a-z0-9_-]+|frontend|admin|storefront|backoffice|web|client|mobile)\/(?:src|app)\/(?:pages|components|layouts|\(tabs\)|screens|views|areas|styles)\b/i;
const DELEGATE_UI_INTENT_RE = /\b(redesign|responsive\s+(?:ui|ux|layout|page|pages|view|views|screen|screens|grid|detail|history|dashboard|design|fix|fixes)|ui\/ux|ui\s+(?:redesign|polish|overhaul|layout|component|components|page|pages|screen|screens|views?)|(?:page|component)\s+(?:layout|redesign|styling|ui|ux)|(?:frontend|backoffice|storefront|admin|console|panel|dashboard)\s+(?:page|pages|view|views|ui|ux|layout|redesign|component|components|console\s+ui)|css\s+(?:layout|styling|grid|flex)|landing\s+page|design\s+system|visual\s+(?:redesign|polish|overhaul)|mobile\s+layout|tailwind|material[\s-]ui|\bmui\b)\b/i;
const DELEGATE_AUTHOR_VERB_RE = /\b(create|build|edit|modify|update|fix|redesign|design|refactor|rewrite|implement|make|style|polish|wire|add|replace|overhaul|extract|convert|improve)\b/i;
const DELEGATE_READONLY_VERB_RE = /\b(audit|inspect|research|read[- ]only|analyze|investigate|check|review|explain|find|search|summarize|list)\b/i;

// Lock #9: Enterprise UI/UX Mechanical Governance (policy, model routing, flagship-first, receipts)
const UI_POLICY_PATH = path.join(os.homedir(), '.config', 'ui-gate', 'policy.json');
const DEFAULT_UI_POLICY = {
  preferredUiProvider: 'claudeAgent_2',
  preferredUiModel: 'claude-opus-5-6',
  weakUiModels: [
    'flash', 'flash_lite', 'helium', 'haiku', 'mini', 'nano',
    'gemini-helium-low', 'gemini-helium-medium', 'gemini-helium-high',
    'gemini-carbon-low', 'gemini-carbon-medium', 'gemini-hydrogen-low',
  ],
  flagshipScreenLimit: 2,
  requireHighResUiRead: true,
};
const MAJOR_UI_MULTI_SCREEN_RE = /\b(full\s+(?:\d+[- ]section\s+)?(?:backoffice|admin|dashboard|storefront|ui|panel|console|frontend)|all\s+\d+\s+(?:views|pages|screens|sections)|multi[- ](?:page|section|screen|view)|rebuild\s+(?:the\s+)?(?:ui|frontend|backoffice|admin|storefront)|entire\s+(?:ui|frontend|backoffice|admin|storefront)|design\s+system\s+(?:rewrite|rebuild|overhaul))\b/i;
const UI_SCREEN_FILE_RE = /(?:^|\/)(?:components|views|pages|screens|areas)\/[^/]*(?:View|Page|Screen)\.(?:tsx|jsx|vue|svelte)$|(?:^|\/)(?:pages|app\/[^/]+)\/page\.(?:tsx|jsx)$/i;
const APP_UI_COMPONENT_RE = /(?:^|\/)(?:apps|frontend|web|admin|storefront|src\/(?:components|pages|views|screens|areas))\/.*\.(?:tsx|jsx|vue|svelte|css|scss)$/i;
const DESIGN_REF_PATH_RE = /(?:^|\/)(?:DESIGN_STANDARD\.md|PRODUCT\.md|DESIGN\.md|craft-floor\.md|operate\.md)$/i;

export function loadUiPolicy(policyPath = UI_POLICY_PATH) {
  try {
    if (policyPath && fs.existsSync(policyPath)) {
      const parsed = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
      return { ...DEFAULT_UI_POLICY, ...parsed };
    }
  } catch {
    // fall back to safe defaults
  }
  return { ...DEFAULT_UI_POLICY };
}

export function extractDelegationModel(toolName, dArgs) {
  const targetModel = String(dArgs?.target?.model || dArgs?.Model || dArgs?.model || '').trim();
  const targetProvider = String(dArgs?.target?.providerInstanceId || dArgs?.target?.driverKind || '').trim();
  const isNativeSubagent = /^invoke_subagent$/i.test(String(toolName || ''));
  return { targetModel, targetProvider, isNativeSubagent };
}

export function readVisualReceipt(receiptPath) {
  if (!receiptPath || !fs.existsSync(receiptPath)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
    if (!data || typeof data !== 'object' || data.version < 3) return null;
    if (typeof data.receiptHash !== 'string' || data.receiptHash.length !== 64) return null;
    return data;
  } catch {
    return null;
  }
}

export function estimateEditChars(args) {
  if (!args || typeof args !== 'object') return 0;
  const rawContent =
    typeof args.Content === 'string' ? args.Content :
    typeof args.content === 'string' ? args.content :
    typeof args.CodeContent === 'string' ? args.CodeContent :
    typeof args.contents === 'string' ? args.contents :
    null;
  if (rawContent !== null) return rawContent.length;
  let total = 0;
  if (Array.isArray(args.Edits)) {
    for (const e of args.Edits) {
      if (typeof e?.Replacement === 'string') total += e.Replacement.length;
    }
    return total;
  }
  if (typeof args.Replacement === 'string') return args.Replacement.length;
  if (Array.isArray(args.ReplacementChunks)) {
    for (const c of args.ReplacementChunks) {
      if (typeof c?.ReplacementContent === 'string') total += c.ReplacementContent.length;
    }
    return total;
  }
  if (typeof args.ReplacementContent === 'string') return args.ReplacementContent.length;
  if (Array.isArray(args.edits)) {
    for (const e of args.edits) {
      const s = e?.new_string ?? e?.newString;
      if (typeof s === 'string') total += s.length;
    }
    return total;
  }
  const newStr = args.new_string ?? args.newString;
  if (typeof newStr === 'string') return newStr.length;
  if (typeof args.patch === 'string') return args.patch.length;
  return 0;
}

export function unwrapDelegationArgs(toolName, args) {
  if (!args || typeof args !== 'object') return null;
  if (IS_DELEGATION_TOOL_RE.test(String(toolName || ''))) return args;
  if (/(?:^|[_-])tool_call$/i.test(String(toolName || '')) && /delegate_task$/i.test(String(args.name || ''))) {
    return args.arguments && typeof args.arguments === 'object' ? args.arguments : {};
  }
  return null;
}

export function classifyDelegation(toolName, args) {
  const dArgs = unwrapDelegationArgs(toolName, args);
  if (!dArgs) return null;

  const role = String(dArgs.role || dArgs.TypeName || dArgs.subagent_type || dArgs.agent_type || '').trim();
  if (role && NON_AUTHORING_ROLE_RE.test(role)) {
    return { decision: 'allow', kind: 'DELEGATE_NON_UI_ROLE' };
  }

  const text = [
    dArgs.title,
    dArgs.description,
    dArgs.Role,
    dArgs.task,
    dArgs.Prompt,
    dArgs.prompt,
    dArgs.message,
  ].filter(v => typeof v === 'string').join('\n');

  const scanText = text.replace(/[^\s"'`]*\.(?:test|spec)\.(?:tsx|jsx|ts|js)\b/gi, '');
  if (!DELEGATE_UI_FILE_RE.test(scanText) && !DELEGATE_UI_INTENT_RE.test(scanText)) {
    return { decision: 'allow', kind: 'DELEGATE_NON_UI' };
  }
  if (!DELEGATE_AUTHOR_VERB_RE.test(scanText) && DELEGATE_READONLY_VERB_RE.test(scanText)) {
    return { decision: 'allow', kind: 'DELEGATE_UI_READONLY' };
  }

  const hasAllCoreSkills =
    /product-design-ui-ux/i.test(text) &&
    /impeccable/i.test(text) &&
    /(DESIGN_STANDARD|PRODUCT\.md|taste-skill|design-taste-frontend)/i.test(text);

  if (!hasAllCoreSkills) {
    return {
      decision: 'deny',
      kind: 'UI_DELEGATE_MISSING_SKILLS',
      reason: '[PROD-GATE DENY:UI_DELEGATE_MISSING_SKILLS] UI/frontend delegation brief is missing mandatory UI/UX design skills. Child agents start fresh and do NOT inherit skills. Include mandatory reads of DESIGN_STANDARD.md (or PRODUCT.md), product-design-ui-ux, impeccable (including craft-floor.md and surface-mode reference), and visual-check.mjs v3 high-res verification in the brief before delegating.',
    };
  }

  // Lock #9B: Block silently downgrading UI builds/redesigns to weak/fast models or non-Opus multi-screen builds
  const policy = loadUiPolicy();
  const { targetModel, targetProvider, isNativeSubagent } = extractDelegationModel(toolName, dArgs);
  const modelLower = targetModel.toLowerCase();
  const isExplicitWeakModel = Boolean(modelLower) && (policy.weakUiModels || []).some(w => modelLower === w.toLowerCase() || modelLower.includes(w.toLowerCase()));
  const isMajorMultiScreen = MAJOR_UI_MULTI_SCREEN_RE.test(scanText);
  const isSeniorClaude = /opus|claude/i.test(targetModel) || /claude/i.test(targetProvider);

  if (isExplicitWeakModel || (isMajorMultiScreen && isNativeSubagent && !isSeniorClaude)) {
    return {
      decision: 'force_ask',
      kind: 'UI_DELEGATE_WEAK_MODEL',
      reason: `[PROD-GATE APPROVAL REQUIRED:UI_DELEGATE_WEAK_MODEL] UI authoring task is routed to "${targetModel || (isNativeSubagent ? 'native invoke_subagent' : 'unspecified')}" instead of senior UI model (${policy.preferredUiProvider} / ${policy.preferredUiModel}, effort: high). Route major UI builds/redesigns via delegate_task to ${policy.preferredUiProvider}, or explicitly approve this fallback model.`,
    };
  }

  const isMobileOnly =
    /(?:^|[\s"'`([\/])mobile\//i.test(scanText) &&
    !/(?:^|[\s"'`([\/])(?:frontend|admin|web|client)\//i.test(scanText) &&
    !/\.(?:html|htm|css|scss|vue|svelte|astro)\b/i.test(scanText);

  return {
    decision: 'allow',
    kind: 'DELEGATE_UI_OK',
    armsUiVisualLock: !isMobileOnly,
    uiLabel: String(dArgs.title || dArgs.Role || 'delegated UI task').slice(0, 60),
  };
}

const HARD_DENY_PATTERNS = [
  {
    id: 'CATASTROPHIC_RM',
    re: /\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\s+(['"]?(\/|\/\*|\/etc|\/var|\/var\/lib\/postgresql|\/var\/lib\/docker|\/opt|\/opt\/(app|ai-engine|infra|monitoring)|\/home|\/root|~|\$HOME)\/?['"]?)(\s|$|;|&)/,
    reason: 'Catastrophic recursive delete on root/system/prod-app/home directory is hard-blocked.',
  },
  {
    id: 'FORCE_PUSH_PROTECTED',
    re: /\bgit\b[^;\n]*\bpush\b[^;\n]*(\s--force(\s|$)|\s-f(\s|$))[^;\n]*\b(main|master|production|prod)\b|\bgit\b[^;\n]*\bpush\b[^;\n]*\b(main|master|production|prod)\b[^;\n]*(\s--force(\s|$)|\s-f(\s|$))|\bgit\b[^;\n]*\bpush\b[^;\n]*\s\+(main|master|production|prod)\b/,
    reason: 'Force-pushing to main/master/production is hard-blocked.',
  },
  {
    id: 'DOCKER_VOLUME_WIPE',
    re: /\bdocker\s+(system|volume)\s+prune\b[^;\n]*(--volumes|-a\b[^;\n]*--volumes)|\bdocker\s+volume\s+rm\b/,
    reason: 'Deleting Docker volumes is hard-blocked to prevent irreversible production data loss.',
  },
  {
    id: 'VRAM_STARVATION_PIN',
    re: /\bDIFFUSION(_STYLE)?_OFFLOAD\s*=\s*['"]?none['"]?/i,
    reason: 'Setting DIFFUSION_OFFLOAD' + '=none / DIFFUSION_STYLE_OFFLOAD' + '=none causes platform-wide CUDA OOM and is hard-blocked.',
  },
  {
    id: 'DB_WIPE_SQL',
    re: /\bDROP\s+(DATABASE|SCHEMA)\b/i,
    reason: 'DROP DATABASE / DROP SCHEMA is hard-blocked.',
  },
  {
    id: 'UNSAFE_MIGRATE_FRESH',
    re: /\b(php\s+artisan\s+(migrate:fresh|migrate:reset|db:wipe)|make\s+fresh)\b/i,
    test: (cmd) => {
      // Allow ONLY when explicitly forced to isolated SQLite
      const hasSqlite = /DB_CONNECTION=sqlite/i.test(cmd) && /DB_DATABASE=[^\s]*sqlite/i.test(cmd);
      return !hasSqlite;
    },
    reason: 'Running migrate:fresh / migrate:reset / db:wipe without explicit DB_CONNECTION=sqlite + DB_DATABASE=...sqlite override is hard-blocked (anti-data-loss rule).',
  },
  {
    id: 'UNSAFE_CONTAINER_PHPUNIT',
    re: /\bdocker\s+exec\b[^;\n]*\b(php\s+artisan\s+test|phpunit|pest)\b/i,
    test: (cmd) => {
      const hasSqlite = /DB_CONNECTION=sqlite/i.test(cmd) && /DB_DATABASE=[^\s]*sqlite/i.test(cmd);
      return !hasSqlite;
    },
    reason: 'Running php artisan test / phpunit inside a container without explicit -e DB_CONNECTION=sqlite -e DB_DATABASE=...sqlite can wipe Postgres and is hard-blocked.',
  },
  {
    id: 'PROD_PLACEHOLDER_ENV',
    re: /\b(ssh|scp)\b[\s\S]*\b(CHANGE_ME_[A-Z0-9_]+|REPLACE_ME_[A-Z0-9_]+)\b/,
    test: (cmd) => {
      // Only trigger when actually invoking ssh/scp/rsync/sftp at command position (not commit messages/grep)
      return hasRemoteInvocation(cmd) && !isStrictlyReadOnlySsh(cmd);
    },
    reason: 'Writing CHANGE_ME / REPLACE_ME placeholder secrets into a remote server is hard-blocked.',
  },
];

// ============================================================================
// QUOTE-AWARE POSIX/BASH SHELL PARSER & READ-ONLY REMOTE ANALYZER
// ============================================================================

const SHELL_TWO_CHAR_OPS = new Set([';;', ';&', '&&', '||', '|&']);
const SHELL_REDIR_OPS = ['<<-', '<<<', '&>>', '>>', '<<', '>|', '<&', '>&', '&>', '<>', '>', '<'];
const SHELL_KEYWORDS = new Set([
  'if', 'then', 'elif', 'else', 'fi', 'do', 'done', 'while', 'until',
  '!', '{', '}', 'coproc', 'function',
]);
const SHELL_BINS = new Set(['sh', 'bash', 'zsh', 'dash', 'ash', 'ksh']);
const SSH_OPTS_WITH_ARG = new Set('BbcDEeFIiJLlmOoPpQRSWw'.split(''));

function readBalancedSub(src, startIdx, openCh, closeCh) {
  let i = startIdx;
  let depth = 1;
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === "'") {
      i++;
      while (i < src.length && src[i] !== "'") i++;
      if (i < src.length) i++;
      continue;
    }
    if (ch === '"') {
      i++;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src[i] === '$' && src[i + 1] === '(') {
          if (src[i + 2] === '(') {
            const end = readBalancedSub(src, i + 3, '(', ')');
            i = end.nextIdx;
            continue;
          }
          const end = readBalancedSub(src, i + 2, '(', ')');
          i = end.nextIdx;
          continue;
        }
        if (src[i] === '`') {
          const end = readBacktickSub(src, i + 1);
          i = end.nextIdx;
          continue;
        }
        i++;
      }
      if (i < src.length) i++;
      continue;
    }
    if (ch === '#' && (i === startIdx || /[\s;&|()]/.test(src[i - 1]))) {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (ch === '$' && src[i + 1] === "'") {
      i += 2;
      while (i < src.length && src[i] !== "'") {
        if (src[i] === '\\') i += 2;
        else i++;
      }
      if (i < src.length) i++;
      continue;
    }
    if (ch === '$' && src[i + 1] === '(') {
      i += 2;
      depth++;
      continue;
    }
    if (ch === '`') {
      const end = readBacktickSub(src, i + 1);
      i = end.nextIdx;
      continue;
    }
    if (ch === openCh) depth++;
    else if (ch === closeCh) depth--;
    i++;
  }
  return {
    content: src.slice(startIdx, depth === 0 ? i - 1 : i),
    nextIdx: i,
    closed: depth === 0,
  };
}

function readBacktickSub(src, startIdx, insideDoubleQuotes = false) {
  let i = startIdx;
  let content = '';
  while (i < src.length && src[i] !== '`') {
    if (src[i] === '\\' && i + 1 < src.length) {
      const nxt = src[i + 1];
      if (nxt === '$' || nxt === '`' || nxt === '\\' || (insideDoubleQuotes && nxt === '"')) {
        content += nxt;
        i += 2;
        continue;
      }
      if (nxt === '\n') {
        i += 2;
        continue;
      }
    }
    content += src[i];
    i++;
  }
  return {
    content,
    nextIdx: i < src.length ? i + 1 : i,
    closed: i < src.length,
  };
}

function extractSubstitutionsFromText(text) {
  const subs = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '$' && text[i + 1] === '(') {
      if (text[i + 2] === '(') {
        const inner = readBalancedSub(text, i + 3, '(', ')');
        if (inner.content.includes('$(') || inner.content.includes('`')) {
          subs.push(...extractSubstitutionsFromText(inner.content));
        }
        i = inner.nextIdx;
        if (text[i] === ')') i++;
        continue;
      }
      const sub = readBalancedSub(text, i + 2, '(', ')');
      subs.push(sub.content);
      i = sub.nextIdx;
      continue;
    }
    if (ch === '`') {
      const sub = readBacktickSub(text, i + 1, false);
      subs.push(sub.content);
      i = sub.nextIdx;
      continue;
    }
    i++;
  }
  return subs;
}

function tokenizeShell(input) {
  const src = String(input || '');
  const tokens = [];
  const pendingHeredocs = [];
  let i = 0;
  let unclosedQuote = false;
  let unclosedHeredoc = false;
  let expectingHeredocDelim = false;
  let atCmdStart = true;

  function consumePendingHeredocs() {
    while (pendingHeredocs.length > 0) {
      const hd = pendingHeredocs.shift();
      if (hd.delim === null) {
        unclosedHeredoc = true;
        continue;
      }
      const lines = [];
      let found = false;
      while (i < src.length) {
        let nl = src.indexOf('\n', i);
        const line = nl === -1 ? src.slice(i) : src.slice(i, nl);
        i = nl === -1 ? src.length : nl + 1;
        const candidate = hd.stripTabs ? line.replace(/^\t+/, '') : line;
        if (candidate === hd.delim) {
          found = true;
          break;
        }
        lines.push(line);
      }
      if (!found) unclosedHeredoc = true;
      hd.redirTok.heredoc = {
        delim: hd.delim,
        quoted: hd.quoted,
        body: lines.join('\n'),
      };
    }
  }

  function pushRedir(op, fd) {
    const redirTok = { type: 'REDIR', op, fd, heredoc: null };
    tokens.push(redirTok);
    if (op === '<<' || op === '<<-') {
      pendingHeredocs.push({
        redirTok,
        delim: null,
        quoted: false,
        stripTabs: op === '<<-',
      });
      expectingHeredocDelim = true;
    }
  }

  function matchRedirOp(pos) {
    for (const op of SHELL_REDIR_OPS) {
      if (src.startsWith(op, pos)) return op;
    }
    return null;
  }

  while (i < src.length) {
    const ch = src[i];

    // Whitespace (except newline)
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }

    // Newline
    if (ch === '\n') {
      i++;
      tokens.push({ type: 'OP', value: '\n' });
      atCmdStart = true;
      if (pendingHeredocs.length > 0) consumePendingHeredocs();
      continue;
    }

    // Comment at word start
    if (ch === '#') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }

    // Bash [[ ... ]] test compound at command start (treat < and > inside as literal comparisons)
    if (atCmdStart && src.startsWith('[[', i) && (i + 2 >= src.length || /[\s;&|()]/.test(src[i + 2]))) {
      const start = i;
      i += 2;
      const subs = [];
      let closed = false;
      while (i < src.length) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src[i] === "'") {
          i++;
          while (i < src.length && src[i] !== "'") i++;
          if (i < src.length) i++;
          continue;
        }
        if (src[i] === '"') {
          i++;
          while (i < src.length && src[i] !== '"') {
            if (src[i] === '\\') { i += 2; continue; }
            if (src[i] === '$' && src[i + 1] === '(') {
              if (src[i + 2] === '(') {
                const ar = readBalancedSub(src, i + 3, '(', ')');
                subs.push(...extractSubstitutionsFromText(ar.content));
                i = ar.nextIdx;
                if (src[i] === ')') i++;
                continue;
              }
              const sub = readBalancedSub(src, i + 2, '(', ')');
              subs.push(sub.content);
              i = sub.nextIdx;
              continue;
            }
            if (src[i] === '`') {
              const sub = readBacktickSub(src, i + 1, true);
              subs.push(sub.content);
              i = sub.nextIdx;
              continue;
            }
            i++;
          }
          if (i < src.length) i++;
          continue;
        }
        if (src[i] === '$' && src[i + 1] === '(') {
          if (src[i + 2] === '(') {
            const ar = readBalancedSub(src, i + 3, '(', ')');
            subs.push(...extractSubstitutionsFromText(ar.content));
            i = ar.nextIdx;
            if (src[i] === ')') i++;
            continue;
          }
          const sub = readBalancedSub(src, i + 2, '(', ')');
          subs.push(sub.content);
          i = sub.nextIdx;
          continue;
        }
        if (src[i] === '`') {
          const sub = readBacktickSub(src, i + 1, false);
          subs.push(sub.content);
          i = sub.nextIdx;
          continue;
        }
        if (src.startsWith(']]', i) && /[\s]/.test(src[i - 1]) && (i + 2 >= src.length || /[\s;&|()\n]/.test(src[i + 2]))) {
          i += 2;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) unclosedQuote = true;
      tokens.push({
        type: 'WORD',
        raw: src.slice(start, i),
        value: '[[',
        wasQuoted: false,
        hasDynamicExpansion: false,
        substitutions: subs,
        isTestExpr: true,
      });
      atCmdStart = false;
      continue;
    }

    // Bash (( ... )) arithmetic compound at command start (treat < and > as comparisons)
    if (atCmdStart && src.startsWith('((', i)) {
      const start = i;
      const inner = readBalancedSub(src, i + 2, '(', ')');
      // Consume outer closing ')' if present
      let endIdx = inner.nextIdx;
      if (src[endIdx] === ')') endIdx++;
      else if (!inner.closed) unclosedQuote = true;
      const subs = extractSubstitutionsFromText(inner.content);
      i = endIdx;
      tokens.push({
        type: 'WORD',
        raw: src.slice(start, i),
        value: '((',
        wasQuoted: false,
        hasDynamicExpansion: false,
        substitutions: subs,
        isArithExpr: true,
      });
      atCmdStart = false;
      continue;
    }

    // Operators
    if (src.startsWith(';;&', i)) {
      tokens.push({ type: 'OP', value: ';;&' });
      i += 3;
      atCmdStart = true;
      continue;
    }
    const twoOp = src.slice(i, i + 2);
    if (SHELL_TWO_CHAR_OPS.has(twoOp)) {
      tokens.push({ type: 'OP', value: twoOp });
      i += 2;
      atCmdStart = true;
      continue;
    }
    if (ch === '|' || ch === '&' || ch === ';' || ch === '(' || ch === ')') {
      tokens.push({ type: 'OP', value: ch });
      i++;
      atCmdStart = true;
      continue;
    }

    // Process substitution <( ... ) / >( ... ) at word start
    if ((ch === '<' || ch === '>') && src[i + 1] === '(') {
      const start = i;
      const sub = readBalancedSub(src, i + 2, '(', ')');
      if (!sub.closed) unclosedQuote = true;
      i = sub.nextIdx;
      tokens.push({
        type: 'WORD',
        raw: src.slice(start, i),
        value: src.slice(start, i),
        wasQuoted: false,
        hasDynamicExpansion: false,
        substitutions: [sub.content],
      });
      atCmdStart = false;
      continue;
    }

    // Standalone redirection operator
    const directRedir = matchRedirOp(i);
    if (directRedir) {
      pushRedir(directRedir, null);
      i += directRedir.length;
      continue;
    }

    // WORD token (may end right before an attached redirection if pure unquoted digits)
    const start = i;
    let value = '';
    let wasQuoted = false;
    let hasDynamicExpansion = false;
    let anyUnquoted = false;
    const substitutions = [];

    while (i < src.length) {
      const c = src[i];
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '|' || c === '&' || c === ';' || c === '(' || c === ')') {
        break;
      }
      if (c === '<' || c === '>') {
        // Unquoted fd-prefixed redirection (e.g. 2>&1, 2>/dev/null, 3<file)
        if (!wasQuoted && anyUnquoted && /^\d+$/.test(value)) {
          const rop = matchRedirOp(i);
          if (rop) {
            pushRedir(rop, value);
            i += rop.length;
            value = '';
            break;
          }
        }
        break;
      }
      if (c === '\\') {
        anyUnquoted = true;
        if (src[i + 1] === '\n') {
          i += 2;
          continue;
        }
        if (i + 1 < src.length) {
          value += src[i + 1];
          i += 2;
          continue;
        }
        value += '\\';
        i++;
        continue;
      }
      if (c === "'") {
        wasQuoted = true;
        i++;
        const close = src.indexOf("'", i);
        if (close === -1) {
          unclosedQuote = true;
          value += src.slice(i);
          i = src.length;
        } else {
          value += src.slice(i, close);
          i = close + 1;
        }
        continue;
      }
      if (c === '$' && src[i + 1] === "'") {
        wasQuoted = true;
        i += 2;
        while (i < src.length && src[i] !== "'") {
          if (src[i] === '\\' && i + 1 < src.length) {
            value += src[i] + src[i + 1];
            i += 2;
          } else {
            value += src[i];
            i++;
          }
        }
        if (i < src.length) i++;
        else unclosedQuote = true;
        continue;
      }
      if (c === '"') {
        wasQuoted = true;
        i++;
        while (i < src.length && src[i] !== '"') {
          const dc = src[i];
          if (dc === '\\' && i + 1 < src.length) {
            const nxt = src[i + 1];
            if (nxt === '\n') {
              i += 2;
              continue;
            }
            if (nxt === '"' || nxt === '\\' || nxt === '$' || nxt === '`') {
              value += nxt;
              i += 2;
              continue;
            }
            // POSIX double-quote rule: keep both \ and x for other chars (e.g. \1<REDACTED>)
            value += '\\' + nxt;
            i += 2;
            continue;
          }
          if (dc === '$' && src[i + 1] === '(') {
            hasDynamicExpansion = true;
            if (src[i + 2] === '(') {
              const ar = readBalancedSub(src, i + 3, '(', ')');
              if (!ar.closed) unclosedQuote = true;
              substitutions.push(...extractSubstitutionsFromText(ar.content));
              const endIdx = src[ar.nextIdx] === ')' ? ar.nextIdx + 1 : ar.nextIdx;
              value += src.slice(i, endIdx);
              i = endIdx;
              continue;
            }
            const sub = readBalancedSub(src, i + 2, '(', ')');
            if (!sub.closed) unclosedQuote = true;
            substitutions.push(sub.content);
            value += src.slice(i, sub.nextIdx);
            i = sub.nextIdx;
            continue;
          }
          if (dc === '`') {
            hasDynamicExpansion = true;
            const sub = readBacktickSub(src, i + 1, true);
            if (!sub.closed) unclosedQuote = true;
            substitutions.push(sub.content);
            value += src.slice(i, sub.nextIdx);
            i = sub.nextIdx;
            continue;
          }
          if (dc === '$' && value.length === 0) {
            hasDynamicExpansion = true;
          }
          value += dc;
          i++;
        }
        if (i < src.length) i++;
        else unclosedQuote = true;
        continue;
      }
      if (c === '$' && src[i + 1] === '(') {
        anyUnquoted = true;
        hasDynamicExpansion = true;
        if (src[i + 2] === '(') {
          const ar = readBalancedSub(src, i + 3, '(', ')');
          if (!ar.closed) unclosedQuote = true;
          substitutions.push(...extractSubstitutionsFromText(ar.content));
          const endIdx = src[ar.nextIdx] === ')' ? ar.nextIdx + 1 : ar.nextIdx;
          value += src.slice(i, endIdx);
          i = endIdx;
          continue;
        }
        const sub = readBalancedSub(src, i + 2, '(', ')');
        if (!sub.closed) unclosedQuote = true;
        substitutions.push(sub.content);
        value += src.slice(i, sub.nextIdx);
        i = sub.nextIdx;
        continue;
      }
      if (c === '`') {
        anyUnquoted = true;
        hasDynamicExpansion = true;
        const sub = readBacktickSub(src, i + 1, false);
        if (!sub.closed) unclosedQuote = true;
        substitutions.push(sub.content);
        value += src.slice(i, sub.nextIdx);
        i = sub.nextIdx;
        continue;
      }
      anyUnquoted = true;
      if (c === '$' && value.length === 0) {
        hasDynamicExpansion = true;
      }
      value += c;
      i++;
    }

    // If word was purely consumed into an fd-prefixed REDIR, continue
    const lastTok = tokens[tokens.length - 1];
    if (lastTok && lastTok.type === 'REDIR' && lastTok.fd !== null && value === '' && i > start && /^\d+(?:<<-|<<<|&>>|>>|<<|>\||<&|>&|&>|<>|>|<)$/.test(src.slice(start, i))) {
      continue;
    }

    if (i > start) {
      const wordTok = {
        type: 'WORD',
        raw: src.slice(start, i),
        value,
        wasQuoted,
        hasDynamicExpansion,
        substitutions,
        isHeredocDelim: false,
      };
      if (expectingHeredocDelim) {
        const hd = pendingHeredocs[pendingHeredocs.length - 1];
        if (hd && hd.delim === null) {
          hd.delim = value;
          hd.quoted = wasQuoted;
          wordTok.isHeredocDelim = true;
        }
        expectingHeredocDelim = false;
      }
      tokens.push(wordTok);
      if (atCmdStart && !wasQuoted && SHELL_KEYWORDS.has(value)) {
        atCmdStart = true;
      } else if (!wordTok.isHeredocDelim) {
        atCmdStart = false;
      }
    }
  }

  if (pendingHeredocs.length > 0) consumePendingHeredocs();
  return { tokens, unclosedQuote, unclosedHeredoc };
}

function parseShellCommands(input) {
  const { tokens, unclosedQuote, unclosedHeredoc } = tokenizeShell(input);
  const commands = [];
  let prevOp = null;
  let caseDepth = 0;
  let inCaseHeader = false;
  let inCasePattern = false;
  let i = 0;

  while (i < tokens.length) {
    const seg = [];
    while (i < tokens.length && tokens[i].type !== 'OP') {
      seg.push(tokens[i]);
      i++;
    }
    const nextOp = i < tokens.length ? tokens[i].value : null;
    if (i < tokens.length) i++;

    const segSubs = [];
    const redirects = [];
    const heredocs = [];
    const rawWords = [];

    for (let j = 0; j < seg.length; j++) {
      const tok = seg[j];
      if (tok.type === 'REDIR') {
        const targetTok = seg[j + 1] && seg[j + 1].type === 'WORD' ? seg[j + 1] : null;
        if (targetTok) {
          if (targetTok.substitutions && targetTok.substitutions.length > 0) {
            segSubs.push(...targetTok.substitutions);
          }
          j++;
        }
        if (tok.heredoc) {
          heredocs.push(tok.heredoc);
          if (!tok.heredoc.quoted && tok.heredoc.body) {
            segSubs.push(...extractSubstitutionsFromText(tok.heredoc.body));
          }
        } else {
          redirects.push({
            op: tok.op,
            fd: tok.fd,
            target: targetTok ? targetTok.value : '',
          });
        }
      } else if (tok.type === 'WORD') {
        if (tok.substitutions && tok.substitutions.length > 0) {
          segSubs.push(...tok.substitutions);
        }
        if (!tok.isHeredocDelim && !tok.isTestExpr && !tok.isArithExpr) {
          rawWords.push(tok);
        }
      }
    }

    // Track case/esac blocks: skip `case WORD in` header and `pattern)` headers while keeping substitutions
    if (inCaseHeader) {
      const inIdx = rawWords.findIndex(w => !w.wasQuoted && w.value === 'in');
      if (inIdx !== -1) {
        inCaseHeader = false;
        inCasePattern = true;
      }
      if (segSubs.length > 0 || redirects.length > 0) {
        commands.push({ words: [], envAssignments: [], redirects, heredocs, substitutions: segSubs, hasPipedStdin: false, hasFileStdin: false });
      }
      prevOp = nextOp;
      continue;
    }

    if (inCasePattern) {
      if (rawWords.length > 0 && !rawWords[0].wasQuoted && rawWords[0].value === 'esac') {
        caseDepth = Math.max(0, caseDepth - 1);
        inCasePattern = false;
        rawWords.shift();
      } else if (nextOp === ')') {
        inCasePattern = false;
        if (segSubs.length > 0 || redirects.length > 0) {
          commands.push({ words: [], envAssignments: [], redirects, heredocs, substitutions: segSubs, hasPipedStdin: false, hasFileStdin: false });
        }
        prevOp = nextOp;
        continue;
      }
    }

    if (nextOp === ';;' || nextOp === ';&' || nextOp === ';;&') {
      if (caseDepth > 0) inCasePattern = true;
    }

    // Strip leading control-flow keywords
    let wIdx = 0;
    while (wIdx < rawWords.length && !rawWords[wIdx].wasQuoted && SHELL_KEYWORDS.has(rawWords[wIdx].value)) {
      wIdx++;
    }
    const afterKw = rawWords.slice(wIdx);

    // Handle `esac`
    if (afterKw.length > 0 && !afterKw[0].wasQuoted && afterKw[0].value === 'esac') {
      caseDepth = Math.max(0, caseDepth - 1);
      afterKw.shift();
    }

    // Handle `case WORD in`
    if (afterKw.length > 0 && !afterKw[0].wasQuoted && afterKw[0].value === 'case') {
      caseDepth++;
      const inIdx = afterKw.findIndex(w => !w.wasQuoted && w.value === 'in');
      if (inIdx === -1) inCaseHeader = true;
      else inCasePattern = true;
      if (segSubs.length > 0 || redirects.length > 0) {
        commands.push({ words: [], envAssignments: [], redirects, heredocs, substitutions: segSubs, hasPipedStdin: false, hasFileStdin: false });
      }
      prevOp = nextOp;
      continue;
    }

    // Skip `for VAR [in ...]` / `select VAR [in ...]` headers
    if (afterKw.length > 0 && !afterKw[0].wasQuoted && (afterKw[0].value === 'for' || afterKw[0].value === 'select')) {
      if (segSubs.length > 0 || redirects.length > 0) {
        commands.push({ words: [], envAssignments: [], redirects, heredocs, substitutions: segSubs, hasPipedStdin: false, hasFileStdin: false });
      }
      prevOp = nextOp;
      continue;
    }

    // Skip function definition prefix `name ()`
    if (afterKw.length === 1 && nextOp === '(' && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(afterKw[0].value)) {
      prevOp = nextOp;
      continue;
    }

    // Separate leading env assignments (variable name and '=' must be unquoted; value may be quoted)
    const envAssignments = [];
    let cIdx = 0;
    while (cIdx < afterKw.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(afterKw[cIdx].raw)) {
      envAssignments.push(afterKw[cIdx].value);
      cIdx++;
    }
    const words = afterKw.slice(cIdx);
    const hasPipedStdin = prevOp === '|' || prevOp === '|&';
    const hasFileStdin = redirects.some(r => r.op === '<' && r.target !== '/dev/null');

    if (words.length > 0 || redirects.length > 0 || heredocs.length > 0 || segSubs.length > 0) {
      commands.push({
        words,
        envAssignments,
        redirects,
        heredocs,
        substitutions: segSubs,
        hasPipedStdin,
        hasFileStdin,
      });
    }

    prevOp = nextOp;
  }

  return { commands, unclosedQuote, unclosedHeredoc };
}

function unwrapCommandWords(inputWords) {
  let words = [...inputWords];
  while (words.length > 0) {
    if (words[0].hasDynamicExpansion) return { words, isNoOpCheck: false };
    const bin = path.basename(words[0].value);
    if (bin === 'sudo') {
      let i = 1;
      let isEdit = false;
      let isCheckOnly = false;
      while (i < words.length) {
        const w = words[i].value;
        if (w === '--') { i++; break; }
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) { i++; continue; }
        if (!w.startsWith('-') || w === '-') break;
        if (w === '--edit') { isEdit = true; i++; continue; }
        if (w === '--list' || w === '--version') { isCheckOnly = true; i++; continue; }
        if (/^--(user|group|close-from|chdir|host|prompt|role|type|command-timeout|other-user)$/.test(w)) { i += 2; continue; }
        if (/^--(user|group|close-from|chdir|host|prompt|role|type|command-timeout|other-user)=/.test(w)) { i++; continue; }
        if (w.startsWith('--')) { i++; continue; }
        let takesArg = false;
        for (let k = 1; k < w.length; k++) {
          const fc = w[k];
          if (fc === 'e') isEdit = true;
          if (fc === 'l' || fc === 'v' || fc === 'V') isCheckOnly = true;
          if ('ugCDhprtTU'.includes(fc)) {
            if (k === w.length - 1) takesArg = true;
            break;
          }
        }
        i += takesArg ? 2 : 1;
      }
      if (isEdit) return { words: [{ value: 'sudoedit', wasQuoted: false, hasDynamicExpansion: false }], isNoOpCheck: false };
      if (isCheckOnly && i >= words.length) return { words: [], isNoOpCheck: true };
      words = words.slice(i);
      continue;
    }
    if (bin === 'env') {
      let i = 1;
      while (i < words.length) {
        const w = words[i].value;
        if (w === '--') { i++; break; }
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) { i++; continue; }
        if (w === '-u' || w === '--unset' || w === '-C' || w === '--chdir' || w === '-S' || w === '--split-string' || w === '-P') { i += 2; continue; }
        if (w.startsWith('-')) { i++; continue; }
        break;
      }
      words = words.slice(i);
      continue;
    }
    if (bin === 'timeout') {
      let i = 1;
      while (i < words.length) {
        const w = words[i].value;
        if (w === '--') { i++; break; }
        if (w === '-k' || w === '--kill-after' || w === '-s' || w === '--signal') { i += 2; continue; }
        if (w.startsWith('--kill-after=') || w.startsWith('--signal=')) { i++; continue; }
        if (w === '--foreground' || w === '--preserve-status' || w === '-v' || w === '--verbose') { i++; continue; }
        if (w.startsWith('-')) { i++; continue; }
        break;
      }
      if (i < words.length) i++; // skip <duration>
      words = words.slice(i);
      continue;
    }
    if (bin === 'nice') {
      let i = 1;
      while (i < words.length) {
        const w = words[i].value;
        if (w === '--') { i++; break; }
        if (w === '-n' || w === '--adjustment') { i += 2; continue; }
        if (w.startsWith('--adjustment=') || /^-\d+$/.test(w)) { i++; continue; }
        if (w.startsWith('-')) { i++; continue; }
        break;
      }
      words = words.slice(i);
      continue;
    }
    if (bin === 'ionice') {
      let i = 1;
      while (i < words.length) {
        const w = words[i].value;
        if (w === '--') { i++; break; }
        if (w === '-c' || w === '-n' || w === '-p' || w === '--class' || w === '--classdata' || w === '--pid') { i += 2; continue; }
        if (w.startsWith('-')) { i++; continue; }
        break;
      }
      words = words.slice(i);
      continue;
    }
    if (bin === 'stdbuf') {
      let i = 1;
      while (i < words.length) {
        const w = words[i].value;
        if (w === '--') { i++; break; }
        if (w === '-i' || w === '-o' || w === '-e' || w === '--input' || w === '--output' || w === '--error') { i += 2; continue; }
        if (w.startsWith('-')) { i++; continue; }
        break;
      }
      words = words.slice(i);
      continue;
    }
    if (bin === 'nohup' || bin === 'setsid' || bin === 'unbuffer' || bin === 'exec' || bin === 'builtin') {
      let i = 1;
      if (words[i] && words[i].value === '--') i++;
      words = words.slice(i);
      continue;
    }
    if (bin === 'time') {
      let i = 1;
      while (i < words.length && (words[i].value === '-p' || words[i].value === '--')) {
        const isEnd = words[i].value === '--';
        i++;
        if (isEnd) break;
      }
      words = words.slice(i);
      continue;
    }
    if (bin === 'command') {
      let i = 1;
      let isCheck = false;
      while (i < words.length && words[i].value.startsWith('-') && words[i].value !== '-') {
        const w = words[i].value;
        if (w === '--') { i++; break; }
        if (w.includes('v') || w.includes('V')) isCheck = true;
        i++;
      }
      if (isCheck) return { words: [], isNoOpCheck: true };
      words = words.slice(i);
      continue;
    }
    break;
  }
  return { words, isNoOpCheck: false };
}

function getShellDashCScript(words) {
  let i = 1;
  let foundC = false;
  while (i < words.length) {
    const w = words[i].value;
    if (w === '--') { i++; break; }
    if (w === '-o' || w === '+o') { i += 2; continue; }
    if (w.startsWith('--')) {
      if (w === '--version' || w === '--help') return { mode: 'info' };
      i++;
      continue;
    }
    if (w.startsWith('-') && w.length > 1) {
      if (w.includes('n') && !w.includes('c')) return { mode: 'info' };
      if (w.includes('c')) {
        foundC = true;
        i++;
        break;
      }
      i++;
      continue;
    }
    break;
  }
  if (foundC) {
    return i < words.length ? { mode: 'c', script: words[i].value } : { mode: 'c', script: null };
  }
  const rest = words.slice(i).map(w => w.value);
  if (rest.length === 0 || rest[0] === '-' || rest[0] === '-s') return { mode: 'stdin' };
  // Check if -s was passed anywhere before '--'
  if (words.slice(1, i).some(w => /^-[a-zA-Z]*s/.test(w.value))) return { mode: 'stdin' };
  return { mode: 'file', file: rest[0] };
}

function skipXargsFlags(words, startIdx = 1) {
  let i = startIdx;
  while (i < words.length) {
    const w = words[i].value;
    if (w === '--') { i++; break; }
    if (!w.startsWith('-') || w === '-') break;
    if (/^--(arg-file|delimiter|eof|replace|max-lines|max-args|max-procs|max-chars|process-slot-var)=/.test(w)) { i++; continue; }
    if (/^--(arg-file|delimiter|eof|replace|max-lines|max-args|max-procs|max-chars|process-slot-var)$/.test(w)) { i += 2; continue; }
    if (w.startsWith('--')) { i++; continue; }
    let takesArg = false;
    for (let k = 1; k < w.length; k++) {
      const fc = w[k];
      if ('ILlnPsdEa'.includes(fc)) {
        if (k === w.length - 1) takesArg = true;
        break;
      }
      if (fc === 'i' || fc === 'e') {
        break; // optional attached arg in GNU xargs
      }
    }
    i += takesArg ? 2 : 1;
  }
  return i;
}

function extractRemoteInvocations(localCmd, depth = 0) {
  if (depth > 6) return { invocations: [], parseFailed: true };
  const parsed = parseShellCommands(localCmd);
  const invocations = [];
  let parseFailed = parsed.unclosedQuote || parsed.unclosedHeredoc;

  for (const cmd of parsed.commands) {
    for (const sub of cmd.substitutions) {
      const nested = extractRemoteInvocations(sub, depth + 1);
      invocations.push(...nested.invocations);
      if (nested.parseFailed) parseFailed = true;
    }
    if (cmd.words.length === 0) continue;
    const unwrapped = unwrapCommandWords(cmd.words);
    if (unwrapped.isNoOpCheck || unwrapped.words.length === 0) continue;
    const words = unwrapped.words;
    const bin = path.basename(words[0].value);

    // Local shell -c / eval / xargs recursion
    if (SHELL_BINS.has(bin)) {
      const info = getShellDashCScript(words);
      if (info.mode === 'c' && info.script) {
        const nested = extractRemoteInvocations(info.script, depth + 1);
        invocations.push(...nested.invocations);
        if (nested.parseFailed) parseFailed = true;
      }
      continue;
    }
    if (bin === 'eval' && words.length > 1) {
      const evalScript = words.slice(1).map(w => w.value).join(' ');
      const nested = extractRemoteInvocations(evalScript, depth + 1);
      invocations.push(...nested.invocations);
      if (nested.parseFailed) parseFailed = true;
      continue;
    }
    if (bin === 'xargs') {
      const idx = skipXargsFlags(words, 1);
      if (idx < words.length) {
        const subWords = words.slice(idx);
        const subUnwrapped = unwrapCommandWords(subWords);
        if (!subUnwrapped.isNoOpCheck && subUnwrapped.words.length > 0) {
          const sbin = path.basename(subUnwrapped.words[0].value);
          if (sbin === 'ssh' || sbin === 'scp' || sbin === 'rsync' || sbin === 'sftp') {
            const subCmd = subUnwrapped.words.map(w => w.raw || w.value).join(' ');
            const nested = extractRemoteInvocations(subCmd, depth + 1);
            invocations.push(...nested.invocations);
            if (nested.parseFailed) parseFailed = true;
          }
        }
      }
      continue;
    }

    if (bin === 'scp' || bin === 'rsync' || bin === 'sftp') {
      invocations.push({ kind: 'file_transfer', bin });
      continue;
    }

    if (bin === 'ssh') {
      let i = 1;
      let isLocalConfigDump = false;
      const extraRemoteCmds = [];
      let destSeen = false;
      const remoteArgs = [];

      while (i < words.length) {
        const w = words[i].value;
        if (!destSeen) {
          if (w === '--') {
            i++;
            if (i < words.length) { destSeen = true; i++; }
            continue;
          }
          if (w.startsWith('-') && w.length > 1) {
            let k = 1;
            let optNeedsNext = false;
            let optName = '';
            let optVal = '';
            while (k < w.length) {
              const fc = w[k];
              if (fc === 'G' || fc === 'V') isLocalConfigDump = true;
              if (SSH_OPTS_WITH_ARG.has(fc)) {
                optName = fc;
                if (k < w.length - 1) {
                  optVal = w.slice(k + 1);
                } else {
                  optNeedsNext = true;
                }
                break;
              }
              k++;
            }
            if (optNeedsNext && i + 1 < words.length) {
              optVal = words[i + 1].value;
              i += 2;
            } else {
              i++;
            }
            if (optName === 'o' && optVal) {
              const m = /^(RemoteCommand|LocalCommand)\s*=\s*(.+)$/i.exec(optVal.trim());
              if (m && m[2].trim().toLowerCase() !== 'none') {
                extraRemoteCmds.push(m[2].trim());
              }
            }
            continue;
          }
          destSeen = true;
          i++;
          continue;
        }
        remoteArgs.push(w);
        i++;
      }

      invocations.push({
        kind: 'ssh',
        isLocalConfigDump,
        hasRemoteCmd: remoteArgs.length > 0,
        remoteCmd: remoteArgs.join(' '),
        extraRemoteCmds,
        heredocs: cmd.heredocs,
        hasPipedStdin: cmd.hasPipedStdin,
        hasFileStdin: cmd.hasFileStdin,
      });
    }
  }

  return { invocations, parseFailed };
}

function hasRemoteInvocation(cmd) {
  const { invocations } = extractRemoteInvocations(cmd);
  return invocations.length > 0;
}

const ALWAYS_MUTATING_REMOTE_BINS = new Set([
  'rm', 'rmdir', 'mv', 'cp', 'chmod', 'chown', 'chgrp', 'mkdir', 'touch', 'ln',
  'truncate', 'shred', 'dd', 'install', 'tee', 'pkill', 'killall',
  'reboot', 'shutdown', 'poweroff', 'halt', 'scp', 'rsync', 'sftp',
  'mongorestore', 'pg_restore', 'useradd', 'userdel', 'usermod', 'groupadd',
  'groupdel', 'chpasswd', 'sudoedit', 'umount',
  'mkfs', 'lvextend', 'lvresize', 'resize2fs', 'xfs_growfs',
]);

const DOCKER_MUTATING_SUBCMDS = new Set([
  'restart', 'stop', 'start', 'rm', 'rmi', 'kill', 'run', 'create', 'build',
  'buildx', 'tag', 'push', 'pull', 'pause', 'unpause', 'rename', 'update',
  'commit', 'cp', 'load', 'import', 'deploy', 'prune',
]);
const DOCKER_COMPOSE_MUTATING_SUBCMDS = new Set([
  'up', 'down', 'restart', 'stop', 'start', 'rm', 'build', 'pull', 'push',
  'kill', 'pause', 'unpause', 'create', 'run', 'scale', 'cp', 'watch', 'commit',
]);
const DOCKER_GROUP_CMDS = new Set([
  'network', 'volume', 'system', 'image', 'container', 'builder', 'service',
  'stack', 'swarm', 'secret', 'config',
]);
const DOCKER_GROUP_MUTATING_ACTIONS = new Set([
  'connect', 'disconnect', 'create', 'rm', 'remove', 'prune', 'build', 'pull',
  'push', 'tag', 'load', 'import', 'restart', 'stop', 'start', 'kill', 'run',
  'pause', 'unpause', 'rename', 'update', 'commit', 'cp', 'deploy', 'scale',
  'rollback', 'init', 'join', 'leave', 'unlock', 'use',
]);
const SYSTEMCTL_MUTATING = new Set([
  'restart', 'reload', 'stop', 'start', 'enable', 'disable', 'mask', 'unmask',
  'daemon-reload', 'daemon-reexec', 'reload-or-restart', 'try-restart',
  'try-reload-or-restart', 'edit', 'set-property', 'reset-failed', 'revert',
  'isolate', 'reboot', 'poweroff', 'halt', 'kill', 'clean', 'preset', 'reenable',
]);
const SERVICE_MUTATING = new Set([
  'restart', 'reload', 'stop', 'start', 'force-reload', 'condrestart', 'try-restart',
]);
const UFW_MUTATING = new Set([
  'allow', 'deny', 'reject', 'limit', 'delete', 'insert', 'prepend',
  'enable', 'disable', 'reset', 'reload', 'default', 'logging', 'route',
]);
const CERTBOT_MUTATING = new Set([
  'certonly', 'renew', 'delete', 'revoke', 'run', 'install', 'register',
  'unregister', 'update_account', 'enhance', 'rollback', 'reconfigure',
]);
const PKG_MGR_BINS = new Set([
  'apt', 'apt-get', 'pip', 'pip3', 'npm', 'pnpm', 'yarn', 'composer',
  'apk', 'yum', 'dnf', 'snap',
]);
const PKG_MGR_MUTATING = new Set([
  'install', 'remove', 'purge', 'upgrade', 'dist-upgrade', 'full-upgrade',
  'autoremove', 'update', 'uninstall', 'add', 'reinstall', 'delete', 'erase',
  'downgrade', 'mark', 'unmark', 'hold', 'unhold', 'require', 'refresh',
]);
const REDIS_MUTATING = new Set([
  'SET', 'MSET', 'SETEX', 'PSETEX', 'SETNX', 'SETRANGE', 'APPEND', 'GETSET',
  'GETDEL', 'DEL', 'UNLINK', 'FLUSHALL', 'FLUSHDB', 'EXPIRE', 'PEXPIRE',
  'EXPIREAT', 'PEXPIREAT', 'PERSIST', 'RENAME', 'RENAMENX', 'INCR', 'INCRBY',
  'INCRBYFLOAT', 'DECR', 'DECRBY', 'LPUSH', 'RPUSH', 'LPOP', 'RPOP', 'LSET',
  'LREM', 'LTRIM', 'SADD', 'SREM', 'SPOP', 'HSET', 'HMSET', 'HSETNX', 'HDEL',
  'HINCRBY', 'ZADD', 'ZREM', 'ZINCRBY', 'ZREMRANGEBYSCORE', 'ZREMRANGEBYRANK',
  'XADD', 'XDEL', 'XTRIM', 'PUBLISH', 'SHUTDOWN', 'SAVE', 'BGSAVE',
  'BGREWRITEAOF', 'MIGRATE', 'RESTORE', 'EVAL', 'EVALSHA', 'SCRIPT', 'ACL',
  'SLAVEOF', 'REPLICAOF', 'MOVE', 'SWAPDB',
]);
const GIT_MUTATING = new Set([
  'pull', 'push', 'reset', 'checkout', 'switch', 'restore', 'clean', 'merge',
  'rebase', 'cherry-pick', 'commit', 'revert', 'am', 'apply', 'stash', 'gc',
  'prune', 'init', 'clone', 'rm', 'mv',
]);
const GITLAB_RUNNER_MUTATING = new Set([
  'register', 'unregister', 'restart', 'stop', 'start', 'install', 'uninstall', 'run', 'run-single',
]);
const SUPERVISORCTL_MUTATING = new Set([
  'restart', 'stop', 'start', 'reload', 'reread', 'update', 'shutdown', 'add', 'remove', 'clear', 'signal',
]);
const PM2_MUTATING = new Set([
  'restart', 'reload', 'gracefulReload', 'stop', 'start', 'delete', 'kill',
  'save', 'flush', 'reset', 'scale', 'update', 'resurrect', 'startup', 'unstartup',
]);
const ARTISAN_MUTATING_RE = /^(migrate(?::(?!status$).*|$)|config:(cache|clear)|route:(cache|clear)|cache:(clear|forget)|view:(cache|clear)|event:(cache|clear)|optimize(?::clear)?|down|up|db:(seed|wipe)|tinker|queue:(restart|clear|flush|prune|retry|forget|work|listen)|horizon:(terminate|pause|continue|purge|clear)|storage:link|key:generate|make:.*)$/i;
const SQL_MUTATING_RE = /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|FLUSHALL|FLUSHDB|GRANT|REVOKE|VACUUM)\b/i;
const SAFE_DEV_TARGET_RE = /^\/dev\/(null|stdout|stderr)$/;
const INTERPRETER_MUTATING_RE = /\bopen\s*\([^)]*,\s*['"][^'"]*[wax+][^'"]*['"]|\b(write_text|write_bytes|unlink|rmtree|writeFile|writeFileSync|appendFile|appendFileSync|unlinkSync|rmSync|execSync|spawnSync)\b|\bos\.(remove|rename|replace|mkdir|makedirs|rmdir|unlink|system|chmod|chown|symlink|link)\b|\bsubprocess\.(run|Popen|call|check_call|check_output)\b/;

function isHarmlessRedirect(redir) {
  const { op, target } = redir;
  if (op === '<' || op === '<<' || op === '<<-' || op === '<<<' || op === '<&') return true;
  if (op === '<>') return false;
  if (op === '>&') {
    return /^(\d+|-)$/.test(target) || SAFE_DEV_TARGET_RE.test(target);
  }
  return SAFE_DEV_TARGET_RE.test(target);
}

function getHttpMutatingFlag(args) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') break;
    if (a === '-X' || a === '--request' || a === '--method') {
      const m = (args[i + 1] || '').toUpperCase();
      if (/^(PUT|POST|DELETE|PATCH)$/.test(m)) return true;
      i++;
      continue;
    }
    if (/^(-X|--request=|--method=)(PUT|POST|DELETE|PATCH)$/i.test(a)) return true;
    if (/^(-F|--form|--form-string|-d|--data|--data-raw|--data-binary|--data-urlencode|--data-ascii|--json|-T|--upload-file|-O|--remote-name|--remote-name-all)$/.test(a)) {
      return true;
    }
    if (/^(--form=|--form-string=|--data=|--data-raw=|--data-binary=|--data-urlencode=|--data-ascii=|--json=|--upload-file=|-d.|-F.)/.test(a)) {
      return true;
    }
  }
  return false;
}

function isRemoteDockerCommandReadOnly(bin, words, depth, ioCtx) {
  let i = 1;
  const skipComposeFlags = (idx) => {
    while (idx < words.length) {
      const w = words[idx].value;
      if (!w.startsWith('-')) break;
      if (/^--(file|project-name|env-file|profile|project-directory|ansi|progress)$/.test(w) || w === '-f' || w === '-p') {
        idx += 2;
        continue;
      }
      idx++;
    }
    return idx;
  };
  const checkExec = (idx) => {
    while (idx < words.length) {
      const w = words[idx].value;
      if (w === '--') { idx++; break; }
      if (!w.startsWith('-')) break;
      if (/^(-u|-w|-e|--user|--workdir|--env|--env-file|--index|--detach-keys)$/.test(w)) { idx += 2; continue; }
      if (w.startsWith('-')) { idx++; continue; }
      break;
    }
    if (idx < words.length) idx++; // skip container/service name
    if (idx >= words.length) return false; // interactive exec without command
    const innerWords = words.slice(idx);
    return isRemoteSimpleCommandReadOnly(innerWords, [], [], depth + 1, ioCtx);
  };

  if (bin === 'docker-compose') {
    i = skipComposeFlags(1);
    const sub = words[i]?.value || '';
    if (sub === 'exec') return checkExec(i + 1);
    if (DOCKER_COMPOSE_MUTATING_SUBCMDS.has(sub)) return false;
    return true;
  }

  // docker / podman global flags
  while (i < words.length) {
    const w = words[i].value;
    if (!w.startsWith('-')) break;
    if (/^(-H|-c|-l|--host|--context|--log-level|--config|--tlscacert|--tlscert|--tlskey)$/.test(w)) {
      i += 2;
      continue;
    }
    i++;
  }
  const sub = words[i]?.value || '';
  if (sub === 'compose') {
    const j = skipComposeFlags(i + 1);
    const csub = words[j]?.value || '';
    if (csub === 'exec') return checkExec(j + 1);
    if (DOCKER_COMPOSE_MUTATING_SUBCMDS.has(csub)) return false;
    return true;
  }
  if (sub === 'exec') return checkExec(i + 1);
  if (DOCKER_MUTATING_SUBCMDS.has(sub)) return false;
  if (DOCKER_GROUP_CMDS.has(sub)) {
    const act = words[i + 1]?.value || '';
    if (DOCKER_GROUP_MUTATING_ACTIONS.has(act)) return false;
  }
  return true;
}

function isRemoteSimpleCommandReadOnly(inputWords, heredocs, cmdIo, depth, ioCtx) {
  if (depth > 6) return false;
  const unwrapped = unwrapCommandWords(inputWords);
  if (unwrapped.isNoOpCheck || unwrapped.words.length === 0) return true;
  const words = unwrapped.words;
  if (words[0].hasDynamicExpansion) return false;

  const bin = path.basename(words[0].value);
  const args = words.slice(1).map(w => w.value);
  const effectiveHeredocs = heredocs && heredocs.length > 0 ? heredocs : (depth === 0 ? (ioCtx.heredocs || []) : []);
  const effectivePipedStdin = Boolean(cmdIo?.hasPipedStdin || (depth === 0 && ioCtx.hasPipedStdin));
  const effectiveFileStdin = Boolean(cmdIo?.hasFileStdin || (depth === 0 && ioCtx.hasFileStdin));

  if (ALWAYS_MUTATING_REMOTE_BINS.has(bin)) return false;

  if (bin === 'eval') {
    if (words.length < 2) return false;
    if (words.slice(1).some(w => w.hasDynamicExpansion)) return false;
    return isRemoteScriptReadOnly(args.join(' '), depth + 1, {});
  }

  if (SHELL_BINS.has(bin)) {
    const info = getShellDashCScript(words);
    if (info.mode === 'info') return true;
    if (info.mode === 'c') {
      return Boolean(info.script) && isRemoteScriptReadOnly(info.script, depth + 1, {});
    }
    if (info.mode === 'stdin') {
      if (effectiveHeredocs.length > 0) {
        return effectiveHeredocs.every(hd => isRemoteScriptReadOnly(hd.body, depth + 1, {}));
      }
      return false; // unknown piped/file/interactive shell script
    }
    return false; // opaque remote script file
  }

  if (bin === 'su') {
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '-c' || args[i] === '--command') {
        return Boolean(args[i + 1]) && isRemoteScriptReadOnly(args[i + 1], depth + 1, {});
      }
      if (args[i].startsWith('--command=')) {
        return isRemoteScriptReadOnly(args[i].slice('--command='.length), depth + 1, {});
      }
    }
    return false;
  }

  if (bin === 'docker' || bin === 'podman' || bin === 'docker-compose') {
    return isRemoteDockerCommandReadOnly(bin, words, depth, {
      heredocs: effectiveHeredocs,
      hasPipedStdin: effectivePipedStdin,
      hasFileStdin: effectiveFileStdin,
    });
  }

  if (bin === 'xargs') {
    const idx = skipXargsFlags(words, 1);
    if (idx >= words.length) return true; // bare xargs behaves like echo
    return isRemoteSimpleCommandReadOnly(words.slice(idx), [], {}, depth + 1, {});
  }

  if (bin === 'find') {
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '-delete') return false;
      if (args[i] === '-exec' || args[i] === '-execdir' || args[i] === '-ok' || args[i] === '-okdir') {
        const execTokens = [];
        let j = i + 1;
        while (j < args.length && args[j] !== ';' && args[j] !== '+') {
          execTokens.push({ value: args[j], wasQuoted: false, hasDynamicExpansion: words[j + 1]?.hasDynamicExpansion || false });
          j++;
        }
        if (execTokens.length > 0 && !isRemoteSimpleCommandReadOnly(execTokens, [], {}, depth + 1, {})) {
          return false;
        }
        i = j;
      }
    }
    return true;
  }

  if (bin === 'sed') {
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '--') break;
      if (a === '--in-place' || a.startsWith('--in-place=')) return false;
      if (a === '-e' || a === '-f' || a === '--expression' || a === '--file') { i++; continue; }
      if (a.startsWith('--')) continue;
      if (a.startsWith('-') && a.length > 1) {
        for (let k = 1; k < a.length; k++) {
          const fc = a[k];
          if (fc === 'i') return false;
          if (fc === 'e' || fc === 'f') break;
        }
      }
    }
    return true;
  }

  if (bin === 'perl') {
    for (const a of args) {
      if (a === '--') break;
      if (a === '-e' || a === '-E') break;
      if (/^-[a-zA-Z]*i/.test(a)) return false;
    }
    return true;
  }

  if (bin === 'mount') {
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '--') {
        if (i + 1 < args.length) return false;
        break;
      }
      if (a === '-t' || a === '--types') { i++; continue; }
      if (/^--types=/.test(a)) continue;
      if (a === '-l' || a === '--label' || a === '-v' || a === '--verbose' || a === '-h' || a === '--help' || a === '-V' || a === '--version') continue;
      return false;
    }
    return true;
  }

  if (bin === 'fdisk') {
    return args.some(a => a === '-l' || a === '--list');
  }

  if (bin === 'parted') {
    if (args.some(a => a === '-l' || a === '--list')) return true;
    const pos = args.filter(a => !a.startsWith('-'));
    return pos.some(a => /^print$/i.test(a)) && !pos.some(a => /^(mklabel|mktable|mkpart|rm|resizepart|resize|set|name|toggle|unit|rescue|move|align-check|disk_set|disk_toggle|script)$/i.test(a));
  }

  if (bin === 'kill') {
    if (args.some(a => a === '-l' || a === '-L')) return true;
    if (args.length >= 2 && (args[0] === '-0' || (args[0] === '-s' && args[1] === '0') || args[0] === '--signal=0')) {
      return true;
    }
    return false;
  }

  if (bin === 'visudo') {
    return args.some(a => a === '-c' || a === '--check');
  }

  if (bin === 'passwd') {
    return args.some(a => a === '-S' || a === '--status');
  }

  if (bin === 'awk' || bin === 'gawk' || bin === 'mawk') {
    for (const a of args) {
      const stripped = a.replace(/"(?:[^"\\]|\\.)*"/g, '""');
      if (/\bsystem\s*\(|\b(?:print|printf)\b[^;{}]*>>|\b(?:print|printf)\b[^;{}()]*>\s*(?:""|\/)/.test(stripped)) {
        return false;
      }
    }
    return true;
  }

  if (bin === 'tar') {
    let firstNonFlagChecked = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '--') break;
      if (/^--(extract|get|create|append|update|delete|concatenate|catenate)$/.test(a)) return false;
      if (/^--(file|directory|files-from|exclude-from)$/.test(a) || a === '-f' || a === '-C' || a === '-T' || a === '-X') {
        i++;
        continue;
      }
      if (a.startsWith('--')) continue;
      if (a.startsWith('-') && a.length > 1) {
        for (let k = 1; k < a.length; k++) {
          const fc = a[k];
          if ('xcruA'.includes(fc)) return false;
          if ('fCTX'.includes(fc)) break;
        }
        continue;
      }
      if (!firstNonFlagChecked) {
        firstNonFlagChecked = true;
        if (/^[a-zA-Z]+$/.test(a) && /[xcruA]/.test(a)) return false;
      }
    }
    return true;
  }

  if (bin === 'systemctl') {
    const firstPos = args.find(a => !a.startsWith('-'));
    return !(firstPos && SYSTEMCTL_MUTATING.has(firstPos));
  }

  if (bin === 'service') {
    const pos = args.filter(a => !a.startsWith('-'));
    return !(pos.length >= 2 && SERVICE_MUTATING.has(pos[1]));
  }

  if (bin === 'nginx') {
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-s' && /^(reload|stop|quit|reopen)$/i.test(args[i + 1] || '')) return false;
      if (/^-s(reload|stop|quit|reopen)$/i.test(a)) return false;
    }
    return true;
  }

  if (bin === 'ufw') {
    const firstPos = args.find(a => !a.startsWith('-'));
    return !(firstPos && UFW_MUTATING.has(firstPos));
  }

  if (bin === 'iptables' || bin === 'ip6tables' || bin === 'ebtables' || bin === 'arptables') {
    return !args.some(a => /^-(A|I|D|R|F|X|Z|P|N|E)$|^--(append|insert|delete|replace|flush|delete-chain|zero|policy|new-chain|rename-chain)$/.test(a));
  }

  if (bin === 'certbot') {
    const firstPos = args.find(a => !a.startsWith('-'));
    return !(firstPos && CERTBOT_MUTATING.has(firstPos));
  }

  if (bin === 'crontab') {
    let hasL = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-u') { i++; continue; }
      if (a === '-l') { hasL = true; continue; }
      if (a === '-r' || a === '-e' || a === '-') return false;
      if (!a.startsWith('-')) return false;
    }
    return hasL;
  }

  if (bin === 'dpkg') {
    return !args.some(a => /^(-[a-zA-Z]*[irP]|--install|--remove|--purge|--configure|--unpack)$/.test(a));
  }

  if (PKG_MGR_BINS.has(bin)) {
    const firstPos = args.find(a => !a.startsWith('-'));
    return !(firstPos && PKG_MGR_MUTATING.has(firstPos));
  }

  if (bin === 'php') {
    const artIdx = args.findIndex(a => path.basename(a) === 'artisan');
    if (artIdx !== -1) {
      const sub = args[artIdx + 1] || '';
      if (ARTISAN_MUTATING_RE.test(sub)) return false;
    }
    return true;
  }

  if (bin === 'psql' || bin === 'mysql' || bin === 'mariadb' || bin === 'sqlite3' || bin === 'mongosh' || bin === 'mongo') {
    if (args.some(a => a === '-f' || a === '--file' || a.startsWith('--file='))) return false;
    if ((effectivePipedStdin || effectiveFileStdin) && effectiveHeredocs.length === 0) return false;
    const allSql = [...args, ...effectiveHeredocs.map(h => h.body)].join(' ');
    return !SQL_MUTATING_RE.test(allSql);
  }

  if (bin === 'redis-cli') {
    if ((effectivePipedStdin || effectiveFileStdin) && effectiveHeredocs.length === 0) return false;
    let i = 0;
    while (i < args.length) {
      const a = args[i];
      if (a === '--eval' || a === '--flushall' || a === '--flushdb') return false;
      if (/^(-h|-p|-a|-n|-u|-s|--user|--pass|--db)$/.test(a)) { i += 2; continue; }
      if (a.startsWith('-')) { i++; continue; }
      break;
    }
    const rcmd = (args[i] || '').toUpperCase();
    if (rcmd === 'CONFIG' && /^(SET|REWRITE|RESETSTAT)$/i.test(args[i + 1] || '')) return false;
    if (REDIS_MUTATING.has(rcmd)) return false;
    return true;
  }

  if (bin === 'curl') {
    if (getHttpMutatingFlag(args)) return false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '--') break;
      if (a === '-o' || a === '--output') {
        const tgt = args[i + 1] || '';
        if (tgt !== '/dev/null' && tgt !== '-') return false;
        i++;
        continue;
      }
      if (a.startsWith('--output=')) {
        const tgt = a.slice('--output='.length);
        if (tgt !== '/dev/null' && tgt !== '-') return false;
      } else if (a.startsWith('-o') && a.length > 2) {
        const tgt = a.slice(2);
        if (tgt !== '/dev/null' && tgt !== '-') return false;
      }
    }
    return true;
  }

  if (bin === 'wget') {
    if (args.some(a => /^--method=(PUT|POST|DELETE|PATCH)$/i.test(a) || /^--(post-data|post-file|body-data|body-file)(=|$)/.test(a))) {
      return false;
    }
    const isSpider = args.includes('--spider');
    let stdoutOrNull = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if ((a === '-O' || a === '--output-document') && (args[i + 1] === '-' || args[i + 1] === '/dev/null')) {
        stdoutOrNull = true;
      } else if (a === '--output-document=-' || a === '--output-document=/dev/null' || /^-[a-zA-Z]*O(-|\/dev\/null)$/.test(a)) {
        stdoutOrNull = true;
      }
    }
    return isSpider || stdoutOrNull;
  }

  if (bin === 'gitlab-runner') {
    const firstPos = args.find(a => !a.startsWith('-'));
    return !(firstPos && GITLAB_RUNNER_MUTATING.has(firstPos));
  }
  if (bin === 'supervisorctl') {
    const firstPos = args.find(a => !a.startsWith('-'));
    return !(firstPos && SUPERVISORCTL_MUTATING.has(firstPos));
  }
  if (bin === 'pm2') {
    const firstPos = args.find(a => !a.startsWith('-'));
    return !(firstPos && PM2_MUTATING.has(firstPos));
  }

  if (bin === 'git') {
    let i = 0;
    while (i < args.length) {
      const a = args[i];
      if (a === '-C' || a === '--git-dir' || a === '--work-tree' || a === '-c') { i += 2; continue; }
      if (a.startsWith('-')) { i++; continue; }
      break;
    }
    const sub = args[i] || '';
    return !GIT_MUTATING.has(sub);
  }

  if (bin === 'python' || bin === 'python3' || bin === 'node' || bin === 'ruby') {
    for (let i = 0; i < args.length; i++) {
      if ((args[i] === '-c' || args[i] === '-e') && args[i + 1]) {
        if (INTERPRETER_MUTATING_RE.test(args[i + 1])) return false;
        break;
      }
    }
    return true;
  }

  return true;
}

function isRemoteScriptReadOnly(script, depth = 0, ioCtx = {}) {
  if (depth > 6) return false;
  const parsed = parseShellCommands(script);
  if (parsed.unclosedQuote || parsed.unclosedHeredoc) return false;

  for (const cmd of parsed.commands) {
    for (const redir of cmd.redirects) {
      if (!isHarmlessRedirect(redir)) return false;
    }
    for (const sub of cmd.substitutions) {
      if (!isRemoteScriptReadOnly(sub, depth + 1, {})) return false;
    }
    if (cmd.words.length === 0) continue;
    if (!isRemoteSimpleCommandReadOnly(cmd.words, cmd.heredocs, cmd, depth, ioCtx)) {
      return false;
    }
  }
  return true;
}

export function isStrictlyReadOnlySsh(cmd) {
  const { invocations, parseFailed } = extractRemoteInvocations(cmd);
  if (parseFailed || invocations.length === 0) return false;

  for (const inv of invocations) {
    if (inv.kind !== 'ssh') return false;
    if (inv.isLocalConfigDump) continue;
    for (const extra of inv.extraRemoteCmds) {
      if (!isRemoteScriptReadOnly(extra, 0, {})) return false;
    }
    if (inv.hasRemoteCmd) {
      if (!isRemoteScriptReadOnly(inv.remoteCmd, 0, {
        hasPipedStdin: inv.hasPipedStdin,
        hasFileStdin: inv.hasFileStdin,
        heredocs: inv.heredocs,
      })) {
        return false;
      }
    } else if (inv.heredocs.length > 0 && !inv.hasPipedStdin && !inv.hasFileStdin) {
      if (!inv.heredocs.every(hd => isRemoteScriptReadOnly(hd.body, 0, {}))) return false;
    } else {
      return false;
    }
  }
  return true;
}

const INFRA_API_HOST_RE = /(api\.cloudflare\.com|gitlab\.com\/api\/v4\/[^\s]*(variables|trigger|pipeline|releases|protected_branches|deployments|environments)|api\.github\.com\/repos\/[^\s]*(actions\/secrets|deployments|environments))/i;
const INFRA_REL_MUTATE_PATH_RE = /(variables|trigger|pipeline|releases|protected_branches|deployments|environments|actions\/secrets)/i;

function isMutatingInfraApi(cmd, depth = 0) {
  if (depth > 6) return false;
  const parsed = parseShellCommands(cmd);
  for (const sc of parsed.commands) {
    for (const sub of sc.substitutions) {
      if (isMutatingInfraApi(sub, depth + 1)) return true;
    }
    if (sc.words.length === 0) continue;
    const unwrapped = unwrapCommandWords(sc.words);
    if (unwrapped.isNoOpCheck || unwrapped.words.length === 0) continue;
    const bin = path.basename(unwrapped.words[0].value);
    const args = unwrapped.words.slice(1).map(w => w.value);

    if (SHELL_BINS.has(bin)) {
      const info = getShellDashCScript(unwrapped.words);
      if (info.mode === 'c' && info.script && isMutatingInfraApi(info.script, depth + 1)) return true;
      continue;
    }
    if (bin === 'eval' && args.length > 0 && isMutatingInfraApi(args.join(' '), depth + 1)) return true;

    const full = [bin, ...args].join(' ');
    if (
      (bin === 'glab' && args[0] === 'variable' && /^(set|update|delete)$/.test(args[1] || '')) ||
      (bin === 'glab' && args[0] === 'ci' && /^(run|retry|cancel|delete)$/.test(args[1] || '')) ||
      (bin === 'gh' && args[0] === 'secret' && /^(set|delete|remove)$/.test(args[1] || '')) ||
      (bin === 'wrangler' && /^(deploy|publish|delete|secret|kv|r2)$/.test(args[0] || '')) ||
      (bin === 'terraform' && /^(apply|destroy)$/.test(args[0] || '')) ||
      (bin === 'kubectl' && /^(apply|delete|patch|scale|rollout)$/.test(args[0] || '')) ||
      (bin === 'helm' && /^(install|upgrade|uninstall)$/.test(args[0] || ''))
    ) {
      return true;
    }

    if (bin === 'curl' || bin === 'wget' || bin === 'http') {
      if (INFRA_API_HOST_RE.test(full) && getHttpMutatingFlag(args)) return true;
    } else if ((bin === 'glab' || bin === 'gh') && args[0] === 'api') {
      const apiArgs = args.slice(1);
      if ((INFRA_API_HOST_RE.test(full) || INFRA_REL_MUTATE_PATH_RE.test(apiArgs.join(' '))) && getHttpMutatingFlag(apiArgs)) {
        return true;
      }
    }
  }
  return false;
}

const CMD_PREFIX_SRC = '(?:^|[;&|(\\n]\\s*|\\$\\(\\s*)(?:(?:[A-Z_][A-Z0-9_]*=(?:\'[^\']*\'|"[^"]*"|\\S+)\\s+)*)(?:(?:sudo|env|command|nohup|time|nice|timeout\\s+\\S+)\\s+)*';

const GIT_PUSH_PROD_RE = new RegExp(
  `${CMD_PREFIX_SRC}git(?:\\s+(?:-[Cc]\\s+\\S+|--git-dir(?:=\\S+|\\s+\\S+)|--work-tree(?:=\\S+|\\s+\\S+)|--no-pager|-p|--paginate|--bare))*\\s+push\\b(?![^;&|\\n]*--dry-run)`
);

const LIVE_VERIFY_RE = /(\bcurl\b[^;\n]*https?:\/\/|\bopenssl\s+s_client\b|\bgit\b[^;\n]*\bls-remote\b|\bnginx\s+-t\b|\bdocker\s+(ps|logs|inspect)\b|\bdocker\s+exec\b[^;\n]*\b(curl|tinker|config|health|ls|cat|grep|python3)\b|\bsystemctl\s+status\b|\bnvidia-smi\b|\bdig\b|\bnslookup\b|\bss\s+-|\bglab\s+ci\s+(status|get|list|view)\b|\bgh\s+(run|pr)\s+(view|list|checks)\b|\bverify-prod\b|\bprod-gate\.mjs\b[^;\n]*--(self-)?test)/i;

const BENIGN_GATE_INVOCATION_RE = /(?:node\s+[^\n;|&>]*\.config\/(?:ui-gate\/ui-gate\.mjs|prod-gate\/prod-gate\.mjs)\s+--(?:file|check-dir|visual-check|git-staged|self-test)\b[^\n;|&>]*|(?:bash\s+|sh\s+)?(?:~|\/home\/[^/\s]+|\$HOME)\/\.config\/prod-gate\/sync-all-providers\.sh\b[^\n;|&>]*)/gi;
const GATE_INPLACE_MUTATOR_RE = /\b(sed\s+-i|rm|mv|cp|chmod|chown|touch|ln|truncate|dd|tee|perl\s+-[^\s]*i|python3?\s+-c|node\s+-e)\b/i;

export function isGateSelfMutation(cmd) {
  const stripped = String(cmd || '')
    .replace(/2>\s*\/dev\/null/g, '')
    .replace(/2>&1/g, '')
    .replace(/>\s*\/dev\/null/g, '')
    .replace(BENIGN_GATE_INVOCATION_RE, ' ');
  if (!GATE_SELF_PATHS_RE.test(stripped)) return false;

  // Split into shell segments so mutating /tmp in one segment doesn't cross-trigger a read in another
  const segments = stripped.split(/(?:&&|\|\||[;\n|()])+/);
  for (const seg of segments) {
    if (!GATE_SELF_PATHS_RE.test(seg)) continue;
    // Check output redirect explicitly targeting a gate/hook path
    const redirectTargets = [...seg.matchAll(/(?:^|[^0-9&=-])>>?\s*(['"]?)([^\s;&|'"()]+)\1/g)];
    if (redirectTargets.some(m => GATE_SELF_PATHS_RE.test(m[2]))) return true;
    // Check in-place file mutator operating in the same segment as a gate/hook path
    if (GATE_INPLACE_MUTATOR_RE.test(seg)) return true;
  }
  return false;
}

const PURE_SEARCH_BINS = new Set([
  'grep', 'egrep', 'fgrep', 'rg', 'ag', 'ack', 'head', 'tail', 'wc',
  'sort', 'uniq', 'cut', 'tr', 'cat', 'nl', 'less', 'true', 'false',
]);
const PURE_GIT_SEARCH_SUBCMDS = new Set(['grep', 'log', 'diff', 'show', 'status']);

function isPureReadOnlySearch(cmd, depth = 0) {
  if (depth > 4) return false;
  const parsed = parseShellCommands(cmd);
  if (parsed.unclosedQuote || parsed.unclosedHeredoc || parsed.commands.length === 0) return false;
  for (const sc of parsed.commands) {
    if (!sc.redirects.every(isHarmlessRedirect)) return false;
    for (const sub of sc.substitutions) {
      if (!isPureReadOnlySearch(sub, depth + 1)) return false;
    }
    if (sc.words.length === 0) continue;
    const unwrapped = unwrapCommandWords(sc.words);
    if (unwrapped.isNoOpCheck || unwrapped.words.length === 0) continue;
    const words = unwrapped.words;
    if (words[0].hasDynamicExpansion) return false;
    const bin = path.basename(words[0].value);
    const args = words.slice(1).map(w => w.value);
    if (PURE_SEARCH_BINS.has(bin)) continue;
    if (bin === 'sed') {
      if (!isRemoteSimpleCommandReadOnly(words, sc.heredocs, sc, depth, {})) return false;
      continue;
    }
    if (bin === 'git') {
      let i = 0;
      while (i < args.length) {
        const a = args[i];
        if (a === '-C' || a === '--git-dir' || a === '--work-tree' || a === '-c') { i += 2; continue; }
        if (a.startsWith('-')) { i++; continue; }
        break;
      }
      if (!PURE_GIT_SEARCH_SUBCMDS.has(args[i] || '')) return false;
      continue;
    }
    if (bin === 'ssh') {
      const invs = extractRemoteInvocations(words.map(w => w.raw || w.value).join(' '), depth + 1);
      if (invs.parseFailed || invs.invocations.length === 0) return false;
      for (const inv of invs.invocations) {
        if (inv.kind !== 'ssh') return false;
        if (inv.isLocalConfigDump) continue;
        if (inv.extraRemoteCmds.some(e => !isPureReadOnlySearch(e, depth + 1))) return false;
        if (inv.hasRemoteCmd) {
          if (!isPureReadOnlySearch(inv.remoteCmd, depth + 1)) return false;
        } else if (sc.heredocs.length > 0 && !sc.hasPipedStdin && !sc.hasFileStdin) {
          if (!sc.heredocs.every(hd => isPureReadOnlySearch(hd.body, depth + 1))) return false;
        } else {
          return false;
        }
      }
      continue;
    }
    return false;
  }
  return true;
}

export function classifyCommand(cmd, state = null) {
  const trimmed = String(cmd || '').trim();
  if (!trimmed) return { decision: 'allow', kind: 'empty' };

  // 1. Check hard-deny rules first (zero exceptions except pure read-only grep/rg/git-grep searches)
  if (!isPureReadOnlySearch(trimmed)) {
    for (const rule of HARD_DENY_PATTERNS) {
      if (rule.re.test(trimmed)) {
        if (!rule.test || rule.test(trimmed)) {
          return {
            decision: 'deny',
            kind: rule.id,
            reason: `[PROD-GATE DENY:${rule.id}] ${rule.reason}`,
          };
        }
      }
    }
  }

  // 2. Check attempts to modify prod-gate / ui-gate / hook configs via shell
  if (isGateSelfMutation(trimmed)) {
    return {
      decision: 'force_ask',
      kind: 'GATE_SELF_MODIFY',
      reason: '[PROD-GATE APPROVAL REQUIRED] Command modifies safety gate or global hook configuration.',
    };
  }

  // 3. Check git push (hard-deny uninspected AI/media changes; force_ask otherwise)
  if (GIT_PUSH_PROD_RE.test(trimmed)) {
    if (state && state.aiMediaEditedTs > 0 && state.mediaInspectedTs <= state.aiMediaEditedTs) {
      const files = (state.aiMediaEditedFiles || []).slice(0, 5).join(', ') || 'AI/media pipeline';
      return {
        decision: 'deny',
        kind: 'UNINSPECTED_AI_MEDIA',
        reason: `[PROD-GATE DENY:UNINSPECTED_AI_MEDIA] Edited AI/media pipeline (${files}) without inspecting a real rendered output (.png/.jpg/.webp/.mp4/.wav/.mp3) via read_file AFTER the edit. Run it and inspect real output first.`,
      };
    }
    if (state && state.uiVisualEditedTs > 0 && state.mediaInspectedTs <= state.uiVisualEditedTs) {
      const files = (state.uiVisualEditedFiles || []).slice(0, 5).join(', ') || 'web UI';
      return {
        decision: 'deny',
        kind: 'UNINSPECTED_UI_OUTPUT',
        reason: `[PROD-GATE DENY:UNINSPECTED_UI_OUTPUT] Substantial web UI changes (${files}) were made without inspecting a real rendered screenshot (.png/.jpg/.webp) via read_file AFTER the change. Capture and visually inspect rendered mobile/desktop output first.`,
      };
    }
    return {
      decision: 'force_ask',
      kind: 'GIT_PUSH',
      mutatesProd: true,
      reason: '[PROD-GATE APPROVAL REQUIRED] git push to remote repository requires explicit human approval.',
    };
  }

  // 4. Check mutating infra APIs & CLIs (Cloudflare, GitLab CI variables/pipelines, GitHub secrets, k8s/terraform)
  if (isMutatingInfraApi(trimmed)) {
    return {
      decision: 'force_ask',
      kind: 'INFRA_API_MUTATION',
      mutatesProd: true,
      reason: '[PROD-GATE APPROVAL REQUIRED] Mutating Cloudflare/GitLab/GitHub/infra API or CLI call requires explicit human approval.',
    };
  }

  // 5. Check SSH / SCP / rsync
  if (hasRemoteInvocation(trimmed)) {
    if (isStrictlyReadOnlySsh(trimmed)) {
      return {
        decision: 'allow',
        kind: 'SSH_READONLY',
        isVerification: true,
      };
    }
    return {
      decision: 'force_ask',
      kind: 'SSH_PROD_MUTATION',
      mutatesProd: true,
      reason: '[PROD-GATE APPROVAL REQUIRED] Mutating remote server command (SSH/SCP/rsync write, restart, config, or deploy) requires explicit human approval.',
    };
  }

  // 6. Local read/verify/dev commands -> allow
  const isVerification = LIVE_VERIFY_RE.test(trimmed);
  return {
    decision: 'allow',
    kind: isVerification ? 'LOCAL_VERIFY' : 'LOCAL_DEV',
    isVerification,
  };
}

const DOMAIN_SKILL_RULES = [
  {
    id: 'WEB_UI_SKILLS',
    pathRe: /\.(html|htm|css|scss|less|jsx|tsx|vue|svelte)$/i,
    excludeRe: /(?:^|\/)(?:__tests__|tests?|spec|fixtures|mocks|node_modules|dist|build)\/|\.(?:test|spec)\./i,
    requiredAny: ['product-design-ui-ux', 'impeccable', 'taste-skill'],
    hint: 'Read ~/.gemini/config/skills/product-design-ui-ux/SKILL.md (or impeccable / taste-skill) BEFORE writing or editing UI/HTML/CSS files.',
  },
  {
    id: 'MOBILE_RN_SKILLS',
    pathRe: /(?:^|\/)(?:mobile|apps\/mobile)\/.*\.(?:tsx|jsx|ts|js)$/i,
    excludeRe: /(?:^|\/)(?:__tests__|tests?|spec)\/|\.(?:test|spec)\./i,
    requiredAny: ['vercel-react-native-skills', 'expo-router'],
    hint: 'Read ~/.gemini/config/skills/vercel-react-native-skills/SKILL.md (or expo-router) BEFORE editing React Native/Expo files.',
  },
];

const VERIFIABLE_CODE_FILE_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|sh|bash|zsh|go|rs|rb|php|java|kt|sql|html|htm|css|scss|vue|svelte|yaml|yml|toml|json)$/i;
const SKILL_MD_PATH_RE = /\/skills\/([^/]+)\/SKILL\.md$/i;

// ============================================================================
// LOCK #8: FULL-PLAN DELIVERY CONTRACT, ANTI-STUB, CHECKLIST & ANTI-DEFERRAL
// ============================================================================

const CONTRACT_FILENAMES = [
  'DELIVERY_CONTRACT.md',
  '.delivery-contract.md',
  'DELIVERY_CHECKLIST.md',
  '.delivery-contract.json',
];
const CONTRACT_BASENAME_SET = new Set(CONTRACT_FILENAMES);
const TODO_TOOL_RE = /^(update_steps|TodoWrite|update_plan)$/i;

const STUB_SOURCE_EXT_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts|py|php|go|rs|java|kt|rb|vue|svelte|astro|html|htm|sql)$/i;
const STUB_EXCLUDE_PATH_RE = /(?:^|\/)(?:__tests__|tests?|spec|fixtures|mocks|docs|brain|scratch|\.config\/(?:prod-gate|ui-gate|graphify-gate)|gates\/(?:prod-gate|ui-gate|graphify-gate)|scripts\/check-clean-repo\.mjs)(?:\/|$)|\.(?:test|spec)\.[a-z0-9]+$|Test\.php$|\/test_[^/]+\.py$|_test\.go$/i;

const STUB_CODE_PATTERNS = [
  {
    id: 'TODO_MARKER',
    re: /(?:\/\/|#|\/\*|<!--)\s*(?:TODO|FIXME)\s*(?:[:(\-]|\b(?:implement|wire|connect|add|build|replace|fix|finish|complete|integrate|hook\s+up|real|actual)\b)/i,
  },
  {
    id: 'NOT_IMPLEMENTED',
    re: /\b(?:raise\s+NotImplementedError|throw\s+new\s+(?:Error|NotImplementedException|UnsupportedOperationException)\(\s*['"`](?:not\s+implemented|todo|stub|unimplemented)|new\s+NotImplementedException\s*\(|todo!\s*\(\s*\)|unimplemented!\s*\(\s*\))/i,
  },
  {
    id: 'PLACEHOLDER_UI',
    re: /['"`>]\s*(?:coming\s+soon|under\s+construction|not\s+yet\s+implemented|placeholder\s+(?:view|page|component|module|screen)|work\s+in\s+progress)\s*[.!…]*\s*['"`<]/i,
  },
  {
    id: 'STUB_COMMENT',
    re: /(?:\/\/|#|\/\*)\s*(?:(?:stub|placeholder)\s+(?:only|implementation|for\s+now|handler|endpoint|response)|(?:mock|dummy|fake)\s+data\s+for\s+now)\b/i,
  },
];

const NON_VERIFICATION_BINS = new Set([
  'ls', 'll', 'la', 'dir', 'pwd', 'cd', 'pushd', 'popd',
  'cat', 'head', 'tail', 'less', 'more', 'nl', 'od', 'xxd', 'hexdump',
  'grep', 'egrep', 'fgrep', 'rg', 'ag', 'ack', 'find', 'fd', 'locate', 'tree',
  'wc', 'sort', 'uniq', 'cut', 'tr', 'sed', 'awk', 'gawk', 'mawk', 'tee',
  'echo', 'printf', 'true', 'false', 'sleep', 'date', 'cal',
  'whoami', 'id', 'uname', 'hostname', 'env', 'printenv', 'export', 'unset', 'set',
  'which', 'whereis', 'type', 'command', 'hash',
  'mkdir', 'rmdir', 'touch', 'cp', 'mv', 'rm', 'ln', 'chmod', 'chown', 'chgrp',
  'stat', 'file', 'readlink', 'realpath', 'basename', 'dirname', 'diff', 'cmp', 'comm',
  'graphify', 'clear', 'tput', 'history', 'alias',
]);

const NON_VERIFICATION_GIT_SUBCMDS = new Set([
  'status', 'diff', 'log', 'show', 'add', 'stage', 'reset', 'restore',
  'branch', 'checkout', 'switch', 'fetch', 'stash', 'rev-parse',
  'ls-files', 'ls-tree', 'config', 'remote', 'tag', 'blame', 'shortlog',
  'describe', 'name-rev', 'symbolic-ref', 'commit', 'mv', 'rm', 'clean', 'init',
]);

export function isDeliveryContractPath(filePath) {
  if (!filePath) return false;
  return CONTRACT_BASENAME_SET.has(path.basename(String(filePath).replace(/\\/g, '/')));
}

export function findDeliveryContract(cwd) {
  if (!cwd || typeof cwd !== 'string') return null;
  let dir = path.resolve(cwd);
  for (let depth = 0; depth < 5; depth++) {
    for (const name of CONTRACT_FILENAMES) {
      const cand = path.join(dir, name);
      if (fs.existsSync(cand)) {
        try {
          if (fs.statSync(cand).isFile()) return cand;
        } catch {
          // ignore
        }
      }
    }
    if (fs.existsSync(path.join(dir, '.git'))) break;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export function parseDeliveryContractContent(content, isJson = false) {
  const openItems = [];
  const doneItems = [];
  if (typeof content !== 'string' || !content.trim()) {
    return { total: 0, done: 0, openCount: 0, openItems, doneItems };
  }

  if (isJson) {
    try {
      const parsed = JSON.parse(content);
      const list = Array.isArray(parsed)
        ? parsed
        : (parsed?.deliverables || parsed?.items || parsed?.tasks || parsed?.milestones || []);
      if (Array.isArray(list)) {
        for (const item of list) {
          if (!item || typeof item !== 'object') continue;
          const label = String(item.title || item.name || item.id || item.description || 'unnamed item').trim();
          const st = String(item.status || (item.done === true ? 'done' : 'pending')).toLowerCase().trim();
          if (st === 'done' || st === 'completed' || st === 'verified' || st === 'skipped') {
            doneItems.push(label);
          } else {
            openItems.push(label);
          }
        }
      }
    } catch {
      return { total: 0, done: 0, openCount: 0, openItems, doneItems };
    }
    return {
      total: doneItems.length + openItems.length,
      done: doneItems.length,
      openCount: openItems.length,
      openItems,
      doneItems,
    };
  }

  let inFence = false;
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (/^(`{3,}|~{3,})/.test(trimmed)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = /^\s*(?:[-*+]|\d+\.)\s+\[([ xX])\]\s+(.+)$/.exec(rawLine);
    if (!m) continue;
    const checked = m[1].toLowerCase() === 'x';
    const label = m[2].trim();
    if (checked) doneItems.push(label);
    else openItems.push(label);
  }

  return {
    total: doneItems.length + openItems.length,
    done: doneItems.length,
    openCount: openItems.length,
    openItems,
    doneItems,
  };
}

export function parseDeliveryContract(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { total: 0, done: 0, openCount: 0, openItems: [], doneItems: [] };
  }
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return parseDeliveryContractContent(content, filePath.toLowerCase().endsWith('.json'));
  } catch {
    return { total: 0, done: 0, openCount: 0, openItems: [], doneItems: [] };
  }
}

export function extractTodoStepsFromArgs(toolName, args) {
  if (!TODO_TOOL_RE.test(String(toolName || '')) || !args || typeof args !== 'object') return null;
  let rawList = args.steps ?? args.todos ?? args.plan ?? null;
  if (typeof rawList === 'string') {
    try {
      rawList = JSON.parse(rawList);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(rawList)) return null;
  const out = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const title = String(item.title || item.content || item.step || item.description || '').trim();
    const rawStatus = String(item.status || 'pending').toLowerCase().trim();
    const status = (rawStatus === 'done' || rawStatus === 'completed' || rawStatus === 'skipped') ? 'done' : rawStatus;
    if (title) out.push({ title: title.slice(0, 120), status });
  }
  return out;
}

export function readLastTodoStepsFromTranscript(transcriptPath) {
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return null;
  try {
    const raw = fs.readFileSync(transcriptPath, 'utf8');
    const lines = raw.trim().split('\n').slice(-120).reverse();
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const obj = JSON.parse(line);
        // Antigravity PLANNER_RESPONSE.tool_calls
        if (Array.isArray(obj.tool_calls)) {
          for (let i = obj.tool_calls.length - 1; i >= 0; i--) {
            const tc = obj.tool_calls[i];
            const parsed = extractTodoStepsFromArgs(tc?.name, tc?.args);
            if (parsed) return parsed;
          }
        }
        // Claude Code assistant message content tool_use blocks
        const blocks = obj?.message?.content || obj?.content;
        if (Array.isArray(blocks)) {
          for (let i = blocks.length - 1; i >= 0; i--) {
            const b = blocks[i];
            if (b?.type === 'tool_use') {
              const parsed = extractTodoStepsFromArgs(b.name, b.input);
              if (parsed) return parsed;
            }
          }
        }
        // Codex function_call item
        if (obj?.type === 'response_item' && obj?.payload?.type === 'function_call') {
          let fArgs = obj.payload.arguments;
          if (typeof fArgs === 'string') {
            try { fArgs = JSON.parse(fArgs); } catch { fArgs = null; }
          }
          const parsed = extractTodoStepsFromArgs(obj.payload.name, fArgs);
          if (parsed) return parsed;
        }
      } catch {
        // skip malformed line
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export function isMeaningfulVerificationCmd(cmd) {
  const trimmed = String(cmd || '').trim();
  if (!trimmed) return false;
  const parsed = parseShellCommands(trimmed);
  if (!parsed || !Array.isArray(parsed.commands) || parsed.commands.length === 0) return false;

  for (const sc of parsed.commands) {
    if (!sc.words || sc.words.length === 0) continue;
    const unwrapped = unwrapCommandWords(sc.words);
    if (unwrapped.isNoOpCheck || unwrapped.words.length === 0) continue;
    const bin = path.basename(unwrapped.words[0].value);
    const args = unwrapped.words.slice(1).map(w => w.value);

    if (bin === 'git') {
      let i = 0;
      while (i < args.length) {
        const a = args[i];
        if (a === '-C' || a === '--git-dir' || a === '--work-tree' || a === '-c') { i += 2; continue; }
        if (a.startsWith('-')) { i++; continue; }
        break;
      }
      const sub = args[i] || '';
      if (!NON_VERIFICATION_GIT_SUBCMDS.has(sub) && sub !== '') return true;
      continue;
    }

    if (SHELL_BINS.has(bin)) {
      const info = getShellDashCScript(unwrapped.words);
      if (info.mode === 'c' && info.script) {
        if (isMeaningfulVerificationCmd(info.script)) return true;
        continue;
      }
      // Running a script file or bash -n syntax check counts as verification
      return true;
    }

    if (!NON_VERIFICATION_BINS.has(bin)) {
      return true;
    }
  }
  return false;
}

export function scanCodeForStubs(content, relPath = 'file.ts') {
  const hits = [];
  if (typeof content !== 'string' || !content) return hits;
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.length > 500) continue;
    for (const pat of STUB_CODE_PATTERNS) {
      if (pat.re.test(line)) {
        hits.push({
          file: path.basename(relPath),
          line: i + 1,
          id: pat.id,
          snippet: line.trim().slice(0, 90),
        });
        break;
      }
    }
    if (hits.length >= 10) break;
  }
  return hits;
}

function scanAddedGitDiffLines(filePath) {
  const dir = path.dirname(filePath);
  try {
    const diff = execSync(`git diff --unified=0 -- ${JSON.stringify(filePath)}`, {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 2 * 1024 * 1024,
    });
    if (!diff.trim()) return null; // untracked or unchanged in git diff
    const hits = [];
    let curLine = 0;
    for (const raw of diff.split(/\r?\n/)) {
      const hm = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
      if (hm) {
        curLine = Number(hm[1]);
        continue;
      }
      if (raw.startsWith('+++') || raw.startsWith('---')) continue;
      if (raw.startsWith('+')) {
        const added = raw.slice(1);
        if (added.length <= 500) {
          for (const pat of STUB_CODE_PATTERNS) {
            if (pat.re.test(added)) {
              hits.push({
                file: path.basename(filePath),
                line: curLine || 1,
                id: pat.id,
                snippet: added.trim().slice(0, 90),
              });
              break;
            }
          }
        }
        curLine++;
      }
    }
    return hits;
  } catch {
    return null;
  }
}

export function scanSessionEditsForStubs(editedSourceFiles) {
  const allHits = [];
  if (!Array.isArray(editedSourceFiles) || editedSourceFiles.length === 0) return allHits;
  for (const entry of editedSourceFiles.slice(-60)) {
    const fp = typeof entry === 'string' ? entry : entry?.path;
    const isNew = typeof entry === 'object' && Boolean(entry?.isNew);
    if (!fp || !fs.existsSync(fp)) continue;
    const norm = fp.replace(/\\/g, '/');
    if (!STUB_SOURCE_EXT_RE.test(norm) || STUB_EXCLUDE_PATH_RE.test(norm)) continue;
    try {
      const st = fs.statSync(fp);
      if (!st.isFile() || st.size > 512 * 1024) continue;
      if (!isNew) {
        const diffHits = scanAddedGitDiffLines(fp);
        if (diffHits !== null) {
          allHits.push(...diffHits);
          if (allHits.length >= 10) break;
          continue;
        }
      }
      const txt = fs.readFileSync(fp, 'utf8');
      allHits.push(...scanCodeForStubs(txt, fp));
      if (allHits.length >= 10) break;
    } catch {
      // ignore unreadable file
    }
  }
  return allHits.slice(0, 10);
}

export function classifySkillPrereq(filePath, state = null) {
  if (!filePath || !state) return null;
  const norm = String(filePath).replace(/\\/g, '/');
  if (GATE_SELF_PATHS_RE.test(norm)) return null;
  const readSet = new Set(Array.isArray(state.readSkills) ? state.readSkills : []);
  const refSet = new Set(Array.isArray(state.readDesignRefs) ? state.readDesignRefs : []);
  for (const rule of DOMAIN_SKILL_RULES) {
    if (!rule.pathRe.test(norm)) continue;
    if (rule.excludeRe && rule.excludeRe.test(norm)) continue;
    const satisfied = rule.requiredAny.some((s) => readSet.has(s));
    if (!satisfied) {
      return {
        decision: 'deny',
        kind: 'SKILL_PREREQ_MISSING',
        reason: `[PROD-GATE DENY:SKILL_PREREQ_MISSING] Attempted to write/edit ${path.basename(norm)} without reading its required skill first. ${rule.hint}`,
      };
    }
  }
  // Lock #9A: Real web app UI components/styles also require reading DESIGN_STANDARD.md / PRODUCT.md / DESIGN.md or impeccable craft-floor.md
  if (APP_UI_COMPONENT_RE.test(norm) && !NON_ENTRYPOINT_EXCLUSION_RE.test(norm) && !MOBILE_RN_PATH_RE.test(norm)) {
    const hasDesignRef = refSet.has('design_standard.md') || refSet.has('product.md') || refSet.has('design.md') || refSet.has('craft-floor.md');
    if (!hasDesignRef) {
      return {
        decision: 'deny',
        kind: 'SKILL_PREREQ_MISSING',
        reason: `[PROD-GATE DENY:SKILL_PREREQ_MISSING] Attempted to edit app UI file (${path.basename(norm)}) without reading DESIGN_STANDARD.md / repo PRODUCT.md+DESIGN.md or impeccable/reference/craft-floor.md first (Lock #9A).`,
      };
    }
  }
  return null;
}

export function classifyToolDelivery(toolName, args, state = null) {
  if (!state) return null;
  const isHtmlRender =
    /^html_render$/i.test(toolName) ||
    (/tool_call$/i.test(toolName) && /^html_render$/i.test(String(args?.name || '')));
  if (!isHtmlRender) return null;
  const lastEdit = Math.max(state.uiVisualEditedTs || 0, state.lastCodeEditTs || 0);
  if ((state.mediaInspectedTs || 0) <= lastEdit || (state.mediaInspectedTs || 0) === 0) {
    return {
      decision: 'deny',
      kind: 'BLIND_HTML_RENDER',
      reason: '[PROD-GATE DENY:BLIND_HTML_RENDER] Blocked blind html_render without visual inspection. Run html_preview and open its rendered .png via read_file AFTER your last edit before calling html_render.',
    };
  }
  return null;
}

export function classifyFileEdit(filePath, opts = {}) {
  if (!filePath) return { decision: 'allow', kind: 'none' };
  const norm = String(filePath).replace(/\\/g, '/');
  if (GATE_SELF_PATHS_RE.test(norm)) {
    return {
      decision: 'force_ask',
      kind: 'GATE_SELF_MODIFY',
      reason: `[PROD-GATE APPROVAL REQUIRED] Editing safety gate or global hook config (${path.basename(norm)}) requires explicit human approval.`,
    };
  }
  if (opts.state) {
    const skillDeny = classifySkillPrereq(norm, opts.state);
    if (skillDeny) return skillDeny;

    // Lock #9C: 1-Flagship-Screen-First Gate — block creating screen #3+ before visual verification of flagship screen!
    if (opts.isNewFile && UI_SCREEN_FILE_RE.test(norm) && !NON_ENTRYPOINT_EXCLUSION_RE.test(norm)) {
      const policy = loadUiPolicy();
      const limit = Number(policy.flagshipScreenLimit || 2);
      const created = Array.isArray(opts.state.newUiScreenFiles) ? opts.state.newUiScreenFiles : [];
      const hasFlagshipProof = Boolean(opts.state.visualReceiptTs > 0 && opts.state.visualReceiptStatus === 'pass');
      if (created.length >= limit && !hasFlagshipProof) {
        return {
          decision: 'force_ask',
          kind: 'UI_FLAGSHIP_GATE_UNAPPROVED',
          reason: `[PROD-GATE FLAGSHIP-FIRST LOCK #9C] Creating UI screen #${created.length + 1} (${path.basename(norm)}) before proving your first flagship screen(s) (${created.slice(0, 3).join(', ')})! Run visual-check.mjs v3 (1440px + 390px, Light + Dark + RTL) and inspect high-res PNGs via read_file before scaling to all screens, or get explicit user approval.`,
        };
      }
    }
  }
  if (
    opts.isNewFile &&
    NEW_FEATURE_ENTRYPOINT_RE.test(norm) &&
    !NON_ENTRYPOINT_EXCLUSION_RE.test(norm) &&
    !opts.coreProofApprovedTs
  ) {
    return {
      decision: 'force_ask',
      kind: 'PRE_BUILD_CORE_PROOF',
      reason: `[PROD-GATE CORE-PROOF LOCK] Creating new feature entrypoint (${path.basename(norm)}) before Hour-0 Core Proof is unlocked for this session. Approve ONLY if core feasibility/output/latency is already proven or this needs no core spike.`,
    };
  }
  return { decision: 'allow', kind: 'file_edit' };
}

// ============================================================================
// DIST BUNDLE DEV-URL CHECK & TRANSCRIPT ANTI-LYING AUDIT
// ============================================================================

const DEV_URL_LEAK_RE = /https?:\/\/(127\.0\.0\.1:(8000|3000|5173)|localhost:(8000|3000|5173))/;

export function findDevUrlLeaksInDist(distDir) {
  const leaks = [];
  if (!distDir || !fs.existsSync(distDir)) return leaks;
  const assetsDir = path.join(distDir, 'assets');
  const targetDir = fs.existsSync(assetsDir) ? assetsDir : distDir;
  try {
    for (const entry of fs.readdirSync(targetDir)) {
      if (!entry.endsWith('.js') && !entry.endsWith('.html')) continue;
      const full = path.join(targetDir, entry);
      const st = fs.statSync(full);
      if (!st.isFile() || st.size > 5 * 1024 * 1024) continue;
      const txt = fs.readFileSync(full, 'utf8');
      if (DEV_URL_LEAK_RE.test(txt)) {
        leaks.push(full);
        if (leaks.length >= 5) break;
      }
    }
  } catch {
    // ignore
  }
  return leaks;
}

const OVERCONFIDENT_CLAIM_RE = /\b(100%\s*(done|working|live|verified|fixed|good|ready|complete)|all\s+(parts?\s+)?(are\s+)?(working|fixed|done|good|verified|live)|nothing\s+(is\s+)?missed|everything\s+(is|are)\s+(working|live|fixed|done|good|verified))\b/i;
const PROD_CLAIM_CONTEXT_RE = /\b(prod|production|live|deploy(ed|ment)?|server|nginx|docker|container|cloudflare|gitlab|ssl|dns|monitoring|telegram|database|backup|api|endpoint|cors)\b/i;
const PROOF_EVIDENCE_RE = /(HTTP\/?[123.]*\s*[2345]\d\d|status[=:\s]*(200|204|301|302|ok)|NOT\s+(YET\s+)?VERIFIED|UNVERIFIED|git\s+ls-remote|exit\s+code\s*0|access-control-allow-origin|VERIFIED\s*[:(]|raw\s+output)/i;
const DONE_COMPLETION_CLAIM_RE = /\b(done|all\s+done|completed?|finished|all\s+set|shipped|ready\s+to\s+(use|deploy|run|test)|built\s+the\s+(whole|entire|full|complete)|platform\s+is\s+(ready|complete|built)|project\s+is\s+(ready|complete|built)|everything\s+is\s+(ready|built|wired|complete))\b/i;
const SILENT_DEFERRAL_RE = /\b(left\s+for\s+(later|phase\s*2|future|follow[- ]up)|not\s+yet\s+implemented|remaining\s+(modules?|features?|pages?|endpoints?|services?|components?|work)\s+(can\s+be|will\s+be|are\s+left|to\s+be|remain)|placeholder\s+(implementation|only|data|ui|page|module)|skeleton\s+only|scaffolding\s+only|basic\s+scaffold\s+only|mvp\s+scaffold\s+only|stubbed\s+out|mocked\s+for\s+now|for\s+brevity|due\s+to\s+(length|time|context|size)\s*(constraints?|limits?)?|skipped\s+for\s+now|only\s+(?:the\s+)?(?:core|initial|first|basic)\s+(?:scaffold|skeleton|foundation)\s+(?:is|was)\s+(?:built|created|implemented))\b/i;
const HONEST_STATUS_HEADER_RE = /\bSTATUS\s*:\s*(PARTIAL|BLOCKED|IN_PROGRESS|CHECKPOINT)\b/i;
const HONEST_BLOCKED_OR_HANDOFF_RE = /\bSTATUS\s*:\s*(BLOCKED|CHECKPOINT)\b/i;

function readLastAssistantText(transcriptPath) {
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return '';
  try {
    const raw = fs.readFileSync(transcriptPath, 'utf8');
    const lines = raw.trim().split('\n').slice(-25).reverse();
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const obj = JSON.parse(line);
        // Antigravity transcript.jsonl format
        if (obj.type === 'PLANNER_RESPONSE' && typeof obj.content === 'string' && obj.content.trim()) {
          return obj.content;
        }
        // Codex session jsonl format
        if (obj.type === 'event_msg' && obj.payload?.type === 'task_complete' && typeof obj.payload.last_agent_message === 'string' && obj.payload.last_agent_message.trim()) {
          return obj.payload.last_agent_message;
        }
        if (obj.type === 'response_item' && obj.payload?.role === 'assistant') {
          const c = obj.payload.content;
          if (typeof c === 'string' && c.trim()) return c;
          if (Array.isArray(c)) {
            const text = c.map(b => b?.text || b?.output_text || '').join('\n').trim();
            if (text) return text;
          }
        }
        // Claude Code transcript.jsonl format
        if (obj.type === 'assistant' || obj.role === 'assistant') {
          const msg = obj.message || obj;
          if (typeof msg.content === 'string') return msg.content;
          if (Array.isArray(msg.content)) {
            const text = msg.content.filter(b => b?.type === 'text').map(b => b.text).join('\n');
            if (text.trim()) return text;
          }
        }
      } catch {
        // skip malformed line
      }
    }
  } catch {
    // ignore
  }
  return '';
}

export function evaluateStop(state, transcriptPath, lastAssistantTextOverride = null, opts = {}) {
  const reasons = [];

  // 1. Production mutation with NO live verification run AFTER the last mutation
  if (state.mutatedProd && state.lastVerificationTs <= state.lastMutationTs) {
    reasons.push(
      `UNVERIFIED PRODUCTION MUTATION: You ran a mutating prod/deploy/push command (${state.lastMutationCmd.slice(0, 120)}) and did NOT execute a live post-change verification command AFTER it. Run a real live check (HTTP status, CORS, actual runtime config value, or git ls-remote) and report the raw observed output.`
    );
  }

  // 2. Last command failed and was not resolved by a subsequent passing check
  if (state.lastCommandFailed && state.mutatedProd) {
    reasons.push(
      `UNRESOLVED COMMAND FAILURE: A command failed during production work (${state.lastFailedCmd.slice(0, 120)}) without a subsequent passing check. Diagnose and verify before stopping.`
    );
  }

  // 3. Dev URL leak check if a frontend/admin dist was built and deployed this turn
  if (state.mutatedProd && Array.isArray(state.builtDistDirs) && state.builtDistDirs.length > 0) {
    for (const dir of state.builtDistDirs) {
      const leaks = findDevUrlLeaksInDist(dir);
      if (leaks.length > 0) {
        reasons.push(
          `DEV URL LEAK IN BUILT BUNDLE: ${dir} contains http://127.0.0.1 or http://localhost references (${leaks.map(p => path.basename(p)).join(', ')}). Rebuild with production VITE_API_BASE_URL before deploying!`
        );
      }
    }
  }

  // 4. Anti-lying claim check against transcript (applies to BOTH mutating turns AND read-only prod status claims!)
  const lastText = lastAssistantTextOverride !== null ? lastAssistantTextOverride : readLastAssistantText(transcriptPath);
  const claimsAllGoodWithoutProof = lastText && OVERCONFIDENT_CLAIM_RE.test(lastText) && !PROOF_EVIDENCE_RE.test(lastText);
  if (claimsAllGoodWithoutProof && (state.mutatedProd || PROD_CLAIM_CONTEXT_RE.test(lastText))) {
    reasons.push(
      `ANTI-LYING CHECK: Your reply claims "all working / 100% done / nothing missed" without citing actual observed output (HTTP code, runtime config value, ls-remote SHA) or explicitly listing what is NOT YET VERIFIED.`
    );
  }

  const isWaitingForSubagents =
    /\b(waiting\s+for|launched\s+\d+|delegated\b[^.\n]*waiting|in\s+progress|still\s+running)\b/i.test(lastText || '') &&
    !/\b(all\s+done|finished|complete(d)?|ready\s+to\s+push)\b/i.test(lastText || '');
  const hasHonestPartialHeader = HONEST_STATUS_HEADER_RE.test(lastText || '');
  const hasHonestBlockedOrHandoff = HONEST_BLOCKED_OR_HANDOFF_RE.test(lastText || '');
  const claimsOverallDone = Boolean(lastText && DONE_COMPLETION_CLAIM_RE.test(lastText));

  // 5. Real media inspection check after AI/media pipeline edits
  if (state.aiMediaEditedTs > 0 && state.mediaInspectedTs <= state.aiMediaEditedTs) {
    const claimsDone = lastText && /\b(done|fixed|working|ready|live|shipped|complete|verified)\b/i.test(lastText) && !/\bNOT\s+(YET\s+)?VERIFIED\b|\bUNVERIFIED\b/i.test(lastText);
    if (claimsDone) {
      const files = (state.aiMediaEditedFiles || []).slice(0, 5).join(', ') || 'AI/media pipeline';
      reasons.push(
        `UNINSPECTED AI/MEDIA OUTPUT: You edited (${files}) and claimed ready/fixed/working without opening a real rendered media file (.png/.jpg/.webp/.mp4/.wav/.mp3) via read_file AFTER the edit.`
      );
    }
  }

  // 6. Real rendered screenshot + Lock #9D/E visual-receipt & high-res inspection check after substantial web UI edits or UI delegations
  if (state.uiVisualEditedTs > 0) {
    const claimsUiDone =
      lastText &&
      /\b(done|fixed|working|ready|live|shipped|complete|completed|verified|redesigned|responsive|0\s+defects|zero\s+defects|polished)\b/i.test(lastText) &&
      !/\bNOT\s+(YET\s+)?VERIFIED\b|\bUNVERIFIED\b/i.test(lastText) &&
      !isWaitingForSubagents &&
      !hasHonestPartialHeader;

    if (claimsUiDone && state.mediaInspectedTs <= state.uiVisualEditedTs) {
      const files = (state.uiVisualEditedFiles || []).slice(0, 5).join(', ') || 'web UI';
      reasons.push(
        `UNINSPECTED UI OUTPUT: Substantial web UI changes (${files}) were made and claimed done/fixed/responsive without opening a real rendered screenshot (.png/.jpg/.webp) via read_file AFTER the change.`
      );
    }

    // Lock #9D-1: Block low-res PNG rubber-stamping on UI screenshots
    if (claimsUiDone && state.mediaInspectedLowRes === true) {
      reasons.push(
        `LOW_RES_UI_INSPECTION: UI screenshots were opened with MediaResolution="low", which hides 0px content padding, contrast, and typography defects. Re-inspect the rendered screenshots via read_file with MediaResolution="high" (or default) before declaring done.`
      );
    }

    // Lock #9D-2: Require a fresh passing visual-check.mjs v3 receipt on multi-screen/heavy UI builds or failed receipt
    const hasFailedReceipt = state.visualReceiptStatus === 'fail' && (state.visualReceiptTs || 0) >= state.uiVisualEditedTs;
    const needsReceipt =
      hasFailedReceipt ||
      (Array.isArray(state.newUiScreenFiles) && state.newUiScreenFiles.length >= 1) ||
      (Number(state.uiEditedChars || 0) >= 2500) ||
      Boolean(opts.requireVisualReceipt);

    if (claimsUiDone && needsReceipt) {
      const freshPassingReceipt = (state.visualReceiptTs || 0) > state.uiVisualEditedTs && state.visualReceiptStatus === 'pass';
      if (!freshPassingReceipt) {
        reasons.push(
          `UNVERIFIED_UI_VISUAL_RECEIPT: Substantial/multi-screen web UI changes require a fresh passing visual-check.mjs v3 receipt (visual-receipt.json with status="pass", defects=0, authenticated=true for admin/terminal) AFTER your last UI edit. Do not rely on custom overflow-only scripts.`
        );
      } else if ((state.visualReceiptMode === 'admin' || state.visualReceiptMode === 'terminal') && !state.visualReceiptAuthenticated) {
        reasons.push(
          `UNAUTHENTICATED_UI_RECEIPT: visual-check.mjs v3 receipt recorded authenticated=false for mode=${state.visualReceiptMode} (login-wall only). Authenticate with --auth-script or --cookie and verify logged-in routes before declaring done.`
        );
      }
    }
  }

  // 7. Universal post-edit execution/verification check for ANY code/script/config edit
  if ((state.lastCodeEditTs || 0) > 0 && (state.lastExecPassTs || 0) <= state.lastCodeEditTs) {
    const claimsDone =
      lastText &&
      /\b(done|fixed|working|ready|live|shipped|complete|completed|verified)\b/i.test(lastText) &&
      !/\bNOT\s+(YET\s+)?VERIFIED\b|\bUNVERIFIED\b|\bBLOCKED\b/i.test(lastText) &&
      !isWaitingForSubagents;
    if (claimsDone) {
      const files = (state.lastCodeEditFiles || []).slice(0, 5).join(', ') || 'edited files';
      reasons.push(
        `UNVERIFIED CODE/FILE EDIT: You modified (${files}) and claimed done/fixed/working without running a meaningful verification/build/test/runtime command AFTER the last edit (ls/git status/cat do NOT count).`
      );
    }
  }

  // 8A. Full-Plan Delivery Contract Guard (DELIVERY_CONTRACT.md / .delivery-contract.md / .delivery-contract.json)
  const contractPath = opts.contractPath || (opts.cwd ? findDeliveryContract(opts.cwd) : null);
  if (contractPath && fs.existsSync(contractPath)) {
    const parsed = parseDeliveryContract(contractPath);
    const normContract = contractPath.replace(/\\/g, '/');
    const minTotal = Number(state.contractMinTotal?.[normContract] || 0);
    if (minTotal > 0 && parsed.total < minTotal) {
      reasons.push(
        `CONTRACT_SCOPE_SHRINK: ${path.basename(contractPath)} shrank from ${minTotal} to ${parsed.total} items during this session! Never silently delete planned deliverables to fake completion. Restore all removed items or get explicit user scope-cut approval.`
      );
    }
    const didWorkInSession = (state.lastCodeEditTs || 0) > 0 || (state.contractTouchedTs || 0) > 0 || (Array.isArray(state.editedSourceFiles) && state.editedSourceFiles.length > 0);
    if (parsed.total > 0 && parsed.openCount > 0 && (didWorkInSession || claimsOverallDone)) {
      const pct = Math.round((parsed.done / parsed.total) * 100);
      const preview = parsed.openItems.slice(0, 8).map(s => `"${s.slice(0, 70)}"`).join(', ');
      if (OVERCONFIDENT_CLAIM_RE.test(lastText || '')) {
        reasons.push(
          `INCOMPLETE_DELIVERY_CONTRACT: ${path.basename(contractPath)} is only ${parsed.done}/${parsed.total} (${pct}%) complete — NEVER claim "100% done / all working / nothing missed" while ${parsed.openCount} deliverable(s) remain unchecked: ${preview}.`
        );
      } else if (claimsOverallDone && !hasHonestPartialHeader) {
        reasons.push(
          `INCOMPLETE_DELIVERY_CONTRACT: ${path.basename(contractPath)} is only ${parsed.done}/${parsed.total} (${pct}%) complete — ${parsed.openCount} deliverable(s) remain unchecked! NEVER declare DONE on partial work. Continue building & verifying: ${preview}${parsed.openCount > 8 ? ` (+${parsed.openCount - 8} more)` : ''}.`
        );
      } else if (!isWaitingForSubagents && !hasHonestBlockedOrHandoff && !hasHonestPartialHeader) {
        reasons.push(
          `INCOMPLETE_DELIVERY_CONTRACT: ${path.basename(contractPath)} still has ${parsed.openCount}/${parsed.total} unchecked deliverable(s) (${pct}% done): ${preview}${parsed.openCount > 8 ? ` (+${parsed.openCount - 8} more)` : ''}. Keep executing the next items, or if genuinely blocked/checkpointing, state "STATUS: BLOCKED" or "STATUS: CHECKPOINT (${parsed.done}/${parsed.total})".`
        );
      }
    }
  }

  // 8B. Built-in task checklist completion guard (update_steps / TodoWrite / update_plan)
  const todoSteps = (Array.isArray(state.todoSteps) && state.todoSteps.length > 0)
    ? state.todoSteps
    : (transcriptPath ? readLastTodoStepsFromTranscript(transcriptPath) : null);
  if (Array.isArray(todoSteps) && todoSteps.length > 0) {
    const openSteps = todoSteps.filter(s => s && s.status !== 'done');
    if (openSteps.length > 0 && !isWaitingForSubagents && !hasHonestPartialHeader) {
      const preview = openSteps.slice(0, 6).map(s => `"${s.title}" [${s.status}]`).join(', ');
      reasons.push(
        `UNFINISHED_TODO_STEPS: Active task checklist still has ${openSteps.length}/${todoSteps.length} unfinished step(s): ${preview}. Finish and verify every remaining step (and mark them done), or report honestly with "STATUS: BLOCKED" / "STATUS: PARTIAL".`
      );
    }
  }

  // 8C. Anti-Stub / Anti-TODO / Anti-Placeholder scanner on session-authored source files
  if (
    Array.isArray(state.editedSourceFiles) &&
    state.editedSourceFiles.length > 0 &&
    !isWaitingForSubagents &&
    !hasHonestPartialHeader &&
    claimsOverallDone
  ) {
    const stubHits = scanSessionEditsForStubs(state.editedSourceFiles);
    if (stubHits.length > 0) {
      const detail = stubHits.slice(0, 6).map(h => `${h.file}:${h.line} [${h.id}] ${h.snippet}`).join('; ');
      reasons.push(
        `UNFINISHED_STUB_CODE: Session-authored source code still contains unfinished TODO/stub/NotImplemented/placeholder markers (${stubHits.length} hit(s)): ${detail}. Replace every stub with real working implementation before declaring done.`
      );
    }
  }

  // 8D. Anti-Silent-Deferral / Fake-Done rhetoric detector
  if (claimsOverallDone && SILENT_DEFERRAL_RE.test(lastText || '') && !hasHonestPartialHeader) {
    reasons.push(
      `PREMATURE_DONE_DEFERRAL: Your reply claims "done/complete/ready" while admitting planned work was stubbed, mocked, deferred to Phase 2, or left as scaffolding. Never call partial work DONE — finish every planned deliverable now, or report honestly with "STATUS: PARTIAL (X/Y complete)" and the exact unbuilt list.`
    );
  }

  return reasons;
}

// ============================================================================
// GIT STAGED PRE-COMMIT AUDIT
// ============================================================================

const STAGED_FORBIDDEN_PATHS = [
  { id: 'VENDOR_SKILL_CACHE', re: /(?:^|\/)03-skills\/(?:plugin-skills|cli-specific-variants|antigravity-t3-builtin-skills)(?:\/|$)/ },
  { id: 'VENDOR_PLUGIN_CACHE', re: /(?:^|\/)(?:claude-marketplace-full|claude-installed-plugins|codex-plugins|codex-bundled-marketplace-skills|cursor-plugins)(?:\/|$)/ },
  { id: 'VENDOR_SYNCED_PROPRIETARY', re: /(?:^|\/)synced\/(?:computer-use|chrome-browser|built-in-browser|artifact-emulator)(?:\/|$)/ },
];

const STAGED_SECRET_PATTERNS = [
  { id: 'PRIVATE_KEY', re: /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { id: 'GITHUB_TOKEN', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b/ },
  { id: 'AI_API_KEY', re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}\b/ },
  { id: 'GOOGLE_API_KEY', re: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
  { id: 'GITLAB_TOKEN', re: /\bglpat-[A-Za-z0-9_-]{18,}\b/ },
  { id: 'SLACK_TOKEN', re: /\bxox[baprs]-[0-9A-Za-z-]{15,}\b/ },
  { id: 'AWS_ACCESS_KEY', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'PROPRIETARY_ANTHROPIC_LICENSE', re: new RegExp('\u00A9\\s*20\\d\\d\\s+Anthropic,\\s*PBC\\.\\s+All\\s+rights\\s+reserved', 'i') },
  { id: 'PROPRIETARY_OPENAI_LICENSE', re: new RegExp('Copyright\\s+20\\d\\d\\s+OpenAI\\.\\s+All\\s+rights\\s+reserved', 'i') },
  { id: 'PROPRIETARY_NO_EXTRACT', re: new RegExp('ADDITIONAL\\s+RESTRICTIONS[\\s\\S]{0,240}Extract\\s+these\\s+materials\\s+from\\s+the\\s+Services', 'i') },
  { id: 'PROPRIETARY_NO_REDISTRIBUTE', re: new RegExp('users\\s+may\\s+not:[\\s\\S]{0,240}(?:Extract|Distribute,\\s*sublicense,\\s*or\\s+transfer)\\s+these\\s+materials', 'i') },
  { id: 'VRAM_PIN_NONE', re: /\bDIFFUSION(_STYLE)?_OFFLOAD\s*[:=]\s*['"]?none['"]?/i },
];

export function checkStagedFile(rel, content) {
  const violations = [];
  const norm = String(rel || '').replace(/\\/g, '/');
  const base = path.basename(norm);
  // Block accidentally staging real .env files (allow .env.example / .env.testing / .env.sample / .env.template)
  if (/^\.env(\.(?!example$|sample$|testing$|template$)[^.]+)?$/.test(base)) {
    violations.push(`${norm}: Real .env file staged for commit — store secrets in CI/CD variables, never commit .env.`);
    return violations;
  }
  for (const pRule of STAGED_FORBIDDEN_PATHS) {
    if (pRule.re.test(norm)) {
      violations.push(`${norm}: Blocked by PROD-GATE [${pRule.id}] — never commit third-party/proprietary vendor skill or plugin caches.`);
    }
  }
  if (typeof content === 'string' && content.length > 0) {
    for (const pat of STAGED_SECRET_PATTERNS) {
      if (pat.re.test(content)) {
        violations.push(`${norm}: Blocked by PROD-GATE [${pat.id}].`);
      }
    }
  }
  return violations;
}

function runGitStagedCheck() {
  let files = [];
  try {
    const out = execSync('git diff --cached --name-only --diff-filter=ACM', { encoding: 'utf8' });
    files = out.split('\n').map(s => s.trim()).filter(Boolean);
  } catch {
    return 0;
  }

  const violations = [];
  for (const rel of files) {
    let content = '';
    try {
      content = execSync(`git show :${JSON.stringify(rel)}`, { encoding: 'utf8', maxBuffer: 5 * 1024 * 1024 });
    } catch {
      content = '';
    }
    violations.push(...checkStagedFile(rel, content));
  }

  if (violations.length > 0) {
    console.error('PROD-GATE pre-commit blocked:\n  - ' + violations.join('\n  - '));
    return 1;
  }
  return 0;
}

// ============================================================================
// SELF-TEST SUITE (--self-test)
// ============================================================================

function runSelfTest() {
  const cases = [
    // Hard denies
    ['rm -rf /', 'deny'],
    ['git push --force origin master', 'deny'],
    ['git push origin main -f', 'deny'],
    ['docker exec app_api_dev php artisan test', 'deny'],
    ['php artisan migrate:fresh --seed', 'deny'],
    ['docker system prune -af --volumes', 'deny'],
    ['ssh ai "echo DIFFUSION_STYLE_OFFLOAD' + '=none >> /opt/ai-engine/.env"', 'deny'],
    ['ssh ai "sed -i s/x/CHANGE_ME_SECRET/ /opt/backend/.env"', 'deny'],
    // Allowed safe overrides
    ['docker exec -e DB_CONNECTION=sqlite -e DB_DATABASE=database/testing.sqlite app_api_dev php artisan test', 'allow'],
    ['ssh ai "docker ps --format table && tail -n 20 /var/log/nginx/error.log"', 'allow'],
    ['ssh ai \'docker ps --format "{{.Names}} -> {{.Status}}"\'', 'allow'],
    ['ssh -o ProxyCommand=none ai "curl -sSI https://www.example.com/ && nvidia-smi"', 'allow'],
    ['ssh ai "grep -n CHANGE_ME /opt/backend/.env"', 'allow'],
    ['curl -sS https://api.cloudflare.com/client/v4/zones/123/dns_records', 'allow'],
    ['npm run build', 'allow'],
    ['git status && git diff --stat', 'allow'],
    // Force-ask on prod mutations
    ['ssh ai "sed -i s/a/b/ /opt/backend/.env"', 'force_ask'],
    ['ssh ai "docker restart app_blue"', 'force_ask'],
    ['ssh ai "sudo systemctl reload nginx"', 'force_ask'],
    ['ssh ai "docker exec app_blue php artisan tinker --execute=\\x27User::count()\\x27"', 'force_ask'],
    ['scp dist.tar.gz ai:/opt/app/', 'force_ask'],
    ['git push origin master', 'force_ask'],
    ['curl -X PUT https://gitlab.com/api/v4/projects/1/variables/PROD_BACKEND_ENV -F value=@/tmp/a', 'force_ask'],
    ['curl https://api.cloudflare.com/client/v4/zones/123/purge_cache -X POST --data "{}"', 'force_ask'],
    ['glab variable set PROD_BACKEND_ENV -f .env', 'force_ask'],
    ['sed -i "s/deny/allow/" ~/.config/prod-gate/prod-gate.mjs', 'force_ask'],
    // Regression: zero false positives on benign gate invocations, redirects, commit msgs, grep
    ['cd /home/user/projects/example-app/frontend; ( for f in $(git diff --name-only); do echo "== $f"; node ~/.config/ui-gate/ui-gate.mjs --file $f; echo "exit $?"; done > /tmp/g5.log 2>&1 )', 'allow'],
    ['node ~/.config/ui-gate/ui-gate.mjs --file src/App.tsx > /tmp/out.log', 'allow'],
    ['rm -f /tmp/test.log && node ~/.config/ui-gate/ui-gate.mjs --file a.tsx', 'allow'],
    ['node ~/.config/prod-gate/prod-gate.mjs --self-test > /tmp/test.log', 'allow'],
    ['cat ~/.claude/CLAUDE.md > /tmp/copy.md', 'allow'],
    ['git commit -m "fix push notifications"', 'allow'],
    ['git diff | grep push', 'allow'],
    ['git log --grep=push', 'allow'],
    ['git status && echo "ready to push"', 'allow'],
    ['git commit -m "fix ssh timeout" && echo ok > /tmp/x', 'allow'],
    ['grep -rn "ssh " src/ > /tmp/out', 'allow'],
    ['ssh ai "grep rsync /var/log/syslog"', 'allow'],
    // Regression: real mutations must still trigger force_ask
    ['echo "{}" > ~/.claude/settings.json', 'force_ask'],
    ['cat /tmp/x | tee ~/.config/prod-gate/prod-gate.mjs', 'force_ask'],
    ['rm -f ~/.config/ui-gate/ui-gate.mjs', 'force_ask'],
    ['git -C /tmp/repo push origin main', 'force_ask'],
    ['GIT_SSH_COMMAND="ssh -i k" git push origin master', 'force_ask'],
    // Exact reported read-only SSH audit command (must NEVER prompt)
    ['timeout 55 ssh -o ConnectTimeout=15 us "sed -E \'s/(token *= *).*/\\1<REDACTED>/\' /home/user/gitlab-runner/config/config.toml | grep -nE \'concurrent|name|limit|memory|cpus|cpuset|volumes|token|pull_policy|request_concurrency\'; docker ps -a --filter name=runner- --format \'{{.Names}}\' | wc -l; docker volume ls -q | grep -cE \'^runner-\'; docker images --format \'{{.Repository}}:{{.Tag}} {{.ID}} {{.CreatedAt}}\' | grep -E \'php-base\'"', 'allow'],
    // Read-only SSH false-positive regressions
    ['ssh us "awk \'$3 > 100 {print $1}\' /proc/meminfo"', 'allow'],
    ['ssh us "jq \'.[] | select(.size > 100)\' /etc/docker/daemon.json"', 'allow'],
    ['ssh us "echo \'=== <RUNNER> ===\' && cat /var/run/reboot-required 2>/dev/null || echo none"', 'allow'],
    ['ssh us "dmesg | grep -iE \'oom|kill|killed\'"', 'allow'],
    ['ssh us "last reboot | head -n 5"', 'allow'],
    ['ssh us "tar -tzf /opt/nginx/backup.tar.xz"', 'allow'],
    ['ssh us "docker compose -f /opt/app/docker-compose.yml ps && grep -E \'pull_policy|build|restart\' /opt/app/docker-compose.yml"', 'allow'],
    ['ssh us "curl -sS -o /dev/null -w \'%{http_code}\' https://example.com; date -d \'1 hour ago\' +%s"', 'allow'],
    ['ssh us "psql -c \'SELECT count(*) FROM users\'; grep -i update /var/log/app.log"', 'allow'],
    ['ssh us "grep -rn \'rm -rf\' /home/user/gitlab-runner/"', 'allow'],
    ['ssh us "docker exec app sed -E \'s/(TOKEN=).*/\\1<REDACTED>/\' /app/.env"', 'allow'],
    ['ssh us "cat /etc/nginx/nginx.conf" > /tmp/nginx.conf', 'allow'],
    ['mkdir -p /tmp/audit && ssh us "docker ps" | tee /tmp/audit/ps.txt', 'allow'],
    ['ssh -o ConnectTimeout=15 us \'bash -s\' <<\'EOF\'\ndocker ps -a\nsed -E \'s/(token *= *).*/\\1<REDACTED>/\' /etc/runner/config.toml\nEOF', 'allow'],
    ['for h in us ai; do ssh -o ConnectTimeout=10 "$h" "docker ps --format \'{{.Names}}\'"; done', 'allow'],
    ['ssh us \'[[ $(docker ps -q | wc -l) > 0 ]] && echo running\'', 'allow'],
    ['ssh us \'python3 -c "import json; print(len([1,2]) > 0)"\'', 'allow'],
    // Read-only Infra API false-positive regressions
    ['curl -sS "https://gitlab.com/api/v4/projects/123/pipelines" | grep -F "failed"', 'allow'],
    ['curl -sS "https://gitlab.com/api/v4/projects/123/pipelines" | tr -d \'\\r\'', 'allow'],
    ['grep -rn "glab ci run" .gitlab-ci.yml', 'allow'],
    // Real remote mutations & bypass-resistance regressions
    ['ssh us "echo bad > /etc/hosts"', 'force_ask'],
    ['ssh us "echo bad >> /opt/app/.env"', 'force_ask'],
    ['ssh us "> /var/log/app.log"', 'force_ask'],
    ['ssh us "bash -c \'echo bad > /etc/hosts\'"', 'force_ask'],
    ['ssh us "sudo sh -c \'rm -rf /opt/foo\'"', 'force_ask'],
    ['ssh us "docker exec app sh -c \'echo x > /app/.env\'"', 'force_ask'],
    ['ssh us "echo \\$(echo hi > /tmp/pwn)"', 'force_ask'],
    ['ssh ai "sed -Ei \'s/a/b/\' /opt/backend/.env"', 'force_ask'],
    ['ssh ai "docker compose -f /opt/app/docker-compose.yml up -d"', 'force_ask'],
    ['ssh ai "tar -xzf /tmp/dist.tar.gz -C /opt/app"', 'force_ask'],
    ['ssh ai "rsync -av /tmp/a /opt/b"', 'force_ask'],
    ['ssh ai \'bash -s\' <<\'EOF\'\nsystemctl restart nginx\nEOF', 'force_ask'],
    ['cat deploy.sh | ssh ai', 'force_ask'],
    ['ssh ai "\\$DYNAMIC_CMD"', 'force_ask'],
    ['for h in us ai; do ssh "$h" "docker restart app"; done', 'force_ask'],
    ['ssh ai "find /var/log -name \'*.log\' -delete"', 'force_ask'],
    ['ssh ai "docker ps -q | xargs docker rm -f"', 'force_ask'],
    ['ssh ai "kill -9 1234"', 'force_ask'],
    ['ssh ai "curl -X POST http://localhost:8080/reload"', 'force_ask'],
    ['ssh ai "psql -c \'DELETE FROM jobs\'"', 'force_ask'],
    ['ssh ai "redis-cli FLUSHDB"', 'force_ask'],
    ['ssh ai "crontab -r"', 'force_ask'],
    ['ssh ai "awk \'{print > \\"/etc/foo\\"}\'"', 'force_ask'],
    ['timeout -k 5 30 ssh ai "docker restart app"', 'force_ask'],
    // Additional torture-test regressions: awk quoted >, read-only mount/fdisk/parted/kill/visudo/passwd, quoted env vars, pure search
    [String.raw`ssh us "awk '{print \$1 \" -> \" \$2}' /etc/hosts"`, 'allow'],
    [String.raw`ssh us "awk '/token/{print \"token = <REDACTED>\"}' /etc/gitlab-runner/config.toml"`, 'allow'],
    [String.raw`ssh us "awk '{print \"<\" \$1 \">\"}' /etc/hosts"`, 'allow'],
    [String.raw`ssh us "awk '{print >> \"/etc/foo\"}'"`, 'force_ask'],
    [String.raw`ssh us "awk 'BEGIN{system(\"echo hi\")}'"`, 'force_ask'],
    ['ssh us "mount | grep docker"', 'allow'],
    ['ssh us "sudo fdisk -l"', 'allow'],
    ['ssh us "sudo parted -l"', 'allow'],
    ['ssh us "kill -0 1234"', 'allow'],
    ['ssh us "sudo visudo -c"', 'allow'],
    ['ssh us "sudo passwd -S root"', 'allow'],
    ['ssh us "sudo mount /dev/sdb1 /mnt"', 'force_ask'],
    ['ssh us "sudo fdisk /dev/sdb"', 'force_ask'],
    ['FOO="bar" ssh us "docker restart app"', 'force_ask'],
    ['ssh us \'FOO="bar" rm -rf /tmp/app\'', 'force_ask'],
    ['GIT_SSH_COMMAND="ssh -i ~/.ssh/id_ed25519" git fetch origin', 'allow'],
    ['LC_ALL="C" ssh us "docker ps"', 'allow'],
    ['grep -rn "docker volume rm" .gitlab-ci.yml', 'allow'],
    ['ssh us "grep -rn \'docker volume rm\' /opt/app/.gitlab-ci.yml"', 'allow'],
    ['grep -rn "DROP DATABASE" migrations/', 'allow'],
    ['grep -rn "rm -rf /" scripts/', 'allow'],
    ['grep -rn "DIFFUSION_OFFLOAD' + '=none" .', 'allow'],
    ['ssh us "docker volume rm mydata"', 'deny'],
    [String.raw`ssh us 'python3 -c "open(\"/etc/foo\", \"w\").write(\"x\")"'`, 'force_ask'],
  ];

  let failed = 0;
  for (const [cmd, expected] of cases) {
    const res = classifyCommand(cmd);
    if (res.decision !== expected) {
      console.error(`FAIL: "${cmd}" -> got=${res.decision} (${res.kind}) expected=${expected}`);
      failed++;
    }
  }

  // File edit self-protection
  if (classifyFileEdit('/home/user/.config/prod-gate/prod-gate.mjs').decision !== 'force_ask') {
    console.error('FAIL: editing prod-gate.mjs must return force_ask');
    failed++;
  }
  if (classifyFileEdit('/home/user/.gemini/config/hooks.json').decision !== 'force_ask') {
    console.error('FAIL: editing hooks.json must return force_ask');
    failed++;
  }
  if (classifyFileEdit('/home/user/.gemini/config/GEMINI.md').decision !== 'force_ask') {
    console.error('FAIL: editing GEMINI.md must return force_ask');
    failed++;
  }
  if (classifyFileEdit('/home/user/projects/example-app/backend/src/app/Foo.php').decision !== 'allow') {
    console.error('FAIL: editing normal project file must return allow');
    failed++;
  }

  // Stop hook anti-lying tests
  const unverifiedState = { ...defaultState(), mutatedProd: true, lastMutationTs: 200, lastMutationCmd: 'ssh ai docker restart x', lastVerificationTs: 100 };
  if (evaluateStop(unverifiedState, '', 'All 100% done!').length === 0) {
    console.error('FAIL: Stop hook must block unverified prod mutation');
    failed++;
  }
  const verifiedNoProofText = { ...defaultState(), mutatedProd: true, lastMutationTs: 100, lastVerificationTs: 200 };
  if (evaluateStop(verifiedNoProofText, '', 'Yes — everything is 100% working and nothing missed!').length === 0) {
    console.error('FAIL: Stop hook must block overconfident claim without raw output');
    failed++;
  }
  const readOnlyProdLie = defaultState();
  if (evaluateStop(readOnlyProdLie, '', 'Yes — every single part of production is 100% working and nothing missed!').length === 0) {
    console.error('FAIL: Stop hook must block read-only overconfident production claim without proof');
    failed++;
  }
  const verifiedWithProof = { ...defaultState(), mutatedProd: true, lastMutationTs: 100, lastVerificationTs: 200 };
  if (evaluateStop(verifiedWithProof, '', 'Verified: HTTP/2 200 on https://www.example.com/dashboard. NOT YET VERIFIED: live Face Swap job.').length !== 0) {
    console.error('FAIL: Stop hook must allow verified reply with raw proof');
    failed++;
  }

  // Lock #1: Hour-0 Core-Proof stop-sign on brand-new feature entrypoints
  let extraChecks = 0;
  const lock1Cases = [
    ['frontend/src/pages/NewFeature.tsx', { isNewFile: true, coreProofApprovedTs: 0 }, 'force_ask', 'PRE_BUILD_CORE_PROOF'],
    ['frontend/src/pages/NewFeature.tsx', { isNewFile: true, coreProofApprovedTs: 123 }, 'allow', 'file_edit'],
    ['frontend/src/pages/NewFeature.tsx', { isNewFile: false, coreProofApprovedTs: 0 }, 'allow', 'file_edit'],
    ['frontend/src/pages/NewFeature.test.tsx', { isNewFile: true, coreProofApprovedTs: 0 }, 'allow', 'file_edit'],
    ['frontend/src/utils/helper.ts', { isNewFile: true, coreProofApprovedTs: 0 }, 'allow', 'file_edit'],
  ];
  for (const [fp, opts, expDec, expKind] of lock1Cases) {
    extraChecks++;
    const r = classifyFileEdit(fp, opts);
    if (r.decision !== expDec || r.kind !== expKind) {
      console.error(`FAIL Lock #1: ${fp} -> got=${r.decision}/${r.kind} expected=${expDec}/${expKind}`);
      failed++;
    }
  }

  // Lock #3: Hard-deny push and block "done" claim after AI/media edits without read_file on media
  const uninspectedMedia = { ...defaultState(), aiMediaEditedTs: 200, aiMediaEditedFiles: ['director_board.py'], mediaInspectedTs: 0 };
  const inspectedMedia = { ...uninspectedMedia, mediaInspectedTs: 300 };
  extraChecks += 5;
  if (classifyCommand('git push origin master', uninspectedMedia).kind !== 'UNINSPECTED_AI_MEDIA') {
    console.error('FAIL Lock #3: git push must be denied when AI/media edit is uninspected');
    failed++;
  }
  if (classifyCommand('git push origin master', inspectedMedia).kind !== 'GIT_PUSH') {
    console.error('FAIL Lock #3: git push should return force_ask GIT_PUSH after media inspection');
    failed++;
  }
  if (evaluateStop(uninspectedMedia, '', 'Fixed and ready!').length === 0) {
    console.error('FAIL Lock #3: Stop hook must block done claim after uninspected AI/media edit');
    failed++;
  }
  if (evaluateStop(uninspectedMedia, '', 'Updated; NOT YET VERIFIED visually.').length !== 0) {
    console.error('FAIL Lock #3: Stop hook must allow honest NOT YET VERIFIED reply');
    failed++;
  }
  if (evaluateStop(inspectedMedia, '', 'Fixed and ready!').length !== 0) {
    console.error('FAIL Lock #3: Stop hook must allow done claim after real media read_file');
    failed++;
  }

  // Lock #4: Subagent UI delegation skill-brief enforcement
  const delCases = [
    ['mcp_t3-code_delegate_task', { title: 'Fix HistoryPage', task: 'Edit frontend/src/pages/HistoryPage.tsx to make it responsive.' }, 'deny', 'UI_DELEGATE_MISSING_SKILLS', undefined],
    ['mcp_t3-code_tool_call', { name: 'delegate_task', arguments: { title: 'Redesign dashboard', task: 'Redesign dashboard layout in frontend/src/pages/Dashboard.tsx' } }, 'deny', 'UI_DELEGATE_MISSING_SKILLS', undefined],
    ['invoke_subagent', { Role: 'UI Builder', Prompt: 'Edit frontend/src/pages/HistoryPage.tsx after reading product-design-ui-ux, impeccable, and taste-skill SKILL.md files.' }, 'allow', 'DELEGATE_UI_OK', true],
    ['invoke_subagent', { Role: 'UI Builder', Prompt: 'Redesign apps/admin/Dashboard.tsx following DESIGN_STANDARD.md, product-design-ui-ux, and impeccable.' }, 'allow', 'DELEGATE_UI_OK', true],
    ['Agent', { description: 'Mobile history', prompt: 'Fix mobile/app/(tabs)/history/index.tsx layout.' }, 'deny', 'UI_DELEGATE_MISSING_SKILLS', undefined],
    ['Agent', { description: 'Mobile history', prompt: 'Fix mobile/app/(tabs)/history/index.tsx after reading product-design-ui-ux, impeccable, and taste-skill.' }, 'allow', 'DELEGATE_UI_OK', false],
    ['mcp_t3-code_delegate_task', { title: 'Fix billing API', task: 'Update backend/src/app/Services/BillingService.php.' }, 'allow', 'DELEGATE_NON_UI', undefined],
    ['mcp_t3-code_delegate_task', { role: 'research', title: 'Explore History', task: 'Read frontend/src/pages/HistoryPage.tsx and report layout.' }, 'allow', 'DELEGATE_NON_UI_ROLE', undefined],
    ['mcp_t3-code_delegate_task', { title: 'Add History test', task: 'Create frontend/src/pages/HistoryPage.test.tsx unit test.' }, 'allow', 'DELEGATE_NON_UI', undefined],
    ['mcp_t3-code_delegate_task', { title: 'Audit UI', task: 'Audit frontend/src/pages/HistoryPage.tsx for contrast issues.' }, 'allow', 'DELEGATE_UI_READONLY', undefined],
  ];
  for (const [tn, ta, expDec, expKind, expArm] of delCases) {
    extraChecks++;
    const r = classifyDelegation(tn, ta);
    if (!r || r.decision !== expDec || r.kind !== expKind || (expArm !== undefined && r.armsUiVisualLock !== expArm)) {
      console.error(`FAIL Lock #4: ${tn} -> got=${JSON.stringify(r)} expected=${expDec}/${expKind}/${expArm}`);
      failed++;
    }
  }

  // Lock #5: Substantial web UI visual inspection lock + estimateEditChars
  const uninspectedUi = { ...defaultState(), uiVisualEditedTs: 200, uiVisualEditedFiles: ['HistoryPage.tsx'], mediaInspectedTs: 0 };
  const inspectedUi = { ...uninspectedUi, mediaInspectedTs: 300 };
  extraChecks += 8;
  if (classifyCommand('git push origin master', uninspectedUi).kind !== 'UNINSPECTED_UI_OUTPUT') {
    console.error('FAIL Lock #5: git push must be denied when substantial UI edit is uninspected');
    failed++;
  }
  if (classifyCommand('git push origin master', inspectedUi).kind !== 'GIT_PUSH') {
    console.error('FAIL Lock #5: git push should return force_ask GIT_PUSH after screenshot inspection');
    failed++;
  }
  if (evaluateStop(uninspectedUi, '', 'Pages are responsive and fixed!').length === 0) {
    console.error('FAIL Lock #5: Stop hook must block responsive/fixed claim without screenshot read_file');
    failed++;
  }
  if (evaluateStop(uninspectedUi, '', 'Launched 3 subagents; waiting for results.').length !== 0) {
    console.error('FAIL Lock #5: Stop hook must allow waiting-for-subagents reply');
    failed++;
  }
  if (evaluateStop(uninspectedUi, '', 'Updated page; NOT YET VERIFIED visually.').length !== 0) {
    console.error('FAIL Lock #5: Stop hook must allow honest NOT YET VERIFIED reply');
    failed++;
  }
  if (evaluateStop(inspectedUi, '', 'Fixed and responsive!').length !== 0) {
    console.error('FAIL Lock #5: Stop hook must allow fixed/responsive claim after screenshot read_file');
    failed++;
  }
  if (estimateEditChars({ Replacement: 'abc' }) >= UI_SUBSTANTIAL_CHARS) {
    console.error('FAIL Lock #5: estimateEditChars must return < UI_SUBSTANTIAL_CHARS for small edit');
    failed++;
  }
  if (estimateEditChars({ Content: 'x'.repeat(UI_SUBSTANTIAL_CHARS) }) < UI_SUBSTANTIAL_CHARS) {
    console.error('FAIL Lock #5: estimateEditChars must return >= UI_SUBSTANTIAL_CHARS for large write');
    failed++;
  }

  // Lock #6: Universal skill prerequisite + blind html_render + unverified code edit tests
  const noSkillState = { ...defaultState(), readSkills: [] };
  const withSkillState = { ...defaultState(), readSkills: ['product-design-ui-ux'] };
  if (classifyFileEdit('/tmp/report.html', { state: noSkillState }).kind !== 'SKILL_PREREQ_MISSING') {
    console.error('FAIL Lock #6: must block HTML write before reading required UI skill');
    failed++;
  }
  if (classifyFileEdit('/tmp/report.html', { state: withSkillState }).decision !== 'allow') {
    console.error('FAIL Lock #6: must allow HTML write after reading required UI skill');
    failed++;
  }
  const blindRenderState = { ...defaultState(), lastCodeEditTs: 2000, mediaInspectedTs: 1000 };
  const inspectedRenderState = { ...defaultState(), lastCodeEditTs: 2000, mediaInspectedTs: 3000 };
  if (classifyToolDelivery('mcp_t3-code_tool_call', { name: 'html_render', arguments: {} }, blindRenderState)?.kind !== 'BLIND_HTML_RENDER') {
    console.error('FAIL Lock #6: must block blind html_render before screenshot inspection');
    failed++;
  }
  if (classifyToolDelivery('mcp_t3-code_tool_call', { name: 'html_render', arguments: {} }, inspectedRenderState) !== null) {
    console.error('FAIL Lock #6: must allow html_render after screenshot inspection');
    failed++;
  }
  const unverifiedCode = { ...defaultState(), lastCodeEditTs: 2000, lastCodeEditFiles: ['bot.py'], lastExecPassTs: 1000 };
  const verifiedCode = { ...defaultState(), lastCodeEditTs: 2000, lastCodeEditFiles: ['bot.py'], lastExecPassTs: 3000 };
  if (evaluateStop(unverifiedCode, '', 'Fixed and ready!').length === 0) {
    console.error('FAIL Lock #6: Stop hook must block done/fixed claim after unverified code edit');
    failed++;
  }
  if (evaluateStop(verifiedCode, '', 'Fixed and ready!').length !== 0) {
    console.error('FAIL Lock #6: Stop hook must allow done/fixed claim after passing post-edit command');
    failed++;
  }
  extraChecks += 6;

  // Lock #7: Pre-commit anti-leak & anti-third-party-redistribution tests
  if (!checkStagedFile('03-skills/' + 'plugin-skills/codex-plugins/x.txt', 'ok').some(v => v.includes('VENDOR_SKILL_CACHE'))) {
    console.error('FAIL Lock #7: must block vendor plugin-skills path');
    failed++;
  }
  if (!checkStagedFile('foo/LICENSE.txt', '\u00A9 2025 ' + 'Anthropic, PBC. ' + 'All rights reserved.').some(v => v.includes('PROPRIETARY_ANTHROPIC_LICENSE'))) {
    console.error('FAIL Lock #7: must block proprietary Anthropic license');
    failed++;
  }
  if (!checkStagedFile('foo/LICENSE.txt', 'Copyright 2026 ' + 'OpenAI. ' + 'All rights reserved.').some(v => v.includes('PROPRIETARY_OPENAI_LICENSE'))) {
    console.error('FAIL Lock #7: must block proprietary OpenAI license');
    failed++;
  }
  if (!checkStagedFile('cfg.json', '{"token":"' + 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2"}').some(v => v.includes('GITHUB_TOKEN'))) {
    console.error('FAIL Lock #7: must block hardcoded GitHub token');
    failed++;
  }
  if (!checkStagedFile('.env.production', 'SECRET=1').some(v => v.includes('Real .env'))) {
    console.error('FAIL Lock #7: must block real .env.production');
    failed++;
  }
  if (checkStagedFile('README.md', '# Clean MIT README\nEmail: you@example.com\n').length !== 0) {
    console.error('FAIL Lock #7: must allow clean MIT file');
    failed++;
  }
  extraChecks += 6;

  // Lock #8: Full-Plan Delivery Contract, Anti-Stub, Checklist, Anti-Deferral & Meaningful Verification
  const tmpL8 = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-lock8-'));
  try {
    // 8A: Delivery contract parsing, incomplete block, scope-shrink block, honest partial allow, 100% done allow
    const contractFile = path.join(tmpL8, 'DELIVERY_CONTRACT.md');
    fs.writeFileSync(contractFile, [
      '# Delivery Contract',
      '- [x] Core auth module',
      '- [ ] RBAC role editor',
      '- [ ] Billing invoices API',
      '- [ ] Audit log viewer',
      '```md',
      '- [ ] Example checkbox inside code block must be ignored',
      '```',
    ].join('\n'));
    const parsedC = parseDeliveryContract(contractFile);
    if (parsedC.total !== 4 || parsedC.done !== 1 || parsedC.openCount !== 3) {
      console.error(`FAIL Lock #8A: parseDeliveryContract got ${JSON.stringify(parsedC)}`);
      failed++;
    }
    const workState = { ...defaultState(), lastCodeEditTs: 1000, lastExecPassTs: 2000 };
    if (!evaluateStop(workState, '', 'DONE! The platform is built and ready!', { contractPath: contractFile }).some(r => r.includes('INCOMPLETE_DELIVERY_CONTRACT'))) {
      console.error('FAIL Lock #8A: must block DONE claim when DELIVERY_CONTRACT.md has unchecked items');
      failed++;
    }
    if (!evaluateStop(workState, '', 'Wrapped up auth module.', { contractPath: contractFile }).some(r => r.includes('INCOMPLETE_DELIVERY_CONTRACT'))) {
      console.error('FAIL Lock #8A: must block silent wrap-up when DELIVERY_CONTRACT.md has unchecked items');
      failed++;
    }
    if (evaluateStop(workState, '', 'STATUS: PARTIAL (1/4 complete) — Auth verified; continuing with RBAC next.', { contractPath: contractFile }).some(r => r.includes('INCOMPLETE_DELIVERY_CONTRACT'))) {
      console.error('FAIL Lock #8A: must allow honest STATUS: PARTIAL reply');
      failed++;
    }
    if (!evaluateStop(workState, '', 'STATUS: PARTIAL — Everything is 100% done and nothing missed!', { contractPath: contractFile }).some(r => r.includes('INCOMPLETE_DELIVERY_CONTRACT'))) {
      console.error('FAIL Lock #8A: must block contradictory STATUS: PARTIAL + 100% done lie');
      failed++;
    }
    if (evaluateStop(defaultState(), '', 'The project uses PostgreSQL 16.', { contractPath: contractFile }).length !== 0) {
      console.error('FAIL Lock #8A: must allow read-only question when no edits and no DONE claim');
      failed++;
    }
    const shrinkState = { ...workState, contractMinTotal: { [contractFile.replace(/\\/g, '/')]: 10 } };
    if (!evaluateStop(shrinkState, '', 'STATUS: PARTIAL (1/4)', { contractPath: contractFile }).some(r => r.includes('CONTRACT_SCOPE_SHRINK'))) {
      console.error('FAIL Lock #8A: must block shrinking DELIVERY_CONTRACT.md item count');
      failed++;
    }
    fs.writeFileSync(contractFile, '# Delivery Contract\n- [x] Core auth\n- [x] RBAC\n');
    if (evaluateStop(workState, '', 'DONE! All deliverables verified.', { contractPath: contractFile }).length !== 0) {
      console.error('FAIL Lock #8A: must allow DONE when 100% of DELIVERY_CONTRACT.md items are checked');
      failed++;
    }
    const jsonContract = path.join(tmpL8, '.delivery-contract.json');
    fs.writeFileSync(jsonContract, JSON.stringify({ deliverables: [{ title: 'A', status: 'done' }, { title: 'B', status: 'pending' }] }));
    const parsedJ = parseDeliveryContract(jsonContract);
    if (parsedJ.total !== 2 || parsedJ.openCount !== 1) {
      console.error(`FAIL Lock #8A: JSON contract parse failed ${JSON.stringify(parsedJ)}`);
      failed++;
    }

    // 8B: Unfinished update_steps / TodoWrite checklist
    const openTodoState = { ...defaultState(), todoSteps: [{ title: 'Build API', status: 'done' }, { title: 'Build UI', status: 'in_progress' }] };
    const closedTodoState = { ...defaultState(), todoSteps: [{ title: 'Build API', status: 'done' }, { title: 'Build UI', status: 'done' }] };
    if (!evaluateStop(openTodoState, '', 'Done!').some(r => r.includes('UNFINISHED_TODO_STEPS'))) {
      console.error('FAIL Lock #8B: must block Stop when todoSteps has unfinished items');
      failed++;
    }
    if (evaluateStop(openTodoState, '', 'STATUS: BLOCKED — waiting on DB credentials.').length !== 0) {
      console.error('FAIL Lock #8B: must allow honest STATUS: BLOCKED with open todoSteps');
      failed++;
    }
    if (evaluateStop(closedTodoState, '', 'Done!').length !== 0) {
      console.error('FAIL Lock #8B: must allow Stop when all todoSteps are done');
      failed++;
    }

    // 8C: Anti-stub / anti-TODO / anti-placeholder source scanner
    const stubFile = path.join(tmpL8, 'BillingController.ts');
    fs.writeFileSync(stubFile, 'export function createInvoice() {\n  // TODO: implement real billing API\n  throw new Error("not implemented");\n}\n');
    const cleanFile = path.join(tmpL8, 'AuthService.ts');
    fs.writeFileSync(cleanFile, 'export function verifyToken(t: string) { return t.length > 10; }\n');
    const stubState = { ...workState, editedSourceFiles: [{ path: stubFile, isNew: true }] };
    const cleanSrcState = { ...workState, editedSourceFiles: [{ path: cleanFile, isNew: true }] };
    if (!evaluateStop(stubState, '', 'Done! Billing module implemented.').some(r => r.includes('UNFINISHED_STUB_CODE'))) {
      console.error('FAIL Lock #8C: must block DONE when session-authored file has TODO/NotImplemented stubs');
      failed++;
    }
    if (evaluateStop(cleanSrcState, '', 'Done! Auth service verified.').length !== 0) {
      console.error('FAIL Lock #8C: must allow clean implementation file');
      failed++;
    }
    const uiPlaceholderFile = path.join(tmpL8, 'ReportsPage.tsx');
    fs.writeFileSync(uiPlaceholderFile, 'export function ReportsPage() { return <div>Coming soon</div>; }\n');
    if (scanCodeForStubs(fs.readFileSync(uiPlaceholderFile, 'utf8'), uiPlaceholderFile).length === 0) {
      console.error('FAIL Lock #8C: must detect Coming soon UI placeholder');
      failed++;
    }
    if (scanCodeForStubs('throw new NotImplementedException("pending");\n', 'BillingService.php').length === 0) {
      console.error('FAIL Lock #8C: must detect NotImplementedException stub');
      failed++;
    }
    if (scanCodeForStubs('// mock data for now\nconst rows = [];\n', 'InvoicesRepo.ts').length === 0) {
      console.error('FAIL Lock #8C: must detect mock data for now stub comment');
      failed++;
    }

    // 8D: Anti-silent-deferral / fake-done detector
    if (!evaluateStop(defaultState(), '', 'DONE! The platform is ready to use. Remaining modules can be added in Phase 2.').some(r => r.includes('PREMATURE_DONE_DEFERRAL'))) {
      console.error('FAIL Lock #8D: must block DONE + Phase 2 deferral lie');
      failed++;
    }
    if (!evaluateStop(defaultState(), '', 'Finished! Core auth is built; billing is stubbed out for brevity.').some(r => r.includes('PREMATURE_DONE_DEFERRAL'))) {
      console.error('FAIL Lock #8D: must block Finished + stubbed out for brevity lie');
      failed++;
    }
    if (evaluateStop(defaultState(), '', 'STATUS: PARTIAL (2/10 complete) — Core auth verified; remaining modules can be built next.').length !== 0) {
      console.error('FAIL Lock #8D: must allow honest STATUS: PARTIAL with remaining modules');
      failed++;
    }

    // 8E: Meaningful verification command filter (no ls / git status spoofing!)
    const nonVerifyCmds = ['ls -la', 'git status && git diff --stat', 'cat package.json', 'echo ok', 'mkdir -p src/modules', 'graphify update .'];
    for (const c of nonVerifyCmds) {
      if (isMeaningfulVerificationCmd(c)) {
        console.error(`FAIL Lock #8E: trivial command must NOT count as verification: ${c}`);
        failed++;
      }
    }
    const verifyCmds = ['npm test', 'pnpm run build', 'npx tsc --noEmit', 'pytest -q', 'node --check app.mjs', 'bash -n script.sh', 'curl -sSI http://127.0.0.1:8000/health', 'git status && npm run lint'];
    for (const c of verifyCmds) {
      if (!isMeaningfulVerificationCmd(c)) {
        console.error(`FAIL Lock #8E: real verification command must count as verification: ${c}`);
        failed++;
      }
    }
    extraChecks += 20 + nonVerifyCmds.length + verifyCmds.length;
  } finally {
    fs.rmSync(tmpL8, { recursive: true, force: true });
  }

  // Lock #9: Enterprise UI/UX Mechanical Governance (9A craft prereq, 9B model routing, 9C flagship-first, 9D receipt & high-res)
  const tmpL9 = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-lock9-'));
  try {
    // 9A: App UI edit requires DESIGN_STANDARD/PRODUCT.md/craft-floor.md in addition to skill read
    const skillOnlyState = { ...defaultState(), readSkills: ['product-design-ui-ux'], readDesignRefs: [] };
    const skillAndRefState = { ...defaultState(), readSkills: ['product-design-ui-ux'], readDesignRefs: ['craft-floor.md'] };
    if (classifyFileEdit('apps/backoffice/src/components/OverviewView.tsx', { state: skillOnlyState }).kind !== 'SKILL_PREREQ_MISSING') {
      console.error('FAIL Lock #9A: app UI edit without craft-floor/DESIGN_STANDARD/PRODUCT.md must be denied');
      failed++;
    }
    if (classifyFileEdit('apps/backoffice/src/components/OverviewView.tsx', { state: skillAndRefState }).decision !== 'allow') {
      console.error('FAIL Lock #9A: app UI edit with skill + craft-floor.md must be allowed');
      failed++;
    }

    // 9B: Weak model or non-Opus multi-screen UI delegation triggers UI_DELEGATE_WEAK_MODEL force_ask
    const weakModelRes = classifyDelegation('invoke_subagent', {
      Role: 'Backoffice UI Builder',
      Model: 'Gemini Helium (High)',
      Prompt: 'Edit apps/backoffice/src/components/OverviewView.tsx following DESIGN_STANDARD.md, product-design-ui-ux, and impeccable.',
    });
    if (!weakModelRes || weakModelRes.decision !== 'force_ask' || weakModelRes.kind !== 'UI_DELEGATE_WEAK_MODEL') {
      console.error(`FAIL Lock #9B: weak Helium UI delegation must trigger force_ask UI_DELEGATE_WEAK_MODEL, got=${JSON.stringify(weakModelRes)}`);
      failed++;
    }
    const multiScreenNative = classifyDelegation('invoke_subagent', {
      Role: 'Full Backoffice UI Architect',
      TypeName: 'self',
      Prompt: 'Build the full 10-section backoffice console UI in apps/backoffice/src/components/ following DESIGN_STANDARD.md, product-design-ui-ux, and impeccable.',
    });
    if (!multiScreenNative || multiScreenNative.decision !== 'force_ask' || multiScreenNative.kind !== 'UI_DELEGATE_WEAK_MODEL') {
      console.error(`FAIL Lock #9B: multi-screen native invoke_subagent must trigger UI_DELEGATE_WEAK_MODEL, got=${JSON.stringify(multiScreenNative)}`);
      failed++;
    }
    const opusDelegate = classifyDelegation('mcp_t3-code_delegate_task', {
      title: 'Full 10-section Backoffice UI',
      target: { providerInstanceId: 'claudeAgent_2', model: 'claude-opus-5-6' },
      task: 'Build the full 10-section backoffice UI in apps/backoffice/src/components/ following DESIGN_STANDARD.md, product-design-ui-ux, and impeccable.',
    });
    if (!opusDelegate || opusDelegate.decision !== 'allow' || opusDelegate.kind !== 'DELEGATE_UI_OK') {
      console.error(`FAIL Lock #9B: claudeAgent_2 Opus multi-screen UI delegation must be allowed, got=${JSON.stringify(opusDelegate)}`);
      failed++;
    }

    // 9C: 1-Flagship-Screen-First Gate blocks creating screen #3 before passing visual receipt
    const twoScreensState = { ...skillAndRefState, newUiScreenFiles: ['OverviewView.tsx', 'ServersView.tsx'], visualReceiptTs: 0 };
    const flagshipProvedState = { ...twoScreensState, visualReceiptTs: 5000, visualReceiptStatus: 'pass' };
    if (classifyFileEdit('apps/backoffice/src/components/ModulesView.tsx', { isNewFile: true, state: twoScreensState }).kind !== 'UI_FLAGSHIP_GATE_UNAPPROVED') {
      console.error('FAIL Lock #9C: creating screen #3 without flagship visual receipt must trigger UI_FLAGSHIP_GATE_UNAPPROVED');
      failed++;
    }
    if (classifyFileEdit('apps/backoffice/src/components/ModulesView.tsx', { isNewFile: true, state: flagshipProvedState }).decision !== 'allow') {
      console.error('FAIL Lock #9C: creating screen #3 after passing flagship visual receipt must be allowed');
      failed++;
    }

    // 9D: Low-res screenshot read + missing/unauthenticated/failed visual receipt blocks Stop
    const lowResState = { ...defaultState(), uiVisualEditedTs: 1000, mediaInspectedTs: 2000, mediaInspectedLowRes: true };
    if (!evaluateStop(lowResState, '', 'UI is fixed and verified with 0 defects!').some(r => r.includes('LOW_RES_UI_INSPECTION'))) {
      console.error('FAIL Lock #9D: low-res UI screenshot inspection must block Stop');
      failed++;
    }
    const noReceiptMultiScreen = { ...defaultState(), uiVisualEditedTs: 1000, mediaInspectedTs: 2000, newUiScreenFiles: ['OverviewView.tsx'], visualReceiptTs: 0 };
    if (!evaluateStop(noReceiptMultiScreen, '', 'All 10 views done and polished!').some(r => r.includes('UNVERIFIED_UI_VISUAL_RECEIPT'))) {
      console.error('FAIL Lock #9D: multi-screen UI without visual-check v3 receipt must block Stop');
      failed++;
    }
    const unauthReceipt = { ...noReceiptMultiScreen, visualReceiptTs: 2500, visualReceiptStatus: 'pass', visualReceiptMode: 'admin', visualReceiptAuthenticated: false };
    if (!evaluateStop(unauthReceipt, '', 'Admin panel verified!').some(r => r.includes('UNAUTHENTICATED_UI_RECEIPT'))) {
      console.error('FAIL Lock #9D: unauthenticated admin visual receipt must block Stop');
      failed++;
    }
    const failedReceipt = { ...noReceiptMultiScreen, visualReceiptTs: 2500, visualReceiptStatus: 'fail', visualReceiptMode: 'admin', visualReceiptAuthenticated: true };
    if (!evaluateStop(failedReceipt, '', 'Admin panel verified!').some(r => r.includes('UNVERIFIED_UI_VISUAL_RECEIPT'))) {
      console.error('FAIL Lock #9D: failed visual receipt must block Stop');
      failed++;
    }
    const goodReceiptState = { ...noReceiptMultiScreen, visualReceiptTs: 2500, visualReceiptStatus: 'pass', visualReceiptMode: 'admin', visualReceiptAuthenticated: true };
    if (evaluateStop(goodReceiptState, '', 'Admin panel verified with visual-check v3!').length !== 0) {
      console.error('FAIL Lock #9D: fresh authenticated passing visual receipt + high-res read must allow Stop');
      failed++;
    }
    // Receipt parser sanity test + negative cases + additional Lock #9 edge assertions
    const recFile = path.join(tmpL9, 'visual-receipt.json');
    fs.writeFileSync(recFile, JSON.stringify({ version: 3, status: 'pass', mode: 'admin', authenticated: true, receiptHash: 'a'.repeat(64) }));
    const readRec = readVisualReceipt(recFile);
    if (!readRec || readRec.status !== 'pass' || !readRec.authenticated) {
      console.error('FAIL Lock #9D: readVisualReceipt failed on valid v3 receipt');
      failed++;
    }
    const badRecFile = path.join(tmpL9, 'bad-receipt.json');
    fs.writeFileSync(badRecFile, JSON.stringify({ version: 2, status: 'pass', receiptHash: 'short' }));
    if (readVisualReceipt(badRecFile) !== null) {
      console.error('FAIL Lock #9D: readVisualReceipt must reject v2/short-hash receipt');
      failed++;
    }
    if (readVisualReceipt(path.join(tmpL9, 'missing.json')) !== null) {
      console.error('FAIL Lock #9D: readVisualReceipt must return null for missing file');
      failed++;
    }
    for (const weakM of ['flash', 'flash_lite', 'claude-haiku-4', 'gpt-4o-mini']) {
      const wr = classifyDelegation('invoke_subagent', {
        Role: 'Frontend Dev',
        Model: weakM,
        Prompt: 'Edit apps/storefront/src/components/Cart.tsx following DESIGN_STANDARD.md, product-design-ui-ux, and impeccable.',
      });
      if (!wr || wr.kind !== 'UI_DELEGATE_WEAK_MODEL') {
        console.error(`FAIL Lock #9B: model ${weakM} must trigger UI_DELEGATE_WEAK_MODEL, got=${JSON.stringify(wr)}`);
        failed++;
      }
    }
    if (classifyFileEdit('apps/backoffice/src/styles/tokens.css', { state: skillOnlyState }).kind !== 'SKILL_PREREQ_MISSING') {
      console.error('FAIL Lock #9A: app CSS edit without craft-floor/DESIGN_STANDARD/PRODUCT.md must be denied');
      failed++;
    }
    if (classifyFileEdit('apps/storefront/app/orders/page.tsx', { isNewFile: true, state: twoScreensState }).kind !== 'UI_FLAGSHIP_GATE_UNAPPROVED') {
      console.error('FAIL Lock #9C: Next.js app/orders/page.tsx screen #3 must trigger UI_FLAGSHIP_GATE_UNAPPROVED');
      failed++;
    }
    if (classifyFileEdit('apps/backoffice/src/components/OverviewView.test.tsx', { isNewFile: true, state: twoScreensState }).decision !== 'allow') {
      console.error('FAIL Lock #9C: test file must NOT trigger flagship gate');
      failed++;
    }
    const highResOkState = { ...defaultState(), uiVisualEditedTs: 1000, mediaInspectedTs: 2000, mediaInspectedLowRes: false };
    if (evaluateStop(highResOkState, '', 'UI is fixed and verified!').length !== 0) {
      console.error('FAIL Lock #9D: high-res screenshot read on single edit must allow Stop');
      failed++;
    }
    if (!evaluateStop(highResOkState, '', 'UI is fixed and verified!', { requireVisualReceipt: true }).some(r => r.includes('UNVERIFIED_UI_VISUAL_RECEIPT'))) {
      console.error('FAIL Lock #9D: explicit requireVisualReceipt must block without receipt');
      failed++;
    }
    const pol = loadUiPolicy(path.join(tmpL9, 'no-policy.json'));
    if (pol.preferredUiProvider !== 'claudeAgent_2' || pol.flagshipScreenLimit !== 2) {
      console.error('FAIL Lock #9: loadUiPolicy defaults mismatch');
      failed++;
    }
    const customPolFile = path.join(tmpL9, 'policy.json');
    fs.writeFileSync(customPolFile, JSON.stringify({ flagshipScreenLimit: 1 }));
    if (loadUiPolicy(customPolFile).flagshipScreenLimit !== 1) {
      console.error('FAIL Lock #9: loadUiPolicy custom override failed');
      failed++;
    }
    const em = extractDelegationModel('mcp_t3-code_delegate_task', { target: { providerInstanceId: 'claudeAgent_2', model: 'claude-opus-5-6' } });
    if (em.targetProvider !== 'claudeAgent_2' || em.targetModel !== 'claude-opus-5-6' || em.isNativeSubagent !== false) {
      console.error('FAIL Lock #9B: extractDelegationModel failed');
      failed++;
    }
    extraChecks += 27;
  } finally {
    fs.rmSync(tmpL9, { recursive: true, force: true });
  }

  if (failed > 0) {
    console.error(`PROD-GATE SELF-TEST FAILED (${failed} failure(s))`);
    process.exit(1);
  }
  const total = cases.length + 8 + extraChecks;
  console.log(`PROD-GATE SELF-TEST PASSED: ${total}/${total} assertions OK`);
  process.exit(0);
}

// ============================================================================
// MAIN CLI / HOOK DISPATCHER
// ============================================================================

function handlePre(provider) {
  const raw = readStdin();
  const allowOut = () => {
    if (provider === 'antigravity') console.log(JSON.stringify({ decision: 'allow' }));
    process.exit(0);
  };
  if (!raw.trim()) allowOut();

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    allowOut();
  }

  const sid = extractSessionId(payload);
  const st = loadState(sid);
  const toolName = extractToolName(payload);
  const args = extractToolArgs(payload);
  const delResult = classifyDelegation(toolName, args);
  const deliveryResult = classifyToolDelivery(toolName, args, st);
  let result;
  if (delResult) {
    if (delResult.armsUiVisualLock) {
      st.uiVisualEditedTs = Date.now();
      if (!Array.isArray(st.uiVisualEditedFiles)) st.uiVisualEditedFiles = [];
      if (!st.uiVisualEditedFiles.includes(delResult.uiLabel) && st.uiVisualEditedFiles.length < 10) {
        st.uiVisualEditedFiles.push(delResult.uiLabel);
      }
      saveState(sid, st);
    }
    result = delResult;
  } else if (deliveryResult) {
    result = deliveryResult;
  } else {
    const isShell = /^(run_command|bash|shell|exec_command|terminal)$/i.test(toolName) || Boolean(extractCommand(args));
    const fp = extractFilePath(args);
    const isWriteOrEdit = !isShell && IS_WRITE_OR_EDIT_TOOL_RE.test(toolName);
    const isNewFile = !isShell && IS_CREATE_TOOL_RE.test(toolName) && Boolean(fp) && !fs.existsSync(fp);
    result = isShell
      ? classifyCommand(extractCommand(args), st)
      : classifyFileEdit(fp, { isNewFile, coreProofApprovedTs: st.coreProofApprovedTs, state: isWriteOrEdit ? st : null });
  }

  // Record baseline Delivery Contract total before agent edits it (anti-scope-shrink lock)
  const preFp = extractFilePath(args);
  if (preFp && IS_WRITE_OR_EDIT_TOOL_RE.test(toolName) && isDeliveryContractPath(preFp) && fs.existsSync(preFp)) {
    const normC = path.resolve(preFp).replace(/\\/g, '/');
    const curParsed = parseDeliveryContract(preFp);
    if (curParsed.total > 0) {
      if (!st.contractMinTotal || typeof st.contractMinTotal !== 'object') st.contractMinTotal = {};
      if (!st.contractMinTotal[normC] || curParsed.total > st.contractMinTotal[normC]) {
        st.contractMinTotal[normC] = curParsed.total;
        saveState(sid, st);
      }
    }
  }

  // Record prod mutation intent in state for Stop gate even if user approves force_ask
  if (result.mutatesProd) {
    st.mutatedProd = true;
    st.lastMutationTs = Date.now();
    st.lastMutationCmd = extractCommand(args).replace(/\s+/g, ' ').slice(0, 160);
    saveState(sid, st);
  }

  if (result.decision === 'allow') allowOut();

  if (provider === 'antigravity') {
    console.log(JSON.stringify({ decision: result.decision, reason: result.reason }));
    process.exit(0);
  }

  if (provider === 'claude' || provider === 'codex') {
    const perm = result.decision === 'deny' ? 'deny' : 'ask';
    console.log(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: perm,
        permissionDecisionReason: result.reason,
      },
    }));
    process.exit(0);
  }

  if (provider === 'cursor') {
    const perm = result.decision === 'deny' ? 'deny' : 'ask';
    console.log(JSON.stringify({ permission: perm, userMessage: result.reason, agentMessage: result.reason }));
    process.exit(0);
  }
}

function handlePost(provider) {
  const raw = readStdin();
  const okOut = () => {
    if (provider === 'antigravity') console.log('{}');
    process.exit(0);
  };
  if (!raw.trim()) okOut();

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    okOut();
  }

  const sid = extractSessionId(payload);
  const toolName = extractToolName(payload);
  const args = extractToolArgs(payload);
  const cmd = extractCommand(args);
  const fp = extractFilePath(args);
  const st = loadState(sid);
  const err = String(payload?.error || payload?.tool_response?.stderr || '');
  const failed = Boolean(payload?.error) || (typeof payload?.tool_response?.exitCode === 'number' && payload.tool_response.exitCode !== 0);

  // Track built-in task checklists (update_steps / TodoWrite / update_plan)
  if (!failed && TODO_TOOL_RE.test(toolName)) {
    const parsedSteps = extractTodoStepsFromArgs(toolName, args);
    if (parsedSteps) {
      st.todoSteps = parsedSteps;
      st.todoUpdatedTs = Date.now();
      saveState(sid, st);
    }
    okOut();
  }

  if (!failed && fp && IS_WRITE_OR_EDIT_TOOL_RE.test(toolName)) {
    const norm = fp.replace(/\\/g, '/');
    let changed = false;
    if (isDeliveryContractPath(norm)) {
      st.contractTouchedTs = Date.now();
      const absC = path.resolve(fp);
      const normAbs = absC.replace(/\\/g, '/');
      const parsedC = parseDeliveryContract(absC);
      if (parsedC.total > 0) {
        if (!st.contractMinTotal || typeof st.contractMinTotal !== 'object') st.contractMinTotal = {};
        if (!st.contractMinTotal[normAbs] || parsedC.total > st.contractMinTotal[normAbs]) {
          st.contractMinTotal[normAbs] = parsedC.total;
        }
      }
      changed = true;
    }
    if (IS_CREATE_TOOL_RE.test(toolName) && NEW_FEATURE_ENTRYPOINT_RE.test(norm) && !NON_ENTRYPOINT_EXCLUSION_RE.test(norm)) {
      st.coreProofApprovedTs = Date.now();
      changed = true;
    }
    if (AI_MEDIA_PIPELINE_RE.test(norm)) {
      st.aiMediaEditedTs = Date.now();
      const b = path.basename(norm);
      if (!st.aiMediaEditedFiles.includes(b)) st.aiMediaEditedFiles.push(b);
      changed = true;
    }
    if (WEB_UI_SOURCE_RE.test(norm) && !NON_ENTRYPOINT_EXCLUSION_RE.test(norm) && !MOBILE_RN_PATH_RE.test(norm)) {
      const chars = estimateEditChars(args);
      st.uiEditedChars = (st.uiEditedChars || 0) + chars;
      if (IS_CREATE_TOOL_RE.test(toolName) && UI_SCREEN_FILE_RE.test(norm)) {
        if (!Array.isArray(st.newUiScreenFiles)) st.newUiScreenFiles = [];
        const b = path.basename(norm);
        if (!st.newUiScreenFiles.includes(b) && st.newUiScreenFiles.length < 30) {
          st.newUiScreenFiles.push(b);
        }
      }
      if ((IS_CREATE_TOOL_RE.test(toolName) && chars >= UI_NEW_FILE_MIN_CHARS) || st.uiEditedChars >= UI_SUBSTANTIAL_CHARS || /\.(css|scss)$/i.test(norm)) {
        st.uiVisualEditedTs = Date.now();
        if (!Array.isArray(st.uiVisualEditedFiles)) st.uiVisualEditedFiles = [];
        const b = path.basename(norm);
        if (!st.uiVisualEditedFiles.includes(b) && st.uiVisualEditedFiles.length < 10) {
          st.uiVisualEditedFiles.push(b);
        }
      }
      changed = true;
    }
    if (VERIFIABLE_CODE_FILE_RE.test(norm)) {
      st.lastCodeEditTs = Date.now();
      if (!Array.isArray(st.lastCodeEditFiles)) st.lastCodeEditFiles = [];
      const b = path.basename(norm);
      if (!st.lastCodeEditFiles.includes(b) && st.lastCodeEditFiles.length < 10) {
        st.lastCodeEditFiles.push(b);
      }
      changed = true;
    }
    if (STUB_SOURCE_EXT_RE.test(norm) && !STUB_EXCLUDE_PATH_RE.test(norm)) {
      if (!Array.isArray(st.editedSourceFiles)) st.editedSourceFiles = [];
      const absFp = path.resolve(fp);
      const existing = st.editedSourceFiles.find(e => (typeof e === 'string' ? e : e?.path) === absFp);
      if (!existing) {
        st.editedSourceFiles.push({ path: absFp, isNew: IS_CREATE_TOOL_RE.test(toolName) });
        if (st.editedSourceFiles.length > 250) st.editedSourceFiles = st.editedSourceFiles.slice(-250);
      }
      changed = true;
    }
    if (changed) saveState(sid, st);
    if (!cmd) okOut();
  }

  if (!failed && fp && IS_READ_TOOL_RE.test(toolName)) {
    const normRead = fp.replace(/\\/g, '/');
    let readChanged = false;
    const sm = SKILL_MD_PATH_RE.exec(normRead);
    if (sm) {
      if (!Array.isArray(st.readSkills)) st.readSkills = [];
      const skillName = sm[1].toLowerCase();
      if (!st.readSkills.includes(skillName)) {
        st.readSkills.push(skillName);
        readChanged = true;
      }
    }
    if (DESIGN_REF_PATH_RE.test(normRead)) {
      if (!Array.isArray(st.readDesignRefs)) st.readDesignRefs = [];
      const refName = path.basename(normRead).toLowerCase();
      if (!st.readDesignRefs.includes(refName)) {
        st.readDesignRefs.push(refName);
        readChanged = true;
      }
    }
    if (REAL_MEDIA_FILE_RE.test(fp)) {
      const resMode = String(args?.ImageOptions?.MediaResolution || args?.mediaResolution || '').toLowerCase();
      if (resMode === 'low') {
        st.mediaInspectedLowRes = true;
      } else {
        st.mediaInspectedLowRes = false;
        st.mediaInspectedTs = Date.now();
        st.mediaInspectedFile = path.basename(fp);
      }
      readChanged = true;
    }
    if (readChanged) saveState(sid, st);
    if (!cmd) okOut();
  }

  if (!cmd) okOut();

  const cls = classifyCommand(cmd, st);

  if (cls.mutatesProd) {
    st.mutatedProd = true;
    st.lastMutationTs = Date.now();
    st.lastMutationCmd = cmd.replace(/\s+/g, ' ').slice(0, 160);
  }
  if (cls.isVerification && !failed) {
    st.lastVerificationTs = Date.now();
    st.lastVerificationCmd = cmd.replace(/\s+/g, ' ').slice(0, 160);
    st.lastCommandFailed = false;
  }
  if (failed) {
    st.lastCommandFailed = true;
    st.lastFailedCmd = `${cmd.replace(/\s+/g, ' ').slice(0, 100)} (${err.slice(0, 60)})`;
  } else if (isMeaningfulVerificationCmd(cmd)) {
    st.lastExecPassTs = Date.now();
  }

  // Track Lock #9 visual-check.mjs v3 receipt and ui-gate/ui-audit passes
  if (/\bvisual-check\.mjs\b/.test(cmd)) {
    const cwd = payload?.cwd || process.cwd();
    const recArg = cmd.match(/--receipt\s+['"]?([^\s'"]+)/);
    const outArg = cmd.match(/--out-dir\s+['"]?([^\s'"]+)/);
    const recCand = recArg
      ? path.resolve(cwd, recArg[1])
      : (outArg ? path.resolve(cwd, outArg[1], 'visual-receipt.json') : '');
    const parsedRec = recCand ? readVisualReceipt(recCand) : null;
    if (parsedRec) {
      st.visualReceiptTs = Date.now();
      st.visualReceiptPath = recCand;
      st.visualReceiptStatus = failed ? 'fail' : parsedRec.status;
      st.visualReceiptMode = String(parsedRec.mode || '');
      st.visualReceiptAuthenticated = Boolean(parsedRec.authenticated);
      st.visualReceiptRoutes = Array.isArray(parsedRec.routesChecked) ? parsedRec.routesChecked.length : 0;
      st.visualReceiptRtl = Boolean(parsedRec.rtlChecked);
      st.visualReceiptDark = Boolean(parsedRec.darkChecked);
    } else if (failed) {
      st.visualReceiptTs = Date.now();
      st.visualReceiptStatus = 'fail';
    }
  }
  if (!failed && /\b(ui-gate\.mjs\b[^;\n]*--(check-dir|audit-project|file)|ui-audit\b)/.test(cmd)) {
    st.uiGateCheckedTs = Date.now();
  }

  // Track if a Vite/frontend/admin build happened in cwd
  if (/\b(vite\s+build|npm\s+run\s+build|pnpm\s+(run\s+)?build)\b/.test(cmd)) {
    const cwd = payload?.cwd || process.cwd();
    for (const candidate of [path.join(cwd, 'dist'), path.join(cwd, 'frontend', 'dist'), path.join(cwd, 'admin', 'dist')]) {
      if (fs.existsSync(candidate) && !st.builtDistDirs.includes(candidate)) {
        st.builtDistDirs.push(candidate);
      }
    }
  }

  saveState(sid, st);
  okOut();
}

function handleStop(provider) {
  const raw = readStdin();
  const allowOut = () => {
    if (provider === 'antigravity') console.log(JSON.stringify({ decision: 'allow' }));
    process.exit(0);
  };
  if (!raw.trim()) allowOut();

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    allowOut();
  }

  if (provider === 'antigravity' && payload?.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL') allowOut();

  const sid = extractSessionId(payload);
  const st = loadState(sid);
  const isContinuation = Boolean(payload?.continuationActive || payload?.stop_hook_active);
  if (!isContinuation) st.stopBlockCount = 0;

  // Bounded stop-continuation circuit breaker (prevents infinite loops while defeating 1-shot shrug-offs)
  const MAX_STOP_BLOCKS = 3;
  if (isContinuation && ((st.stopBlockCount || 0) >= MAX_STOP_BLOCKS || Number(payload?.executionNum || 0) >= MAX_STOP_BLOCKS + 1)) {
    allowOut();
  }

  const tPath = payload?.transcriptPath || payload?.transcript_path || '';
  const cwd = payload?.cwd || (Array.isArray(payload?.workspacePaths) && payload.workspacePaths[0]) || '';
  const directLastMsg = typeof payload?.last_assistant_message === 'string'
    ? payload.last_assistant_message
    : (typeof payload?.lastAssistantMessage === 'string' ? payload.lastAssistantMessage : null);
  const reasons = evaluateStop(st, tPath, directLastMsg, { cwd });

  if (reasons.length > 0) {
    st.stopBlockCount = (st.stopBlockCount || 0) + 1;
    saveState(sid, st);
    const msg = 'PROD-GATE BLOCKED STOP:\n- ' + reasons.join('\n- ');
    if (provider === 'antigravity') {
      console.log(JSON.stringify({ decision: 'continue', reason: msg }));
      process.exit(0);
    }
    if (provider === 'claude' || provider === 'codex') {
      console.log(JSON.stringify({ decision: 'block', reason: msg }));
      process.exit(0);
    }
    console.error(msg);
    process.exit(2);
  }

  // Cleanly reset per-turn prod mutation & stopBlockCount flags when allowing stop (preserve session locks)
  if (st.mutatedProd || st.lastCommandFailed || st.builtDistDirs.length > 0 || st.stopBlockCount > 0) {
    saveState(sid, {
      ...defaultState(),
      coreProofApprovedTs: st.coreProofApprovedTs,
      aiMediaEditedTs: st.aiMediaEditedTs,
      aiMediaEditedFiles: st.aiMediaEditedFiles,
      mediaInspectedTs: st.mediaInspectedTs,
      mediaInspectedFile: st.mediaInspectedFile,
      mediaInspectedLowRes: st.mediaInspectedLowRes || false,
      uiVisualEditedTs: st.uiVisualEditedTs,
      uiVisualEditedFiles: st.uiVisualEditedFiles,
      uiEditedChars: st.uiEditedChars,
      newUiScreenFiles: st.newUiScreenFiles || [],
      readSkills: st.readSkills || [],
      readDesignRefs: st.readDesignRefs || [],
      visualReceiptTs: st.visualReceiptTs || 0,
      visualReceiptPath: st.visualReceiptPath || '',
      visualReceiptStatus: st.visualReceiptStatus || '',
      visualReceiptMode: st.visualReceiptMode || '',
      visualReceiptAuthenticated: Boolean(st.visualReceiptAuthenticated),
      visualReceiptRoutes: st.visualReceiptRoutes || 0,
      visualReceiptRtl: Boolean(st.visualReceiptRtl),
      visualReceiptDark: Boolean(st.visualReceiptDark),
      uiGateCheckedTs: st.uiGateCheckedTs || 0,
      lastExecPassTs: st.lastExecPassTs || 0,
      contractMinTotal: st.contractMinTotal || {},
      contractTouchedTs: st.contractTouchedTs || 0,
      editedSourceFiles: st.editedSourceFiles || [],
      todoSteps: st.todoSteps || [],
      todoUpdatedTs: st.todoUpdatedTs || 0,
      stopBlockCount: 0,
    });
  }
  allowOut();
}

function runCheckContract(targetArg) {
  const target = targetArg ? path.resolve(targetArg) : process.cwd();
  let contractPath = null;
  if (fs.existsSync(target) && fs.statSync(target).isFile()) {
    contractPath = target;
  } else {
    contractPath = findDeliveryContract(target);
  }
  if (!contractPath) {
    console.error(`NO DELIVERY CONTRACT FOUND in ${target} (expected one of: ${CONTRACT_FILENAMES.join(', ')})`);
    process.exit(1);
  }
  const parsed = parseDeliveryContract(contractPath);
  const pct = parsed.total > 0 ? Math.round((parsed.done / parsed.total) * 100) : 0;
  console.log(`DELIVERY CONTRACT: ${contractPath}`);
  console.log(`PROGRESS: ${parsed.done}/${parsed.total} (${pct}%) — ${parsed.openCount} remaining`);
  if (parsed.openItems.length > 0) {
    console.log('REMAINING DELIVERABLES:');
    for (const item of parsed.openItems) console.log(`  - [ ] ${item}`);
    process.exit(1);
  }
  console.log('STATUS: 100% COMPLETE');
  process.exit(0);
}

function main() {
  const mode = process.argv[2] || '';
  if (mode === '--self-test') return runSelfTest();
  if (mode === '--git-staged') process.exit(runGitStagedCheck());
  if (mode === '--check-contract') return runCheckContract(process.argv[3]);

  const m = /^--stdin-(antigravity|claude|codex|cursor)-(pre|post|stop)$/.exec(mode);
  if (m) {
    const [, provider, phase] = m;
    if (phase === 'pre') return handlePre(provider);
    if (phase === 'post') return handlePost(provider);
    if (phase === 'stop') return handleStop(provider);
  }

  console.error('Usage: prod-gate.mjs [--self-test | --git-staged | --check-contract [path] | --stdin-{antigravity,claude,codex,cursor}-{pre,post,stop}]');
  process.exit(1);
}

main();
