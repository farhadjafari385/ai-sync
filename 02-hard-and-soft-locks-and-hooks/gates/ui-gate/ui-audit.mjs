#!/usr/bin/env node
/**
 * ui-audit — Global Enterprise UI Architecture & Anti-Wireframe Auditor (v3.0)
 * Runs ui-gate.mjs --audit-project on a single repository or every repo under a parent workspace.
 * Zero external dependencies — pure Node.js ESM.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditProject } from './ui-gate.mjs';

const args = process.argv.slice(2);
if (args.includes('-h') || args.includes('--help')) {
  console.log(`Usage:
  ui-audit [project-dir] [--json] [--no-fail]
  ui-audit --all-under <workspace-dir> [--json] [--no-fail]`);
  process.exit(0);
}

const jsonMode = args.includes('--json');
const noFail = args.includes('--no-fail');
const allIdx = args.indexOf('--all-under');

function pad(str, n) {
  const s = String(str);
  return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length);
}

if (allIdx !== -1) {
  const baseDir = path.resolve(args[allIdx + 1] || '.');
  if (!fs.existsSync(baseDir)) {
    console.error(`ui-audit: directory not found: ${baseDir}`);
    process.exit(1);
  }
  const repos = fs.readdirSync(baseDir, { withFileTypes: true })
    .filter(e => e.isDirectory() && !e.name.startsWith('.'))
    .map(e => path.join(baseDir, e.name))
    .sort();

  const reports = repos.map(r => auditProject(r));
  if (jsonMode) {
    console.log(JSON.stringify(reports, null, 2));
  } else {
    console.log(`Enterprise UI Architecture Audit (v3.0) — ${baseDir}\n`);
    console.log(`${pad('PROJECT', 18)} ${pad('APPS', 26)} ${pad('GRADE', 8)} ${pad('ERR', 5)} ${pad('WARN', 5)} TOP ISSUES`);
    console.log('-'.repeat(108));
    for (const rep of reports) {
      const name = path.basename(rep.root);
      const appsTxt = rep.apps.length ? rep.apps.map(a => a.path === '.' ? a.name : a.path).join(', ') : '(no web UI)';
      const top = rep.findings.slice(0, 3).map(f => f.rule).join(', ') || 'clean';
      console.log(`${pad(name, 18)} ${pad(appsTxt, 26)} ${pad(`${rep.grade} (${rep.score})`, 8)} ${pad(rep.errors, 5)} ${pad(rep.warnings, 5)} ${top}`);
    }
    console.log('');
    for (const rep of reports.filter(r => r.findings.length > 0)) {
      console.log(`=== ${path.basename(rep.root)} (${rep.grade} · ${rep.score}/100) ===`);
      for (const f of rep.findings) {
        console.log(`  [${f.severity === 'error' ? 'ERR ' : 'WARN'}][${f.rule}] ${f.target}: ${f.message}`);
      }
    }
  }
  const anyErr = reports.some(r => r.errors > 0);
  process.exit(!noFail && anyErr ? 1 : 0);
}

const target = args.find(a => !a.startsWith('-')) || '.';
const report = auditProject(target);
if (jsonMode) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`UI-AUDIT: ${path.basename(report.root)} (${report.root})`);
  if (report.apps.length === 0) {
    console.log('  No frontend web/mobile apps detected.');
  } else {
    console.log(`  Apps: ${report.apps.map(a => `${a.name} (${a.path})`).join(', ')}`);
    console.log(`  Grade: ${report.grade} (${report.score}/100) · ${report.errors} error(s), ${report.warnings} warning(s)`);
    for (const f of report.findings) {
      console.log(`  - [${f.severity === 'error' ? 'ERR ' : 'WARN'}][${f.rule}] ${f.target}: ${f.message}`);
    }
  }
}
process.exit(!noFail && report.errors > 0 ? 1 : 0);
