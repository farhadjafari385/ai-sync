#!/usr/bin/env node
/**
 * Repository Hygiene, Secret-Leak & Third-Party License Redistribution Guard.
 * Zero external dependencies — pure Node.js ESM.
 *
 * Usage:
 *   node scripts/check-clean-repo.mjs              # scan all files in repo
 *   node scripts/check-clean-repo.mjs --self-test  # run built-in regression tests
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const MAX_FILE_BYTES = 2 * 1024 * 1024;       // 2 MB per file
const MAX_TOTAL_BYTES = 15 * 1024 * 1024;     // 15 MB total repo budget

const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.otf', '.pdf', '.zip', '.tgz', '.gz'
]);

const FORBIDDEN_PATH_PATTERNS = [
  { id: 'VENDOR_PLUGIN_SKILLS', re: /(?:^|\/)03-skills\/plugin-skills(?:\/|$)/ },
  { id: 'VENDOR_CLI_VARIANTS', re: /(?:^|\/)03-skills\/cli-specific-variants(?:\/|$)/ },
  { id: 'VENDOR_ANTIGRAVITY_BUILTINS', re: /(?:^|\/)03-skills\/antigravity-t3-builtin-skills(?:\/|$)/ },
  { id: 'VENDOR_CLAUDE_MARKETPLACE', re: /(?:^|\/)claude-(?:marketplace-full|installed-plugins)(?:\/|$)/ },
  { id: 'VENDOR_CODEX_PLUGINS', re: /(?:^|\/)codex-(?:plugins|bundled-marketplace-skills)(?:\/|$)/ },
  { id: 'VENDOR_CURSOR_PLUGINS', re: /(?:^|\/)cursor-plugins(?:\/|$)/ },
  { id: 'VENDOR_TASTE_SKILL', re: /(?:^|\/)03-skills\/.*\/taste-skill(?:\/|$)/ },
  { id: 'VENDOR_IMPECCABLE', re: /(?:^|\/)(?:03-skills|04-subagents-and-personas)\/.*impeccable/i },
  { id: 'VENDOR_SYNCED_PROPRIETARY', re: /(?:^|\/)synced\/(?:computer-use|chrome-browser|built-in-browser|artifact-emulator)(?:\/|$)/ },
  { id: 'REAL_ENV_FILE', re: /(?:^|\/)\.env(?:\.(?!example$|sample$|testing$|template$)[^./]+)?$/ },
  { id: 'CREDENTIAL_FILE', re: /(?:^|\/)(?:auth\.json|.*\.credentials\.json|.*\.(?:pem|key|p12|pfx))$/i },
];

const PROPRIETARY_LICENSE_PATTERNS = [
  { id: 'PROPRIETARY_ANTHROPIC_LICENSE', re: new RegExp('\u00A9\\s*20\\d\\d\\s+Anthropic,\\s*PBC\\.\\s+All\\s+rights\\s+reserved', 'i') },
  { id: 'PROPRIETARY_OPENAI_LICENSE', re: new RegExp('Copyright\\s+20\\d\\d\\s+OpenAI\\.\\s+All\\s+rights\\s+reserved', 'i') },
  { id: 'PROPRIETARY_NO_EXTRACT', re: new RegExp('ADDITIONAL\\s+RESTRICTIONS[\\s\\S]{0,240}Extract\\s+these\\s+materials\\s+from\\s+the\\s+Services', 'i') },
  { id: 'PROPRIETARY_NO_REDISTRIBUTE', re: new RegExp('users\\s+may\\s+not:[\\s\\S]{0,240}(?:Extract|Distribute,\\s*sublicense,\\s*or\\s+transfer)\\s+these\\s+materials', 'i') },
];

const SECRET_PATTERNS = [
  { id: 'PRIVATE_KEY', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { id: 'GITHUB_TOKEN', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b/ },
  { id: 'OPENAI_OR_ANTHROPIC_KEY', re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}\b/ },
  { id: 'GOOGLE_API_KEY', re: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
  { id: 'GITLAB_TOKEN', re: /\bglpat-[A-Za-z0-9_-]{18,}\b/ },
  { id: 'SLACK_TOKEN', re: /\bxox[baprs]-[0-9A-Za-z-]{15,}\b/ },
  { id: 'AWS_ACCESS_KEY', re: /\bAKIA[0-9A-Z]{16}\b/ },
];

const PII_PATTERNS = [
  { id: 'PERSONAL_HOME_LINUX', re: /\/home\/(?!user\b|runner\b|AGENTS\.md\b)[a-zA-Z0-9._-]+(?=\/|["'\s]|$)/ },
  { id: 'PERSONAL_HOME_MACOS', re: /\/Users\/(?!user\b|Shared\b|runner\b)[a-zA-Z0-9._-]+(?=\/|["'\s]|$)/ },
  { id: 'PERSONAL_EMAIL', re: /\b[A-Za-z0-9._%+-]+@(?!example\.com\b|users\.noreply\.github\.com\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/ },
];

export function auditEntry(relPath, content, sizeBytes = 0) {
  const norm = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  const violations = [];

  for (const rule of FORBIDDEN_PATH_PATTERNS) {
    if (rule.re.test(norm)) {
      violations.push({ id: rule.id, file: norm, detail: `Forbidden third-party/vendor/secret path: ${norm}` });
    }
  }

  if (sizeBytes > MAX_FILE_BYTES) {
    violations.push({
      id: 'FILE_TOO_LARGE',
      file: norm,
      detail: `File exceeds 2 MB limit (${(sizeBytes / 1024 / 1024).toFixed(2)} MB)`
    });
  }

  const ext = path.extname(norm).toLowerCase();
  if (BINARY_EXTS.has(ext) || typeof content !== 'string') return violations;

  for (const rule of PROPRIETARY_LICENSE_PATTERNS) {
    if (rule.re.test(content)) {
      violations.push({ id: rule.id, file: norm, detail: `Proprietary/non-redistributable vendor license detected` });
    }
  }

  for (const rule of SECRET_PATTERNS) {
    if (rule.re.test(content)) {
      violations.push({ id: rule.id, file: norm, detail: `Potential secret/token matched (${rule.id})` });
    }
  }

  // Skip synthetic self-test pattern files only for generic PII checks? No — check everywhere!
  for (const rule of PII_PATTERNS) {
    const m = content.match(rule.re);
    if (m) {
      violations.push({ id: rule.id, file: norm, detail: `Potential personal path/email leak (${rule.id})` });
    }
  }

  return violations;
}

function listRepoFiles(root) {
  try {
    const out = execSync('git ls-files -co --exclude-standard', { cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
    return out.split('\n').map(s => s.trim()).filter(Boolean).filter(rel => fs.existsSync(path.join(root, rel)));
  } catch {
    const res = [];
    const walk = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['.git', 'node_modules', 'graphify-out'].includes(ent.name)) continue;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full);
        else if (ent.isFile()) res.push(path.relative(root, full).replace(/\\/g, '/'));
      }
    };
    walk(root);
    return res;
  }
}

function runSelfTest() {
  let failed = 0;
  const expectBlock = (label, rel, content, expectedId, sizeBytes = 100) => {
    const v = auditEntry(rel, content, sizeBytes);
    if (!v.some(x => x.id === expectedId)) {
      console.error(`FAIL [${label}]: expected ${expectedId}, got ${JSON.stringify(v)}`);
      failed++;
    }
  };
  const expectAllow = (label, rel, content, sizeBytes = 100) => {
    const v = auditEntry(rel, content, sizeBytes);
    if (v.length > 0) {
      console.error(`FAIL [${label}]: expected clean, got ${JSON.stringify(v)}`);
      failed++;
    }
  };

  expectBlock('anthropic license', '03-skills/foo/LICENSE.txt', '\u00A9 2025 ' + 'Anthropic, PBC. ' + 'All rights reserved.', 'PROPRIETARY_ANTHROPIC_LICENSE');
  expectBlock('openai license', '03-skills/foo/LICENSE.txt', 'Copyright 2026 ' + 'OpenAI. ' + 'All rights reserved.', 'PROPRIETARY_OPENAI_LICENSE');
  expectBlock('no-extract clause', 'foo.txt', 'ADDITIONAL ' + 'RESTRICTIONS: ' + 'users ' + 'may not: ' + 'Extract ' + 'these materials from the Services', 'PROPRIETARY_NO_EXTRACT');
  expectBlock('vendor plugin path', '03-skills/' + 'plugin-skills/' + 'codex-plugins/foo.md', 'hello', 'VENDOR_PLUGIN_SKILLS');
  expectBlock('vendor cli variant path', '03-skills/' + 'cli-specific-variants/claude/synced/a.md', 'hello', 'VENDOR_CLI_VARIANTS');
  expectBlock('github token', 'config.txt', 'token=' + 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2', 'GITHUB_TOKEN');
  expectBlock('personal linux home', 'script.sh', 'cat /home/' + 'alice/.ssh/id_rsa', 'PERSONAL_HOME_LINUX');
  expectBlock('personal email', 'gitconfig', 'email = alice' + '@corp-domain.org', 'PERSONAL_EMAIL');
  expectBlock('oversized file', 'big.bin', null, 'FILE_TOO_LARGE', 3 * 1024 * 1024);

  expectAllow('clean MIT file', 'README.md', '# ai-sync\nMIT License\nPath: /home/user/.config\nEmail: you@example.com\n');
  expectAllow('clean original skill', '03-skills/canonical-agents-skills/strict-engineering-rules/SKILL.md', 'Strict engineering rules.');
  expectAllow('clean env example', '.env.example', 'API_KEY=CHANGE_ME');

  if (failed > 0) {
    console.error(`CLEAN-REPO SELF-TEST FAILED (${failed} failure(s))`);
    process.exit(1);
  }
  console.log('CLEAN-REPO SELF-TEST PASSED: 12/12 assertions OK');
  process.exit(0);
}

const args = process.argv.slice(2);
if (args.includes('--self-test')) {
  runSelfTest();
}

const files = listRepoFiles(REPO_ROOT);
let totalBytes = 0;
const allViolations = [];

for (const rel of files) {
  const full = path.join(REPO_ROOT, rel);
  let st;
  try {
    st = fs.lstatSync(full);
  } catch {
    continue;
  }
  if (!st.isFile()) continue;
  totalBytes += st.size;
  const ext = path.extname(rel).toLowerCase();
  const content = BINARY_EXTS.has(ext) ? null : fs.readFileSync(full, 'utf8');
  allViolations.push(...auditEntry(rel, content, st.size));
}

if (totalBytes > MAX_TOTAL_BYTES) {
  allViolations.push({
    id: 'REPO_TOO_LARGE',
    file: '.',
    detail: `Total repo size exceeds 15 MB budget (${(totalBytes / 1024 / 1024).toFixed(2)} MB across ${files.length} files)`
  });
}

if (allViolations.length > 0) {
  console.error(`CLEAN-REPO CHECK FAILED (${allViolations.length} violation(s)):`);
  for (const v of allViolations.slice(0, 40)) {
    console.error(`  - [${v.id}] ${v.file}: ${v.detail}`);
  }
  if (allViolations.length > 40) {
    console.error(`  ... +${allViolations.length - 40} more`);
  }
  process.exit(1);
}

console.log(`CLEAN-REPO CHECK PASSED: ${files.length} files, ${(totalBytes / 1024 / 1024).toFixed(2)} MB, 0 leaks, 0 proprietary vendor files`);
