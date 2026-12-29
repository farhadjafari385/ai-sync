#!/usr/bin/env node
/**
 * Zero-dependency HTML Test & Verification Report Generator.
 * Produces self-contained, accessible, responsive, ui-gate-compliant HTML reports
 * for anything from a single API request to a full cross-service E2E test suite.
 *
 * Usage:
 *   node generate-test-report.mjs --out <report.html> [--input <spec.json>]
 *   cat spec.json | node generate-test-report.mjs --out <report.html>
 *   node generate-test-report.mjs --self-test
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function redactSensitive(value) {
  let s = String(value ?? '');
  s = s.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '<REDACTED PRIVATE KEY>');
  s = s.replace(/(Authorization\s*:\s*Bearer\s+)[^\s"'`<>]+/gi, '$1<REDACTED>');
  s = s.replace(/(\bBearer\s+)[A-Za-z0-9._~+/=-]{12,}/g, '$1<REDACTED>');
  s = s.replace(/((?:Set-)?Cookie\s*:\s*)[^\r\n]+/gi, '$1<REDACTED>');
  s = s.replace(/((?:x-api-key|api-key|x-auth-token)\s*:\s*)[^\s"'`<>\r\n]+/gi, '$1<REDACTED>');
  s = s.replace(/\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{16,}|xox[baprs]-[A-Za-z0-9-]{16,})\b/g, '<REDACTED>');
  return s;
}

function escapeSensitive(value) {
  return escapeHtml(redactSensitive(value));
}

function normalizeStatus(raw) {
  if (raw === undefined || raw === null) return 'skip';
  const s = String(raw).trim().toLowerCase();
  if (s === 'pass' || s === 'passed' || s === 'ok') return 'pass';
  if (s === 'fail' || s === 'failed' || s === 'error') return 'fail';
  if (s === 'warn' || s === 'warning' || s === 'partial') return 'warn';
  if (s === 'skip' || s === 'skipped' || s === 'pending') return 'skip';
  return 'skip';
}

function statusLabel(s) {
  if (s === 'pass') return 'Pass';
  if (s === 'fail') return 'Fail';
  if (s === 'warn') return 'Warn';
  return 'Skip';
}

function formatDuration(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatTimestamp(raw) {
  const d = raw ? new Date(raw) : new Date();
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
}

const ICONS = {
  pass: '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6.25"/><path d="M5.25 8.15L7.1 10l3.7-4"/></svg>',
  fail: '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6.25"/><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"/></svg>',
  warn: '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2L14.2 13H1.8L8 2.2z"/><path d="M8 6.2v3.2M8 11.4v.1"/></svg>',
  skip: '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6.25"/><path d="M5.5 8h5"/></svg>',
  shield: '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.8l5 2v4c0 3.2-2.1 5.4-5 6.4-2.9-1-5-3.2-5-6.4v-4l5-2z"/><path d="M5.8 8.2L7.3 9.7l3-3.2"/></svg>',
  terminal: '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1.75"/><path d="M4.75 6.25L7 8.25l-2.25 2M8.25 10.25h3"/></svg>',
  arrow: '<svg class="icon icon-arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.25 8h9.5M9.25 4.5L12.75 8l-3.5 3.5"/></svg>',
  sun: '<svg class="icon icon-sun" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="2.75"/><path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.58 3.58l1.06 1.06M11.36 11.36l1.06 1.06M12.42 3.58l-1.06 1.06M4.64 11.36l-1.06 1.06"/></svg>',
  moon: '<svg class="icon icon-moon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.2 9.9A5.5 5.5 0 0 1 6.1 2.8a5.6 5.6 0 1 0 7.1 7.1z"/></svg>',
};

function computeSummary(tests, securityChecks, services, explicitVerdict) {
  const counts = { total: tests.length, pass: 0, fail: 0, warn: 0, skip: 0, durationMs: 0 };
  for (const t of tests) {
    const s = normalizeStatus(t.status);
    if (s === 'pass') counts.pass++;
    else if (s === 'fail') counts.fail++;
    else if (s === 'warn') counts.warn++;
    else counts.skip++;
    if (typeof t.durationMs === 'number' && Number.isFinite(t.durationMs) && t.durationMs > 0) {
      counts.durationMs += t.durationMs;
    }
  }
  const secFails = securityChecks.filter(c => normalizeStatus(c.status) === 'fail').length;
  const secWarns = securityChecks.filter(c => normalizeStatus(c.status) === 'warn').length;
  const svcList = Array.isArray(services) ? services : [];
  const svcFails = svcList.filter(s => normalizeStatus(s.status) === 'fail').length;
  const svcWarns = svcList.filter(s => normalizeStatus(s.status) === 'warn').length;

  let computed;
  if (counts.fail > 0 || secFails > 0 || svcFails > 0) {
    computed = 'FAIL';
  } else if (
    counts.total === 0 ||
    counts.pass === 0 ||
    counts.skip > 0 ||
    counts.warn > 0 ||
    secWarns > 0 ||
    svcWarns > 0
  ) {
    computed = 'PARTIAL';
  } else {
    computed = 'PASS';
  }

  // Explicit verdict may only make the outcome stricter (PASS -> PARTIAL/FAIL, PARTIAL -> FAIL),
  // never mask failures or incomplete suites as PASS.
  const rank = { PASS: 0, PARTIAL: 1, FAIL: 2 };
  const explicit = String(explicitVerdict ?? '').trim().toUpperCase();
  const verdict = Object.prototype.hasOwnProperty.call(rank, explicit) && rank[explicit] > rank[computed]
    ? explicit
    : computed;
  return { counts, verdict };
}

function renderReport(spec) {
  const title = spec.title || 'Test & Verification Report';
  const subtitle = spec.subtitle || '';
  const project = spec.project || '';
  const environment = spec.environment || 'Local / Verification';
  const generatedAt = formatTimestamp(spec.generatedAt);
  const summaryText = spec.summary || '';
  const howItWorks = spec.howItWorks && typeof spec.howItWorks === 'object' ? spec.howItWorks : null;
  const services = Array.isArray(spec.services) ? spec.services : [];
  const tests = Array.isArray(spec.tests) ? spec.tests : [];
  const securityChecks = Array.isArray(spec.securityChecks) ? spec.securityChecks : [];
  const notYetVerified = Array.isArray(spec.notYetVerified) ? spec.notYetVerified : [];
  const handoff = spec.handoff && typeof spec.handoff === 'object' ? spec.handoff : null;

  const { counts, verdict } = computeSummary(tests, securityChecks, services, spec.verdict);
  const verdictClass = verdict === 'PASS' ? 'pass' : verdict === 'FAIL' ? 'fail' : 'warn';
  const verdictIcon = verdict === 'PASS' ? ICONS.pass : verdict === 'FAIL' ? ICONS.fail : ICONS.warn;
  const passPct = counts.total > 0 ? Math.round((counts.pass / counts.total) * 100) : 0;

  const servicesHtml = services.length > 0 ? `
    <section class="panel" aria-labelledby="services-heading">
      <div class="section-head">
        <h2 id="services-heading">Components &amp; Services</h2>
        <span class="meta-count">${services.length} checked</span>
      </div>
      <div class="service-grid">
        ${services.map(svc => {
          const st = normalizeStatus(svc.status);
          return `<article class="service-card status-${st}">
            <div class="service-top">
              <strong class="service-name">${escapeHtml(svc.name)}</strong>
              <span class="status-tag status-${st}">${ICONS[st]}${statusLabel(st)}</span>
            </div>
            ${svc.role ? `<p class="service-role">${escapeHtml(svc.role)}</p>` : ''}
            ${svc.target ? `<code class="service-target">${escapeHtml(svc.target)}</code>` : ''}
          </article>`;
        }).join('\n        ')}
      </div>
    </section>` : '';

  const howItWorksHtml = howItWorks && (howItWorks.overview || (Array.isArray(howItWorks.flow) && howItWorks.flow.length > 0)) ? `
    <section class="panel" aria-labelledby="flow-heading">
      <div class="section-head">
        <h2 id="flow-heading">How It Works</h2>
      </div>
      ${howItWorks.overview ? `<p class="prose">${escapeHtml(howItWorks.overview)}</p>` : ''}
      ${Array.isArray(howItWorks.flow) && howItWorks.flow.length > 0 ? `
      <ol class="flow-list">
        ${howItWorks.flow.map((item, idx) => `
        <li class="flow-step">
          <span class="flow-num">${idx + 1}</span>
          <div class="flow-body">
            <div class="flow-title-row">
              <strong>${escapeHtml(item.step)}</strong>
              ${item.actor ? `<span class="actor-label">${escapeHtml(item.actor)}</span>` : ''}
            </div>
            <p>${escapeHtml(item.detail)}</p>
          </div>
        </li>`).join('')}
      </ol>` : ''}
    </section>` : '';

  const testsHtml = `
    <section class="panel" aria-labelledby="tests-heading">
      <div class="section-head section-head-wrap">
        <div>
          <h2 id="tests-heading">Test Evidence &amp; Results</h2>
          <p class="section-sub">Expand any row to inspect commands, requests, responses, and verification notes.</p>
        </div>
        <nav class="filter-bar" aria-label="Filter test results">
          <button type="button" class="filter-btn is-active" data-filter="all" aria-pressed="true">All (${counts.total})</button>
          <button type="button" class="filter-btn" data-filter="pass" aria-pressed="false">Passed (${counts.pass})</button>
          <button type="button" class="filter-btn" data-filter="fail" aria-pressed="false">Failed (${counts.fail})</button>
          ${counts.warn > 0 ? `<button type="button" class="filter-btn" data-filter="warn" aria-pressed="false">Warn (${counts.warn})</button>` : ''}
          <button type="button" class="filter-btn" data-filter="skip" aria-pressed="false">Skipped (${counts.skip})</button>
        </nav>
      </div>
      <div class="test-list" id="test-list">
        ${tests.length === 0 ? '<p class="empty-state">No individual test entries were provided.</p>' : tests.map((t, idx) => {
          const st = normalizeStatus(t.status);
          const id = t.id || `T-${String(idx + 1).padStart(2, '0')}`;
          const dur = formatDuration(t.durationMs);
          const hasEvidence = Boolean(t.command || t.request || t.response || t.notes || t.target);
          const isOpen = st === 'fail';
          return `
        <details class="test-item status-${st}" data-status="${st}"${isOpen ? ' open' : ''}>
          <summary class="test-summary">
            <span class="status-tag status-${st}">${ICONS[st]}${statusLabel(st)}</span>
            <span class="test-id">${escapeHtml(id)}</span>
            <span class="test-name">${escapeHtml(t.name)}</span>
            <span class="test-meta">
              ${t.method ? `<code class="http-method">${escapeHtml(t.method)}</code>` : ''}
              ${typeof t.httpStatus === 'number' ? `<code class="http-code">HTTP ${escapeHtml(t.httpStatus)}</code>` : ''}
              ${t.category ? `<span class="cat-label">${escapeHtml(t.category)}</span>` : ''}
              ${dur ? `<span class="dur-label">${escapeHtml(dur)}</span>` : ''}
            </span>
          </summary>
          ${hasEvidence ? `
          <div class="test-evidence">
            ${t.target ? `<div class="kv-line"><span class="kv-key">Target</span><code>${escapeSensitive(t.target)}</code></div>` : ''}
            ${t.notes ? `<p class="evidence-note">${escapeSensitive(t.notes)}</p>` : ''}
            ${t.command ? `<div class="code-block"><div class="code-label">${ICONS.terminal}<span>Command</span></div><pre><code>${escapeSensitive(t.command)}</code></pre></div>` : ''}
            ${t.request ? `<div class="code-block"><div class="code-label"><span>Request</span></div><pre><code>${escapeSensitive(t.request)}</code></pre></div>` : ''}
            ${t.response ? `<div class="code-block"><div class="code-label"><span>Observed Output / Response</span></div><pre><code>${escapeSensitive(t.response)}</code></pre></div>` : ''}
          </div>` : ''}
        </details>`;
        }).join('')}
      </div>
    </section>`;

  const securityHtml = securityChecks.length > 0 ? `
    <section class="panel" aria-labelledby="security-heading">
      <div class="section-head">
        <h2 id="security-heading">${ICONS.shield}<span>Security Checks</span></h2>
        <span class="meta-count">${securityChecks.length} evaluated</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Check</th>
              <th scope="col">Status</th>
              <th scope="col">Observed Detail</th>
            </tr>
          </thead>
          <tbody>
            ${securityChecks.map(c => {
              const st = normalizeStatus(c.status);
              return `<tr>
              <td class="cell-strong">${escapeHtml(c.check)}</td>
              <td><span class="status-tag status-${st}">${ICONS[st]}${statusLabel(st)}</span></td>
              <td>${escapeHtml(c.detail || '')}</td>
            </tr>`;
            }).join('\n            ')}
          </tbody>
        </table>
      </div>
    </section>` : '';

  const notVerifiedHtml = notYetVerified.length > 0 ? `
    <section class="panel panel-warn" aria-labelledby="unverified-heading">
      <div class="section-head">
        <h2 id="unverified-heading">${ICONS.warn}<span>Not Yet Verified</span></h2>
      </div>
      <ul class="clean-list">
        ${notYetVerified.map(item => `<li>${escapeHtml(item)}</li>`).join('\n        ')}
      </ul>
    </section>` : '';

  const handoffHtml = handoff && (handoff.summary || (Array.isArray(handoff.contracts) && handoff.contracts.length > 0) || (Array.isArray(handoff.actions) && handoff.actions.length > 0)) ? `
    <section class="panel" aria-labelledby="handoff-heading">
      <div class="section-head section-head-wrap">
        <h2 id="handoff-heading">${ICONS.arrow}<span>Cross-Team Handoff</span></h2>
        ${Array.isArray(handoff.teams) && handoff.teams.length > 0 ? `<div class="team-list">${handoff.teams.map(t => `<span class="team-tag">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
      </div>
      ${handoff.summary ? `<p class="prose">${escapeHtml(handoff.summary)}</p>` : ''}
      ${Array.isArray(handoff.contracts) && handoff.contracts.length > 0 ? `
      <dl class="contract-grid">
        ${handoff.contracts.map(c => `<div class="contract-row"><dt>${escapeHtml(c.label)}</dt><dd><code>${escapeHtml(c.value)}</code></dd></div>`).join('\n        ')}
      </dl>` : ''}
      ${Array.isArray(handoff.actions) && handoff.actions.length > 0 ? `
      <ul class="clean-list">
        ${handoff.actions.map(a => `<li>${escapeHtml(a)}</li>`).join('\n        ')}
      </ul>` : ''}
    </section>` : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      --bg: #f6f4ef;
      --surface: #ffffff;
      --surface-muted: #eeebe4;
      --ink: #171614;
      --ink-muted: #524f49;
      --border: #ddd8cf;
      --border-strong: #c8c1b5;
      --accent: #0f766e;
      --accent-soft: #e6f4f2;
      --accent-ink: #0b524c;
      --pass: #166534;
      --pass-bg: #e8f5ec;
      --pass-border: #b6dec2;
      --fail: #991b1b;
      --fail-bg: #fbeaea;
      --fail-border: #e9bcbc;
      --warn: #92400e;
      --warn-bg: #fef4e2;
      --warn-border: #ebd0a0;
      --skip: #44403c;
      --skip-bg: #efede8;
      --skip-border: #d6d1c8;
      --code-bg: #1c1b18;
      --code-ink: #f4f2ec;
      --code-border: #32302b;
      --shadow-sm: 0 1px 2px rgba(23, 22, 20, 0.05);
      --focus-ring: #0f766e;
      --font-display: 'Space Grotesk', 'Plus Jakarta Sans', 'Avenir Next', 'Segoe UI', system-ui, sans-serif;
      --font-body: 'IBM Plex Sans', 'DM Sans', 'Segoe UI', system-ui, sans-serif;
      --font-mono: 'JetBrains Mono', 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      --radius: 10px;
      --radius-sm: 6px;
    }

    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #121210;
        --surface: #1a1917;
        --surface-muted: #23221f;
        --ink: #f2f0ea;
        --ink-muted: #a9a49a;
        --border: #2f2d28;
        --border-strong: #434039;
        --accent: #2dd4bf;
        --accent-soft: #132c2a;
        --accent-ink: #7eeadf;
        --pass: #6ee7a0;
        --pass-bg: #11261a;
        --pass-border: #234d34;
        --fail: #fca5a5;
        --fail-bg: #2b1414;
        --fail-border: #592626;
        --warn: #fcd38d;
        --warn-bg: #2b2010;
        --warn-border: #573e1c;
        --skip: #c7c2b8;
        --skip-bg: #242320;
        --skip-border: #3a3833;
        --code-bg: #0f0f0d;
        --code-ink: #ece9e1;
        --code-border: #2a2924;
        --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
        --focus-ring: #2dd4bf;
      }
    }

    [data-theme="light"] {
      --bg: #f6f4ef;
      --surface: #ffffff;
      --surface-muted: #eeebe4;
      --ink: #171614;
      --ink-muted: #524f49;
      --border: #ddd8cf;
      --border-strong: #c8c1b5;
      --accent: #0f766e;
      --accent-soft: #e6f4f2;
      --accent-ink: #0b524c;
      --pass: #166534;
      --pass-bg: #e8f5ec;
      --pass-border: #b6dec2;
      --fail: #991b1b;
      --fail-bg: #fbeaea;
      --fail-border: #e9bcbc;
      --warn: #92400e;
      --warn-bg: #fef4e2;
      --warn-border: #ebd0a0;
      --skip: #44403c;
      --skip-bg: #efede8;
      --skip-border: #d6d1c8;
      --code-bg: #1c1b18;
      --code-ink: #f4f2ec;
      --code-border: #32302b;
      --shadow-sm: 0 1px 2px rgba(23, 22, 20, 0.05);
      --focus-ring: #0f766e;
    }

    [data-theme="dark"] {
      --bg: #121210;
      --surface: #1a1917;
      --surface-muted: #23221f;
      --ink: #f2f0ea;
      --ink-muted: #a9a49a;
      --border: #2f2d28;
      --border-strong: #434039;
      --accent: #2dd4bf;
      --accent-soft: #132c2a;
      --accent-ink: #7eeadf;
      --pass: #6ee7a0;
      --pass-bg: #11261a;
      --pass-border: #234d34;
      --fail: #fca5a5;
      --fail-bg: #2b1414;
      --fail-border: #592626;
      --warn: #fcd38d;
      --warn-bg: #2b2010;
      --warn-border: #573e1c;
      --skip: #c7c2b8;
      --skip-bg: #242320;
      --skip-border: #3a3833;
      --code-bg: #0f0f0d;
      --code-ink: #ece9e1;
      --code-border: #2a2924;
      --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
      --focus-ring: #2dd4bf;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html {
      font-size: 16px;
      scroll-behavior: smooth;
    }

    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: var(--font-body);
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }

    :focus-visible {
      outline: 2px solid var(--focus-ring);
      outline-offset: 2px;
    }

    .shell {
      max-width: 1080px;
      margin: 0 auto;
      padding: 28px 20px 48px;
    }

    .report-header {
      background: var(--surface);
      border: 1px solid var(--border);
      border-top: 3px solid var(--accent);
      border-radius: var(--radius);
      padding: 24px 28px;
      box-shadow: var(--shadow-sm);
    }

    .header-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }

    .header-titles {
      min-width: 0;
      flex: 1;
    }

    .eyebrow {
      margin: 0 0 6px;
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--accent-ink);
    }

    h1 {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(1.5rem, 2.8vw, 2.05rem);
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1.2;
      overflow-wrap: anywhere;
    }

    .subtitle {
      margin: 8px 0 0;
      font-size: 0.95rem;
      color: var(--ink-muted);
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }

    .verdict-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      font-size: 0.8125rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      white-space: nowrap;
    }

    .verdict-chip.status-pass {
      color: var(--pass);
      background: var(--pass-bg);
      border-color: var(--pass-border);
    }

    .verdict-chip.status-fail {
      color: var(--fail);
      background: var(--fail-bg);
      border-color: var(--fail-border);
    }

    .verdict-chip.status-warn {
      color: var(--warn);
      background: var(--warn-bg);
      border-color: var(--warn-border);
    }

    .theme-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: var(--surface-muted);
      color: var(--ink);
      cursor: pointer;
    }

    .theme-btn:hover {
      border-color: var(--border-strong);
    }

    .theme-btn .icon-sun {
      display: none;
    }

    [data-theme="dark"] .theme-btn .icon-sun {
      display: block;
    }

    [data-theme="dark"] .theme-btn .icon-moon {
      display: none;
    }

    .meta-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 20px;
      margin-top: 16px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      font-size: 0.8125rem;
      color: var(--ink-muted);
    }

    .meta-item strong {
      color: var(--ink);
      font-weight: 600;
    }

    .summary-prose {
      margin: 14px 0 0;
      font-size: 0.95rem;
      color: var(--ink);
      max-width: 78ch;
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin: 16px 0 0;
    }

    .kpi-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 16px 18px;
      box-shadow: var(--shadow-sm);
    }

    .kpi-label {
      margin: 0;
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--ink-muted);
    }

    .kpi-value {
      margin: 6px 0 0;
      font-family: var(--font-display);
      font-size: 1.7rem;
      font-weight: 700;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
    }

    .kpi-card.is-pass .kpi-value {
      color: var(--pass);
    }

    .kpi-card.is-fail .kpi-value {
      color: var(--fail);
    }

    .kpi-note {
      margin: 4px 0 0;
      font-size: 0.75rem;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
    }

    main {
      display: flex;
      flex-direction: column;
      gap: 16px;
      margin-top: 16px;
    }

    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 20px 24px;
      box-shadow: var(--shadow-sm);
      min-width: 0;
    }

    .panel-warn {
      border-left: 3px solid var(--warn);
    }

    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }

    .section-head-wrap {
      flex-wrap: wrap;
      align-items: flex-end;
    }

    h2 {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.125rem;
      font-weight: 700;
      letter-spacing: -0.015em;
    }

    .section-sub {
      margin: 4px 0 0;
      font-size: 0.8125rem;
      color: var(--ink-muted);
    }

    .meta-count {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .prose {
      margin: 0 0 12px;
      font-size: 0.9375rem;
      color: var(--ink);
      max-width: 78ch;
    }

    .icon {
      width: 15px;
      height: 15px;
      flex-shrink: 0;
    }

    .status-tag {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      font-size: 0.75rem;
      font-weight: 600;
      white-space: nowrap;
    }

    .status-tag.status-pass {
      color: var(--pass);
      background: var(--pass-bg);
      border-color: var(--pass-border);
    }

    .status-tag.status-fail {
      color: var(--fail);
      background: var(--fail-bg);
      border-color: var(--fail-border);
    }

    .status-tag.status-warn {
      color: var(--warn);
      background: var(--warn-bg);
      border-color: var(--warn-border);
    }

    .status-tag.status-skip {
      color: var(--skip);
      background: var(--skip-bg);
      border-color: var(--skip-border);
    }

    .service-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
    }

    .service-card {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 12px 14px;
      background: var(--bg);
      min-width: 0;
    }

    .service-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .service-name {
      font-size: 0.9rem;
      overflow-wrap: anywhere;
    }

    .service-role {
      margin: 6px 0 0;
      font-size: 0.8125rem;
      color: var(--ink-muted);
    }

    .service-target {
      display: block;
      margin-top: 8px;
      font-family: var(--font-mono);
      font-size: 0.75rem;
      color: var(--accent-ink);
      overflow-wrap: anywhere;
    }

    .flow-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .flow-step {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--bg);
    }

    .flow-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--accent-soft);
      color: var(--accent-ink);
      font-family: var(--font-mono);
      font-size: 0.75rem;
      font-weight: 700;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }

    .flow-body {
      min-width: 0;
      flex: 1;
    }

    .flow-title-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .actor-label {
      font-family: var(--font-mono);
      font-size: 0.75rem;
      color: var(--ink-muted);
      background: var(--surface-muted);
      padding: 1px 6px;
      border-radius: 4px;
    }

    .flow-body p {
      margin: 4px 0 0;
      font-size: 0.875rem;
      color: var(--ink-muted);
      overflow-wrap: anywhere;
    }

    .filter-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .filter-btn {
      padding: 5px 11px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--ink-muted);
      font-family: var(--font-body);
      font-size: 0.8125rem;
      font-weight: 600;
      cursor: pointer;
      font-variant-numeric: tabular-nums;
    }

    .filter-btn:hover {
      color: var(--ink);
      border-color: var(--border-strong);
    }

    .filter-btn.is-active {
      background: var(--accent-soft);
      color: var(--accent-ink);
      border-color: var(--accent);
    }

    .test-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .test-item {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--bg);
      overflow: hidden;
    }

    .test-item.is-hidden {
      display: none;
    }

    .test-item.status-fail {
      border-color: var(--fail-border);
    }

    .test-summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 10px;
      padding: 11px 14px;
      cursor: pointer;
      list-style: none;
      font-size: 0.875rem;
    }

    .test-summary::-webkit-details-marker {
      display: none;
    }

    .test-summary:hover {
      background: var(--surface-muted);
    }

    .test-id {
      font-family: var(--font-mono);
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .test-name {
      flex: 1 1 200px;
      font-weight: 600;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .test-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-left: auto;
    }

    .http-method,
    .http-code {
      font-family: var(--font-mono);
      font-size: 0.75rem;
      padding: 1px 6px;
      border-radius: 4px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      font-variant-numeric: tabular-nums;
    }

    .cat-label,
    .dur-label {
      font-size: 0.75rem;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .test-evidence {
      padding: 12px 14px 14px;
      border-top: 1px solid var(--border);
      background: var(--surface);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .kv-line {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 10px;
      font-size: 0.8125rem;
      align-items: baseline;
    }

    .kv-key {
      font-weight: 600;
      color: var(--ink-muted);
    }

    .kv-line code {
      font-family: var(--font-mono);
      font-size: 0.75rem;
      overflow-wrap: anywhere;
    }

    .evidence-note {
      margin: 0;
      font-size: 0.875rem;
      color: var(--ink);
    }

    .code-block {
      border: 1px solid var(--code-border);
      border-radius: var(--radius-sm);
      overflow: hidden;
      background: var(--code-bg);
      color: var(--code-ink);
    }

    .code-label {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      border-bottom: 1px solid var(--code-border);
      font-family: var(--font-mono);
      font-size: 0.75rem;
      color: var(--code-ink);
    }

    .code-block pre {
      margin: 0;
      padding: 10px 12px;
      overflow-x: auto;
      font-family: var(--font-mono);
      font-size: 0.75rem;
      line-height: 1.5;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .table-wrap {
      overflow-x: auto;
    }

    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.875rem;
    }

    .data-table th,
    .data-table td {
      padding: 10px 12px;
      text-align: left;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }

    .data-table th {
      font-size: 0.75rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ink-muted);
    }

    .cell-strong {
      font-weight: 600;
    }

    .clean-list {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 0.875rem;
    }

    .clean-list li {
      overflow-wrap: anywhere;
    }

    .team-list {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .team-tag {
      padding: 2px 8px;
      border-radius: 4px;
      background: var(--accent-soft);
      color: var(--accent-ink);
      font-size: 0.75rem;
      font-weight: 600;
    }

    .contract-grid {
      margin: 0 0 12px;
      display: grid;
      grid-template-columns: 1fr;
      gap: 8px;
    }

    .contract-row {
      display: grid;
      grid-template-columns: 180px minmax(0, 1fr);
      gap: 8px 14px;
      padding: 8px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--bg);
      font-size: 0.8125rem;
    }

    .contract-row dt {
      font-weight: 600;
      color: var(--ink-muted);
    }

    .contract-row dd {
      margin: 0;
      min-width: 0;
    }

    .contract-row code {
      font-family: var(--font-mono);
      font-size: 0.75rem;
      overflow-wrap: anywhere;
    }

    .empty-state {
      margin: 0;
      font-size: 0.875rem;
      color: var(--ink-muted);
    }

    .report-footer {
      margin-top: 24px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.75rem;
      color: var(--ink-muted);
    }

    @media (max-width: 768px) {
      .shell {
        padding: 16px 14px 36px;
      }

      .report-header,
      .panel {
        padding: 16px;
      }

      .kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .header-top {
        flex-direction: column;
      }

      .test-meta {
        margin-left: 0;
        width: 100%;
      }

      .contract-row {
        grid-template-columns: 1fr;
      }
    }

    @media (max-width: 480px) {
      .shell {
        padding: 12px 10px 28px;
      }

      .kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      .kpi-card {
        padding: 12px;
      }

      .kpi-value {
        font-size: 1.4rem;
      }
    }
  </style>
</head>
<body>
  <div class="shell">
    <header class="report-header">
      <div class="header-top">
        <div class="header-titles">
          <p class="eyebrow">Strict Engineering Rules &middot; Verification Report</p>
          <h1>${escapeHtml(title)}</h1>
          ${subtitle ? `<p class="subtitle">${escapeHtml(subtitle)}</p>` : ''}
        </div>
        <div class="header-actions">
          <span class="verdict-chip status-${verdictClass}">${verdictIcon}${escapeHtml(verdict)}</span>
          <button type="button" class="theme-btn" id="theme-toggle" aria-label="Toggle color theme" title="Toggle light/dark theme">
            ${ICONS.sun}${ICONS.moon}
          </button>
        </div>
      </div>
      <div class="meta-strip">
        ${project ? `<span class="meta-item"><strong>Project:</strong> ${escapeHtml(project)}</span>` : ''}
        <span class="meta-item"><strong>Environment:</strong> ${escapeHtml(environment)}</span>
        <span class="meta-item"><strong>Generated:</strong> ${escapeHtml(generatedAt)}</span>
      </div>
      ${summaryText ? `<p class="summary-prose">${escapeHtml(summaryText)}</p>` : ''}
    </header>

    <section class="kpi-grid" aria-label="Test summary metrics">
      <article class="kpi-card">
        <p class="kpi-label">Total Checks</p>
        <p class="kpi-value">${counts.total}</p>
        <p class="kpi-note">${counts.durationMs > 0 ? escapeHtml(formatDuration(counts.durationMs)) : 'Recorded run'}</p>
      </article>
      <article class="kpi-card is-pass">
        <p class="kpi-label">Passed</p>
        <p class="kpi-value">${counts.pass}</p>
        <p class="kpi-note">${passPct}% pass rate</p>
      </article>
      <article class="kpi-card${counts.fail > 0 ? ' is-fail' : ''}">
        <p class="kpi-label">Failed</p>
        <p class="kpi-value">${counts.fail}</p>
        <p class="kpi-note">${counts.fail === 0 ? 'Zero failures' : 'Needs attention'}</p>
      </article>
      <article class="kpi-card">
        <p class="kpi-label">Skipped / Warn</p>
        <p class="kpi-value">${counts.skip + counts.warn}</p>
        <p class="kpi-note">${counts.warn > 0 ? `${counts.warn} warn &middot; ${counts.skip} skipped` : `${securityChecks.length} security checks`}</p>
      </article>
    </section>

    <main>
      ${servicesHtml}
      ${howItWorksHtml}
      ${testsHtml}
      ${securityHtml}
      ${notVerifiedHtml}
      ${handoffHtml}
    </main>

    <footer class="report-footer">
      <span>Generated by strict-engineering-rules report utility</span>
      <span>${escapeHtml(generatedAt)}</span>
    </footer>
  </div>

  <script>
    (function () {
      var root = document.documentElement;
      var toggle = document.getElementById('theme-toggle');
      if (toggle) {
        toggle.addEventListener('click', function () {
          var current = root.getAttribute('data-theme');
          if (!current) {
            current = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
          }
          root.setAttribute('data-theme', current === 'dark' ? 'light' : 'dark');
        });
      }

      var buttons = document.querySelectorAll('.filter-btn');
      var items = document.querySelectorAll('.test-item');
      buttons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var filter = btn.getAttribute('data-filter');
          buttons.forEach(function (other) {
            var active = other === btn;
            other.classList.toggle('is-active', active);
            other.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          items.forEach(function (item) {
            var match = filter === 'all' || item.getAttribute('data-status') === filter;
            item.classList.toggle('is-hidden', !match);
          });
        });
      });
    })();
  </script>
</body>
</html>
`;
}

function runSelfTest() {
  const sample = {
    title: 'Smoke <script>xss()</script> & "Report"',
    subtitle: "Checks escaping 'quotes' and semantic layout",
    project: 'self-test',
    environment: 'local',
    summary: 'Validates escaping, semantic landmarks, responsive CSS, and PASS/FAIL math.',
    services: [{ name: 'API', role: 'REST endpoint', target: '/api/v1/health', status: 'pass' }],
    howItWorks: {
      overview: 'Client calls API and verifies JSON status.',
      flow: [{ step: 'Send GET', actor: 'client', detail: 'Verify HTTP 200 and schema.' }],
    },
    tests: [
      {
        id: 'T-01',
        name: 'Escapes <img src=x onerror=x> safely',
        category: 'security',
        status: 'pass',
        durationMs: 42,
        method: 'GET',
        httpStatus: 200,
        command: 'curl -sS https://example.test/api/v1/health',
        response: '{"ok":true,"echo":"<script>nope</script>"}',
      },
      {
        id: 'T-02',
        name: 'Handles skipped case',
        category: 'e2e',
        status: 'skip',
        notes: 'External sandbox not connected.',
      },
    ],
    securityChecks: [{ check: 'XSS escaping', status: 'pass', detail: 'Raw tags escaped.' }],
    notYetVerified: ['Live production traffic'],
    handoff: {
      teams: ['Frontend', 'QA'],
      summary: 'Use GET /api/v1/health.',
      contracts: [{ label: 'Endpoint', value: 'GET /api/v1/health -> 200 { ok: true }' }],
      actions: ['Run smoke check after deploy.'],
    },
  };

  const html = renderReport(sample);
  assert.ok(!html.includes('<script>xss()</script>'), 'title XSS must be escaped');
  assert.ok(!html.includes('<script>nope</script>'), 'response XSS must be escaped');
  assert.ok(!html.includes('<img src=x onerror=x>'), 'test name XSS must be escaped');
  assert.ok(html.includes('&lt;script&gt;xss()&lt;/script&gt;'), 'escaped title expected');
  assert.ok(html.includes('&amp; &quot;Report&quot;'), 'escaped amp/quote expected');
  assert.ok(html.includes('&#39;quotes&#39;'), 'escaped single quote expected');
  assert.ok(html.includes('<header') && html.includes('<main>') && html.includes('<footer'), 'semantic landmarks required');
  assert.ok(html.includes(':root {') && html.includes('@media (max-width: 768px)'), 'tokens and media rules required');
  assert.ok(html.includes('PARTIAL'), 'pass + skip without explicit verdict should yield PARTIAL');
  assert.ok(!/\sstyle="/.test(html), 'zero inline style attributes allowed');

  // Strict verdict & redaction invariants
  assert.equal(normalizeStatus(undefined), 'skip', 'missing status must default to skip, never pass');
  assert.equal(computeSummary([{ status: 'skip' }], [], [], 'PASS').verdict, 'PARTIAL', 'all-skip suite must never yield PASS');
  const warnHtml = renderReport({ title: 'Warn Suite', verdict: 'PASS', tests: [{ name: 'Slow check', status: 'warn' }] });
  assert.ok(warnHtml.includes('status-warn">') && warnHtml.includes('PARTIAL'), 'all-warn suite must yield PARTIAL');
  assert.ok(warnHtml.includes('data-filter="warn"'), 'warn filter button must render when warn tests exist');
  assert.equal(
    computeSummary([{ status: 'fail' }], [], [], 'PASS').verdict,
    'FAIL',
    'explicit PASS must never override failed test'
  );
  assert.equal(
    computeSummary([{ status: 'pass' }], [{ check: 'Auth', status: 'fail' }], [], 'PASS').verdict,
    'FAIL',
    'explicit PASS must never override failed security check'
  );
  assert.equal(
    computeSummary([{ status: 'pass' }], [], [{ name: 'API', status: 'fail' }], 'PASS').verdict,
    'FAIL',
    'explicit PASS must never override failed service'
  );
  const fakeGhTok = 'ghp_' + '1234567890abcdefghij123456';
  const redactedHtml = renderReport({
    title: 'Redaction Check',
    tests: [{
      name: 'Auth header test',
      status: 'pass',
      command: 'curl -H "Authorization: Bearer super_secret_token_999999" -H "Cookie: session=abc123456" https://example.test',
      response: JSON.stringify({ token: fakeGhTok }),
    }],
  });
  assert.ok(!redactedHtml.includes('super_secret_token_999999'), 'Bearer token must be redacted');
  assert.ok(!redactedHtml.includes('session=abc123456'), 'Cookie header must be redacted');
  assert.ok(!redactedHtml.includes(fakeGhTok), 'API token prefix must be redacted');
  assert.ok(redactedHtml.includes('&lt;REDACTED&gt;'), 'redacted marker must be rendered safely');

  console.log('STRICT-REPORT SELF-TEST PASSED: 21/21 assertions OK');
}

function parseArgs(argv) {
  const args = { input: '', out: '', selfTest: false };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '--self-test') args.selfTest = true;
    else if (tok === '--input') args.input = argv[++i] || '';
    else if (tok === '--out') args.out = argv[++i] || '';
    else if (tok === '--help' || tok === '-h') {
      console.log('Usage: generate-test-report.mjs --out <report.html> [--input <spec.json>] | --self-test');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${tok}`);
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.selfTest) {
    runSelfTest();
    return;
  }
  if (!args.out) {
    throw new Error('Missing required --out <report.html> argument');
  }
  const rawJson = args.input
    ? fs.readFileSync(args.input, 'utf8')
    : fs.readFileSync(0, 'utf8');
  if (!rawJson.trim()) {
    throw new Error('Empty JSON input');
  }
  const spec = JSON.parse(rawJson);
  const html = renderReport(spec);
  const outPath = path.resolve(args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(outPath);
}

try {
  main();
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
}
