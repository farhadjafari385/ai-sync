#!/usr/bin/env node
/**
 * Headless Chrome Visual Layout, Contrast, RTL, Auth & Anti-Wireframe Gate (v3.0 — Zero External Dependencies)
 * Catches real rendered UI/UX defects that static linters miss:
 *   1. Horizontal overflow (scrollWidth > clientWidth) at Desktop (1440px/1280px) & Mobile (390px)
 *   2. Login-wall-only false passes (admin/terminal modes fail if stuck on password form without --allow-login-only)
 *   3. Zero content-area padding & edge-flush headings/buttons (<main> padding < 12px or gap < 8px from sidebar/header/viewport)
 *   4. WCAG 2.2 AA computed text contrast (< 4.5:1 normal, < 3.0:1 large)
 *   5. Colliding/overlapping visible text blocks
 *   6. Misaligned card CTA buttons across multi-column grids (both semantic cards & Tailwind CSS grids)
 *   7. Broken images (naturalWidth === 0) & synthetic 1-3 color solid/striped placeholder mock boxes
 *   8. Raw/truncated UUIDs & prefixed hex internal IDs (op_*, usr_*, cust_*, inst_*) leaked in tables/headings/feeds
 *   9. Persian/RTL defects: Latin monospace breaking Persian numerals, non-zero letter-spacing, untranslated English prose
 *  10. Primary CTA button spam (>= 4 saturated solid primary buttons visible at once inside <main>)
 *  11. Rendered raw native <select> elements in Golden Stack apps & degenerate single-bar full-width charts
 *  12. Flat typography hierarchy (h1/body ratio) & tiny unreadable text / tiny mobile tap targets (< 32px)
 *  13. Authenticated multi-route traversal (--auth-script, --cookie, --routes, --click-nav) + tamper-evident visual-receipt.json
 */
import { spawn, execSync } from 'node:child_process';
import crypto from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function findChrome() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
    return process.env.CHROME_BIN;
  }
  for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']) {
    try {
      const p = execSync(`which ${bin}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (p) return p;
    } catch {
      // continue
    }
  }
  const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (fs.existsSync(macChrome)) return macChrome;

  // Fallback: Playwright cached Chromium / chrome-headless-shell
  const pwRoot = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(pwRoot)) {
    try {
      const dirs = fs.readdirSync(pwRoot).sort().reverse();
      const relCandidates = [
        ['chrome-linux', 'chrome'],
        ['chrome-linux64', 'chrome'],
        ['chrome-headless-shell-linux64', 'chrome-headless-shell'],
        ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell'],
        ['chrome-headless-shell-mac-x64', 'chrome-headless-shell'],
        ['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'],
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

class SimpleCdpClient {
  constructor(wsUrl) {
    this.url = new URL(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.buf = Buffer.alloc(0);
    this.socket = null;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      this.socket = net.createConnection({ host: this.url.hostname, port: Number(this.url.port) }, () => {
        const req = [
          `GET ${this.url.pathname}${this.url.search} HTTP/1.1`,
          `Host: ${this.url.host}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${key}`,
          'Sec-WebSocket-Version: 13',
          '', ''
        ].join('\r\n');
        this.socket.write(req);
      });

      let upgraded = false;
      this.socket.on('data', chunk => {
        this.buf = Buffer.concat([this.buf, chunk]);
        if (!upgraded) {
          const idx = this.buf.indexOf('\r\n\r\n');
          if (idx === -1) return;
          upgraded = true;
          this.buf = this.buf.subarray(idx + 4);
          resolve();
        }
        this._parseFrames();
      });
      this.socket.on('error', reject);
    });
  }

  _parseFrames() {
    while (this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const opcode = b0 & 0x0f;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        len = Number(this.buf.readBigUInt64BE(2));
        offset = 10;
      }
      if (this.buf.length < offset + len) return;
      const payload = this.buf.subarray(offset, offset + len);
      this.buf = this.buf.subarray(offset + len);
      if (opcode === 1) {
        try {
          const msg = JSON.parse(payload.toString('utf8'));
          if (msg.id && this.pending.has(msg.id)) {
            const { resolve, reject } = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message));
            else resolve(msg.result);
          }
        } catch {
          // ignore parse errors
        }
      }
    }
  }

  send(method, params = {}) {
    const id = this.nextId++;
    const data = Buffer.from(JSON.stringify({ id, method, params }), 'utf8');
    const mask = crypto.randomBytes(4);
    let header;
    if (data.length < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x81;
      header[1] = 0x80 | data.length;
    } else if (data.length < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x81;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(data.length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x81;
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(data.length), 2);
    }
    const masked = Buffer.alloc(data.length);
    for (let i = 0; i < data.length; i++) masked[i] = data[i] ^ mask[i % 4];
    this.socket.write(Buffer.concat([header, mask, masked]));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 20000);
      this.pending.set(id, {
        resolve: v => { clearTimeout(timer); resolve(v); },
        reject: e => { clearTimeout(timer); reject(e); }
      });
    });
  }

  async evalValue(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || 'Runtime.evaluate exception');
    }
    return res?.result?.value;
  }

  close() {
    try { this.socket?.destroy(); } catch {}
  }
}

export function buildAuditExpression(surfaceMode, auditOpts = {}) {
  const modeStr = JSON.stringify(surfaceMode || 'default');
  const allowLoginOnly = Boolean(auditOpts.allowLoginOnly);
  const checkSelects = Boolean(auditOpts.checkSelects ?? (surfaceMode === 'admin' || surfaceMode === 'commerce' || surfaceMode === 'terminal'));

  return `(() => {
  const mode = ${modeStr};
  const allowLoginOnly = ${JSON.stringify(allowLoginOnly)};
  const checkSelects = ${JSON.stringify(checkSelects)};
  const issues = [];
  const meta = {
    dir: document.documentElement.dir || 'ltr',
    lang: document.documentElement.lang || 'en',
    theme: document.documentElement.dataset.theme || 'light',
    hasNav: false,
    hasPasswordInput: false,
    mainPadding: null,
  };

  const docEl = document.documentElement;
  const vw = docEl.clientWidth;
  const sw = docEl.scrollWidth;
  if (sw > vw + 2) {
    issues.push({
      rule: 'VISUAL_HORIZONTAL_OVERFLOW',
      message: 'Horizontal overflow detected: scrollWidth=' + sw + 'px > clientWidth=' + vw + 'px.'
    });
  }

  function isVisible(el) {
    if (!el) return false;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    if (el.closest('[aria-hidden="true"], dialog:not([open]), .sr-only, .visually-hidden')) return false;
    if (r.right <= 0 || r.left >= vw + 10) return false;
    return true;
  }

  // 0. Login-wall-only detection for authenticated surfaces (admin / terminal)
  const navEls = [...document.querySelectorAll('nav')].filter(isVisible);
  const navActionCount = navEls.reduce((acc, n) => acc + n.querySelectorAll('a, button').length, 0);
  const visiblePwd = [...document.querySelectorAll('input[type="password"]')].filter(isVisible);
  meta.hasNav = navActionCount >= 2;
  meta.hasPasswordInput = visiblePwd.length > 0;
  if ((mode === 'admin' || mode === 'terminal') && !allowLoginOnly && visiblePwd.length > 0 && navActionCount < 2) {
    issues.push({
      rule: 'VISUAL_LOGIN_WALL_ONLY',
      message: 'Visual check landed on an unauthenticated login screen (password input visible, no app navigation). Authenticate via --auth-script or --cookie before claiming admin/terminal UI verified.'
    });
  }

  // 1. Content-area (<main>) padding & edge-flush control detection (catches Tailwind v4 unlayered padding wipe!)
  const main = document.querySelector('main');
  if (main && isVisible(main) && main.dataset.fullBleed !== 'true') {
    const mcs = getComputedStyle(main);
    const pt = parseFloat(mcs.paddingTop) || 0;
    const pl = parseFloat(mcs.paddingLeft) || 0;
    const pr = parseFloat(mcs.paddingRight) || 0;
    meta.mainPadding = { top: pt, right: pr, left: pl, bottom: parseFloat(mcs.paddingBottom) || 0 };

    // Only check padding when main is a real content area (not a single centered login card)
    const mr = main.getBoundingClientRect();
    const isAuthCenter = visiblePwd.length > 0 && navActionCount < 2;
    if (!isAuthCenter && mr.width >= 300 && mr.height >= 120) {
      if (pt < 12 || pl < 12 || pr < 12) {
        // Allow inner wrapper providing padding only if first non-full-bleed heading/content has >= 12px gutter
        const firstH = [...main.querySelectorAll('h1, h2, section, table')].find(el => isVisible(el) && el.dataset.fullBleed !== 'true');
        const hr = firstH ? firstH.getBoundingClientRect() : null;
        const effTop = hr ? Math.round(hr.top - mr.top) : Math.round(pt);
        const effLeft = hr ? Math.round(hr.left - mr.left) : Math.round(pl);
        const effRight = hr ? Math.round(mr.right - hr.right) : Math.round(pr);
        if (effTop < 12 || effLeft < 12 || (effRight < 12 && hr && hr.width > mr.width * 0.75)) {
          issues.push({
            rule: 'VISUAL_ZERO_CONTENT_PADDING',
            message: 'Content area (<main>) has insufficient padding/gutter (computed padding top=' + pt + 'px left=' + pl + 'px right=' + pr + 'px; effective offset top=' + effTop + 'px left=' + effLeft + 'px right=' + effRight + 'px; expected >= 12px). Check for Tailwind v4 unlayered CSS overriding px-*/py-*.'
          });
        }
      }

      // Check edge-flush headings & primary buttons slamming into sidebar / topbar / viewport edges
      const header = [...document.querySelectorAll('header')].find(isVisible);
      const aside = [...document.querySelectorAll('aside')].find(isVisible);
      const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
      const asideRect = aside ? aside.getBoundingClientRect() : null;

      const edgeTargets = [...main.querySelectorAll('h1, button')].filter(el => isVisible(el) && !el.closest('[data-full-bleed="true"]'));
      for (const el of edgeTargets.slice(0, 30)) {
        const r = el.getBoundingClientRect();
        if (r.width < 20 || r.height < 16) continue;
        const gapLeftEdge = Math.round(r.left);
        const gapRightEdge = Math.round(vw - r.right);
        const gapTopHeader = headerBottom > 0 ? Math.round(r.top - headerBottom) : 999;
        const gapFromAside = asideRect
          ? (asideRect.left < vw / 2 ? Math.round(r.left - asideRect.right) : Math.round(asideRect.left - r.right))
          : 999;

        const minGap = Math.min(
          gapLeftEdge >= -2 ? gapLeftEdge : 999,
          gapRightEdge >= -2 ? gapRightEdge : 999,
          gapTopHeader >= -2 ? gapTopHeader : 999,
          gapFromAside >= -2 ? gapFromAside : 999
        );
        if (minGap < 8) {
          issues.push({
            rule: 'VISUAL_EDGE_FLUSH_CONTROL',
            message: 'Element <' + el.tagName.toLowerCase() + '> ("' + (el.innerText || '').trim().slice(0, 28) + '") sits ' + minGap + 'px from sidebar/header/viewport edge (< 8px minimum breathing room).'
          });
          break;
        }
      }
    }
  }

  // 2. WCAG 2.2 AA Computed Contrast Check
  function parseColor(str) {
    if (!str) return null;
    const m = str.match(/rgba?\\(\\s*(\\d+(?:\\.\\d+)?)\\s*[,\\s]\\s*(\\d+(?:\\.\\d+)?)\\s*[,\\s]\\s*(\\d+(?:\\.\\d+)?)(?:\\s*[,\\/]\\s*(\\d*(?:\\.\\d+)?))?\\s*\\)/i);
    if (!m) return null;
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
  }
  function blend(fg, bg) {
    const a = fg.a;
    return {
      r: fg.r * a + bg.r * (1 - a),
      g: fg.g * a + bg.g * (1 - a),
      b: fg.b * a + bg.b * (1 - a),
      a: 1,
    };
  }
  function effectiveBg(el) {
    const stack = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const c = parseColor(getComputedStyle(cur).backgroundColor);
      if (c && c.a > 0.01) {
        stack.push(c);
        if (c.a >= 0.99) break;
      }
      cur = cur.parentElement;
    }
    let base = document.documentElement.dataset.theme === 'dark'
      ? { r: 11, g: 14, b: 19, a: 1 }
      : { r: 255, g: 255, b: 255, a: 1 };
    for (let i = stack.length - 1; i >= 0; i--) {
      base = blend(stack[i], base);
    }
    return base;
  }
  function relLum(c) {
    const ch = [c.r, c.g, c.b].map(v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }
  function contrastRatio(c1, c2) {
    const l1 = relLum(c1), l2 = relLum(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  let contrastFails = 0;
  const contrastCandidates = [...document.querySelectorAll('main h1, main h2, main h3, main p, main td, main th, main label, main button, main a, header a, header button')]
    .filter(el => isVisible(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
  for (const el of contrastCandidates.slice(0, 120)) {
    const directText = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('').trim();
    if (directText.length < 2) continue;
    const cs = getComputedStyle(el);
    if (parseFloat(cs.opacity) < 0.75) continue;
    const fgRaw = parseColor(cs.color);
    if (!fgRaw) continue;
    const bg = effectiveBg(el);
    const fg = fgRaw.a < 1 ? blend(fgRaw, bg) : fgRaw;
    const ratio = contrastRatio(fg, bg);
    const fz = parseFloat(cs.fontSize) || 14;
    const fw = parseInt(cs.fontWeight, 10) || 400;
    const isLarge = fz >= 18.66 || (fz >= 14 && fw >= 700);
    const minReq = isLarge ? 3.0 : 4.5;
    if (ratio < minReq - 0.15) {
      contrastFails++;
      issues.push({
        rule: 'VISUAL_LOW_CONTRAST',
        message: 'Low WCAG contrast (' + ratio.toFixed(2) + ':1 < ' + minReq + ':1) on <' + el.tagName.toLowerCase() + '> "' + directText.slice(0, 28) + '".'
      });
      if (contrastFails >= 3) break;
    }
  }

  // 3. Overlapping visible text blocks
  const textEls = [...document.querySelectorAll('h1,h2,h3,h4,p,li,dt,dd,figcaption,td,th,a,button')]
    .filter(el => isVisible(el) && (el.innerText || '').trim().length >= 3);

  const rects = textEls.map(el => ({ el, r: el.getBoundingClientRect(), txt: el.innerText.trim().slice(0, 32) }));
  const seenPairs = new Set();
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ix > 8 && iy > 6) {
        if (a.el.closest('header') || b.el.closest('header')) continue;
        const key = a.txt + '|' + b.txt;
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        issues.push({
          rule: 'VISUAL_TEXT_COLLISION',
          message: 'Overlapping visible text: "' + a.txt + '" collides with "' + b.txt + '" (' + Math.round(ix) + 'x' + Math.round(iy) + 'px overlap).'
        });
        if (issues.filter(x => x.rule === 'VISUAL_TEXT_COLLISION').length >= 3) break;
      }
    }
    if (issues.filter(x => x.rule === 'VISUAL_TEXT_COLLISION').length >= 3) break;
  }

  // 4. Misaligned CTA buttons in multi-column card grids (semantic cards AND Tailwind grid containers)
  if (vw >= 900) {
    const cardSet = new Set([...document.querySelectorAll('article, .card, .product-card, .tile, [class*="product"]')]);
    for (const grid of document.querySelectorAll('main [class*="grid"]')) {
      if (!isVisible(grid)) continue;
      const children = [...grid.children].filter(isVisible);
      if (children.length >= 2 && children.every(c => c.querySelector('button'))) {
        for (const c of children) cardSet.add(c);
      }
    }
    const cardBtns = [...cardSet].filter(isVisible).map(c => {
      const btns = [...c.querySelectorAll('button')].filter(isVisible);
      const btn = btns[btns.length - 1];
      if (!btn) return null;
      return { cardTop: Math.round(c.getBoundingClientRect().top), cardHeight: Math.round(c.getBoundingClientRect().height), btnBottom: Math.round(btn.getBoundingClientRect().bottom) };
    }).filter(Boolean);

    const rows = [];
    for (const item of cardBtns) {
      let row = rows.find(r => Math.abs(r[0].cardTop - item.cardTop) <= 12);
      if (!row) { row = []; rows.push(row); }
      row.push(item);
    }
    for (const row of rows) {
      if (row.length < 2) continue;
      const bottoms = row.map(x => x.btnBottom);
      const drift = Math.max(...bottoms) - Math.min(...bottoms);
      if (drift > 10) {
        issues.push({
          rule: 'VISUAL_CARD_CTA_MISALIGNED',
          message: 'Card row CTA buttons misaligned vertically by ' + drift + 'px (use flex-col + mt-auto on card footer/CTA).'
        });
        break;
      }
    }
  }

  // 5. Broken images & synthetic solid/striped mock placeholder boxes (>= 120x120)
  const imgs = [...document.querySelectorAll('img')].filter(isVisible);
  let synthCount = 0;
  for (const img of imgs) {
    if (!img.complete || img.naturalWidth === 0) {
      issues.push({
        rule: 'VISUAL_BROKEN_IMAGE',
        message: 'Broken visible image: ' + (img.getAttribute('src') || '(no src)').slice(0, 80)
      });
      continue;
    }
    const r = img.getBoundingClientRect();
    if (r.width >= 120 && r.height >= 120 && synthCount < 2) {
      try {
        const cv = document.createElement('canvas');
        cv.width = 24;
        cv.height = 24;
        const ctx = cv.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, 24, 24);
          const d = ctx.getImageData(0, 0, 24, 24).data;
          const buckets = new Set();
          for (let p = 0; p < d.length; p += 4) {
            if (d[p + 3] < 20) continue;
            buckets.add(((d[p] >> 4) << 8) | ((d[p + 1] >> 4) << 4) | (d[p + 2] >> 4));
            if (buckets.size > 4) break;
          }
          if (buckets.size <= 3) {
            synthCount++;
            issues.push({
              rule: 'VISUAL_SYNTHETIC_PLACEHOLDER_IMG',
              message: 'Large visible image (' + Math.round(r.width) + 'x' + Math.round(r.height) + 'px) has only ' + buckets.size + ' quantized color(s) — looks like a solid/striped placeholder box instead of real imagery.'
            });
          }
        }
      } catch {
        // cross-origin canvas taint: skip safely
      }
    }
  }

  // 6. Raw UUIDs in tables AND prefixed internal hex IDs as headlines/titles anywhere in <main>
  const rawUuidRe = /^(?:…|\\.\\.\\.)?[0-9a-f]{8,12}$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const prefixedHexIdRe = /^(?:op|usr|cust|inst|srv|lic|ord|pay|tx|evt)_[0-9a-f]{10,}$/i;
  const uuidCells = [...document.querySelectorAll('table td, table th')]
    .filter(isVisible)
    .filter(cell => {
      const txt = (cell.innerText || '').trim();
      return rawUuidRe.test(txt) || prefixedHexIdRe.test(txt);
    });
  if (uuidCells.length > 0) {
    issues.push({
      rule: 'VISUAL_RAW_UUID_IN_TABLE',
      message: 'Found ' + uuidCells.length + ' table cell(s) rendering only a raw internal ID ("' + uuidCells[0].innerText.trim() + '"). Show human-readable title/SKU/name first.'
    });
  }

  const rawIdHeadlines = [...document.querySelectorAll('main h1, main h2, main h3, main h4, main span, main div, main a, main p')]
    .filter(el => isVisible(el) && el.children.length === 0 && !el.closest('code, pre, bdi'))
    .filter(el => {
      const txt = (el.textContent || '').trim();
      if (!prefixedHexIdRe.test(txt) && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(txt)) return false;
      const fw = parseInt(getComputedStyle(el).fontWeight, 10) || 400;
      return fw >= 500 || /^H[1-6]$/.test(el.tagName);
    });
  if (rawIdHeadlines.length > 0) {
    issues.push({
      rule: 'VISUAL_RAW_ID_HEADLINE',
      message: 'Found ' + rawIdHeadlines.length + ' prominent title/headline(s) displaying a raw internal ID ("' + rawIdHeadlines[0].textContent.trim() + '"). Display human-readable actor/store/resource names instead.'
    });
  }

  // 7. Persian / RTL Real Glyph, Letter-Spacing & Untranslated English Checks
  const isRtlPage = document.documentElement.dir === 'rtl' || (document.documentElement.lang || '').toLowerCase().startsWith('fa');
  if (isRtlPage) {
    const latinMonoRe = /^(?:["']?(?:IBM Plex Mono|JetBrains Mono|Fira Code|SFMono|Menlo|Monaco|Consolas|Courier|ui-monospace|monospace))/i;
    const persianDigitsRe = /[\\u06F0-\\u06F9\\u0660-\\u0669]/;
    const persianTextRe = /[\\u0600-\\u06FF]{3,}/;
    const untranslatedRe = /^(?:No\\s+[a-z]+\\s+[a-z]+|Audit\\s+Log|Not\\s+Installed|Not\\s+Configured|Loading\\.{2,3}|Nothing\\s+here|No\\s+data\\s+available|Something\\s+went\\s+wrong)\\b/i;

    let monoNumHit = null;
    let lsHit = null;
    let enLeakHit = null;

    for (const el of document.querySelectorAll('main *, header *, nav *')) {
      if (!isVisible(el) || el.children.length > 0) continue;
      const txt = (el.textContent || '').trim();
      if (!txt) continue;
      const cs = getComputedStyle(el);

      if (!monoNumHit && persianDigitsRe.test(txt) && latinMonoRe.test(cs.fontFamily || '')) {
        monoNumHit = { txt: txt.slice(0, 20), font: cs.fontFamily };
      }
      if (!lsHit && persianTextRe.test(txt) && cs.letterSpacing && cs.letterSpacing !== 'normal') {
        const lsVal = parseFloat(cs.letterSpacing);
        if (!Number.isNaN(lsVal) && Math.abs(lsVal) > 0.25) {
          lsHit = { txt: txt.slice(0, 20), ls: cs.letterSpacing };
        }
      }
      if (!enLeakHit && el.closest('main') && !el.closest('bdi, code, pre, [dir="ltr"]')) {
        if (!/[\\u0600-\\u06FF]/.test(txt) && untranslatedRe.test(txt)) {
          enLeakHit = txt.slice(0, 40);
        }
      }
    }

    if (monoNumHit) {
      issues.push({
        rule: 'VISUAL_RTL_MONO_PERSIAN_NUMERAL',
        message: 'Persian/Arabic numeral "' + monoNumHit.txt + '" rendered with Latin monospace font (' + monoNumHit.font + '), which lacks Persian glyphs and breaks digits. Use Vazirmatn + tabular-nums.'
      });
    }
    if (lsHit) {
      issues.push({
        rule: 'VISUAL_RTL_LETTER_SPACING',
        message: 'Persian text "' + lsHit.txt + '" has non-zero computed letter-spacing (' + lsHit.ls + '). Connected Persian glyphs require strict letter-spacing: 0.'
      });
    }
    if (enLeakHit) {
      issues.push({
        rule: 'VISUAL_RTL_UNTRANSLATED_ENGLISH',
        message: 'Untranslated English UI prose ("' + enLeakHit + '") leaked inside Persian/RTL view.'
      });
    }
  }

  // 8. Primary CTA button spam (>= 4 saturated solid primary buttons visible in <main> at once)
  if (main && isVisible(main)) {
    let primarySolidCount = 0;
    for (const btn of main.querySelectorAll('button, a[role="button"]')) {
      if (!isVisible(btn) || btn.disabled) continue;
      const r = btn.getBoundingClientRect();
      if (r.width < 48 || r.height < 24) continue;
      const bg = parseColor(getComputedStyle(btn).backgroundColor);
      if (!bg || bg.a < 0.85) continue;
      const maxC = Math.max(bg.r, bg.g, bg.b);
      const minC = Math.min(bg.r, bg.g, bg.b);
      const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
      // Saturated accent fill (e.g. bright blue/indigo/emerald/rose primary button)
      if (sat > 0.45 && maxC > 120) {
        primarySolidCount++;
      }
    }
    if (primarySolidCount >= 4) {
      issues.push({
        rule: 'VISUAL_PRIMARY_CTA_SPAM',
        message: 'Found ' + primarySolidCount + ' competing solid primary CTA buttons visible simultaneously in <main> (max 2–3). Demote repeated card/row actions to secondary/outline/ghost.'
      });
    }
  }

  // 9. Rendered raw native <select> elements in Golden Stack views
  if (checkSelects && main && isVisible(main)) {
    const rawSelects = [...main.querySelectorAll('select')].filter(s => isVisible(s) && s.dataset.nativeSelect !== 'allowed');
    if (rawSelects.length > 0) {
      issues.push({
        rule: 'VISUAL_NATIVE_SELECT_RENDERED',
        message: 'Found ' + rawSelects.length + ' visible raw native <select> element(s) inside <main>. Replace with accessible Select/Combobox/SegmentedControl primitives.'
      });
    }
  }

  // 10. Degenerate single-bar full-width Recharts rectangle
  if (main && isVisible(main)) {
    for (const svg of main.querySelectorAll('.recharts-wrapper svg')) {
      if (!isVisible(svg)) continue;
      const sr = svg.getBoundingClientRect();
      if (sr.width < 240) continue;
      const bars = [...svg.querySelectorAll('.recharts-bar-rectangle path, .recharts-bar-rectangle rect')].filter(isVisible);
      if (bars.length === 1) {
        const br = bars[0].getBoundingClientRect();
        if (br.width > sr.width * 0.45 && br.width > 180) {
          issues.push({
            rule: 'VISUAL_DEGENERATE_CHART',
            message: 'Single-bar chart spans ' + Math.round(br.width) + 'px (' + Math.round((br.width / sr.width) * 100) + '% of chart width). Set maxBarSize (e.g. 48px) on Bar series.'
          });
          break;
        }
      }
    }
  }

  // 11. Typography hierarchy & minimum readable body copy
  const bodySize = parseFloat(getComputedStyle(document.body).fontSize || '14');
  if (bodySize < 11) {
    issues.push({
      rule: 'VISUAL_TINY_BODY_TEXT',
      message: 'Body font-size is ' + bodySize + 'px (< 11px).'
    });
  }
  const h1 = [...document.querySelectorAll('h1')].find(isVisible);
  if (h1) {
    const h1Size = parseFloat(getComputedStyle(h1).fontSize || '0');
    const minRatio = mode === 'marketing' ? 1.75 : 1.3;
    if (h1Size > 0 && h1Size / bodySize < minRatio) {
      issues.push({
        rule: 'VISUAL_FLAT_TYPOGRAPHY',
        message: 'Weak h1/body hierarchy (' + h1Size.toFixed(1) + 'px / ' + bodySize.toFixed(1) + 'px = ' + (h1Size / bodySize).toFixed(2) + 'x; expected >= ' + minRatio + 'x for mode=' + mode + ').'
      });
    }
  }

  // 12. Mobile small interactive buttons (< 32x32px)
  if (vw <= 420) {
    const tinyBtns = [...document.querySelectorAll('main button, header button')]
      .filter(isVisible)
      .filter(b => {
        const r = b.getBoundingClientRect();
        return r.height > 4 && r.height < 32 && r.width > 4 && r.width < 32;
      });
    if (tinyBtns.length > 0) {
      issues.push({
        rule: 'VISUAL_SMALL_TAP_TARGET',
        message: 'Found ' + tinyBtns.length + ' mobile button(s) smaller than 32x32px tap target.'
      });
    }
  }

  return { issues, meta };
})()`;
}

export function parseCliArgs(argv) {
  const opts = {
    target: '',
    outDir: '',
    receiptPath: '',
    mode: 'default',
    dark: false,
    rtl: false,
    toggleRtl: '',
    toggleDark: '',
    routes: [],
    clickNav: '',
    authScript: '',
    cookies: [],
    allowLoginOnly: false,
    desktopWidth: 1440,
    selfTest: false,
    requireChrome: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--self-test') opts.selfTest = true;
    else if (a === '--require-chrome') opts.requireChrome = true;
    else if (a === '--dark') opts.dark = true;
    else if (a === '--rtl') opts.rtl = true;
    else if (a === '--allow-login-only') opts.allowLoginOnly = true;
    else if (a === '--out-dir' && argv[i + 1]) opts.outDir = argv[++i];
    else if (a === '--receipt' && argv[i + 1]) opts.receiptPath = argv[++i];
    else if (a === '--mode' && argv[i + 1]) opts.mode = argv[++i];
    else if (a === '--desktop-width' && argv[i + 1]) opts.desktopWidth = Number(argv[++i]) || 1440;
    else if (a === '--toggle-rtl' && argv[i + 1]) { opts.toggleRtl = argv[++i]; opts.rtl = true; }
    else if (a === '--toggle-dark' && argv[i + 1]) { opts.toggleDark = argv[++i]; opts.dark = true; }
    else if (a === '--routes' && argv[i + 1]) opts.routes = argv[++i].split(',').map(s => s.trim()).filter(Boolean);
    else if (a === '--click-nav' && argv[i + 1]) opts.clickNav = argv[++i];
    else if (a === '--auth-script' && argv[i + 1]) opts.authScript = argv[++i];
    else if (a === '--cookie' && argv[i + 1]) opts.cookies.push(argv[++i]);
    else if ((a === '--file' || a === '--url') && argv[i + 1]) opts.target = argv[++i];
    else if (!a.startsWith('-') && !opts.target) opts.target = a;
  }
  return opts;
}

function sha256File(fp) {
  return crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
}

export function buildReceipt(data) {
  const canonical = {
    version: 3,
    generatedAt: new Date().toISOString(),
    target: data.target,
    mode: data.mode,
    status: data.defects === 0 ? 'pass' : 'fail',
    authenticated: Boolean(data.authenticated),
    routesChecked: data.routesChecked || [],
    viewportsChecked: data.viewportsChecked || [],
    darkChecked: Boolean(data.darkChecked),
    rtlChecked: Boolean(data.rtlChecked),
    defects: Number(data.defects || 0),
    shots: data.shots || [],
  };
  const hash = crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
  return { ...canonical, receiptHash: hash };
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function launchChromeCdp() {
  const chromePath = findChrome();
  if (!chromePath) {
    throw new Error('Chrome/Chromium binary not found.');
  }
  const userDataDir = path.join(os.tmpdir(), `ui-gate-chrome-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`);
  const isHeadlessShell = path.basename(chromePath).includes('headless-shell');
  const chromeArgs = [
    ...(isHeadlessShell ? [] : ['--headless=new']),
    '--disable-gpu',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--allow-file-access-from-files',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ];
  const chrome = spawn(chromePath, chromeArgs, { stdio: ['ignore', 'ignore', 'pipe'] });

  let wsUrl = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome startup timeout')), 15000);
    chrome.stderr.on('data', chunk => {
      const text = chunk.toString('utf8');
      const m = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        wsUrl = m[1];
        clearTimeout(timer);
        resolve();
      }
    });
    chrome.on('exit', code => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code})`));
    });
  });

  const port = new URL(wsUrl).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const pageTarget = targets.find(t => t.type === 'page') || targets[0];
  const cdp = new SimpleCdpClient(pageTarget.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');

  return {
    cdp,
    cleanup: () => {
      cdp.close();
      chrome.kill('SIGKILL');
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    }
  };
}

async function clickSelectorOrText(cdp, selectorSpec) {
  if (!selectorSpec) return false;
  if (selectorSpec.startsWith('text=')) {
    const needle = selectorSpec.slice(5);
    return cdp.evalValue(`(() => {
      const needle = ${JSON.stringify(needle)};
      const el = [...document.querySelectorAll('button, a, [role="button"]')].find(e => (e.innerText || '').includes(needle));
      if (!el) return false;
      el.click();
      return true;
    })()`);
  }
  return cdp.evalValue(`(() => {
    const el = document.querySelector(${JSON.stringify(selectorSpec)});
    if (!el) return false;
    el.click();
    return true;
  })()`);
}

export async function runVisualCheck(opts, { exitOnDone = true } = {}) {
  const isHttp = /^https?:\/\//i.test(opts.target);
  const targetUrl = isHttp ? opts.target : `file://${path.resolve(opts.target)}`;
  if (!isHttp && !fs.existsSync(path.resolve(opts.target))) {
    const msg = `VISUAL-CHECK ERROR: File not found: ${opts.target}`;
    if (exitOnDone) { console.error(msg); process.exit(1); }
    throw new Error(msg);
  }

  if (opts.outDir) fs.mkdirSync(path.resolve(opts.outDir), { recursive: true });
  const { cdp, cleanup } = await launchChromeCdp();

  const allIssues = [];
  const savedShots = [];
  const routesChecked = new Set();
  const viewportsChecked = new Set();
  let authenticated = false;
  let darkChecked = false;
  let rtlChecked = false;

  const auditExpr = buildAuditExpression(opts.mode, { allowLoginOnly: opts.allowLoginOnly });

  try {
    // Inject cookies if supplied
    if (isHttp && opts.cookies.length > 0) {
      const u = new URL(targetUrl);
      for (const pair of opts.cookies) {
        const eq = pair.indexOf('=');
        if (eq <= 0) continue;
        const name = pair.slice(0, eq).trim();
        const value = pair.slice(eq + 1).trim();
        await cdp.send('Network.setCookie', { name, value, url: targetUrl, domain: u.hostname, path: '/' });
      }
      authenticated = true;
    }

    // Navigate initial viewport & run optional --auth-script
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: opts.desktopWidth,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: targetUrl });
    await sleep(900);

    if (opts.authScript) {
      const authPath = path.resolve(opts.authScript);
      if (!fs.existsSync(authPath)) throw new Error(`Auth script not found: ${authPath}`);
      if (/\.(mjs|js)$/.test(authPath)) {
        const mod = await import(pathToFileURL(authPath).href);
        if (typeof mod.default === 'function') {
          await mod.default(cdp, targetUrl);
          authenticated = true;
        } else if (typeof mod.authenticate === 'function') {
          await mod.authenticate(cdp, targetUrl);
          authenticated = true;
        } else {
          const rawJs = fs.readFileSync(authPath, 'utf8');
          await cdp.evalValue(rawJs);
          authenticated = true;
        }
      } else {
        const rawJs = fs.readFileSync(authPath, 'utf8');
        await cdp.evalValue(rawJs);
        authenticated = true;
      }
      await sleep(800);
    }

    const captureAndAudit = async (label, routeName) => {
      const res = await cdp.evalValue(auditExpr);
      const issues = res?.issues || [];
      const meta = res?.meta || {};
      if (meta.hasNav && !meta.hasPasswordInput) authenticated = true;
      if (meta.theme === 'dark') darkChecked = true;
      if (meta.dir === 'rtl' || (meta.lang || '').startsWith('fa')) rtlChecked = true;
      routesChecked.add(routeName);
      viewportsChecked.add(label);

      for (const issue of issues) {
        allIssues.push({ viewport: label, route: routeName, ...issue });
      }
      if (opts.outDir) {
        const safeName = `${label}-${routeName}`.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80);
        const outPath = path.join(path.resolve(opts.outDir), `${safeName}.png`);
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        if (shot?.data) {
          fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
          savedShots.push({
            path: outPath,
            sha256: sha256File(outPath),
            bytes: fs.statSync(outPath).size,
          });
        }
      }
    };

    // Route list mode vs click-nav mode vs single page
    const baseRoutes = opts.routes.length > 0 ? opts.routes : [''];
    for (const r of baseRoutes) {
      if (r) {
        const nextUrl = isHttp ? new URL(r, targetUrl).toString() : targetUrl;
        await cdp.send('Page.navigate', { url: nextUrl });
        await sleep(700);
      }

      if (opts.clickNav) {
        const count = await cdp.evalValue(`document.querySelectorAll(${JSON.stringify(opts.clickNav)}).length`);
        const n = Math.min(Number(count) || 0, 20);
        if (n === 0) {
          await captureAndAudit(`desktop-${opts.desktopWidth}-light`, r || 'home');
        } else {
          for (let idx = 0; idx < n; idx++) {
            const label = await cdp.evalValue(`(() => {
              const items = [...document.querySelectorAll(${JSON.stringify(opts.clickNav)})];
              const el = items[${idx}];
              if (!el) return '';
              el.click();
              return (el.innerText || 'nav-' + ${idx}).trim().slice(0, 32);
            })()`);
            await sleep(450);
            await captureAndAudit(`desktop-${opts.desktopWidth}-light`, label || `nav-${idx}`);
          }
          // Return to first nav item for dark/rtl/mobile checks
          await cdp.evalValue(`(() => {
            const el = document.querySelectorAll(${JSON.stringify(opts.clickNav)})[0];
            if (el) el.click();
          })()`);
          await sleep(350);
        }
      } else {
        await captureAndAudit(`desktop-${opts.desktopWidth}-light`, r || 'home');
      }
    }

    // Dark mode check on Desktop
    if (opts.dark) {
      if (opts.toggleDark) {
        await clickSelectorOrText(cdp, opts.toggleDark);
      } else {
        await cdp.evalValue(`document.documentElement.dataset.theme = 'dark';`);
      }
      await sleep(300);
      await captureAndAudit(`desktop-${opts.desktopWidth}-dark`, 'home-dark');
    }

    // RTL check on Desktop
    if (opts.rtl) {
      if (opts.toggleRtl) {
        await clickSelectorOrText(cdp, opts.toggleRtl);
      } else {
        await cdp.evalValue(`document.documentElement.dir = 'rtl'; document.documentElement.lang = 'fa';`);
      }
      await sleep(350);
      await captureAndAudit(`desktop-${opts.desktopWidth}-rtl`, opts.dark ? 'home-dark-rtl' : 'home-rtl');
    }

    // Mobile 390x844 check
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    if (!opts.authScript && !opts.clickNav && !opts.rtl && !opts.dark) {
      await cdp.send('Page.navigate', { url: targetUrl });
      await sleep(700);
    } else {
      await sleep(400);
    }
    await captureAndAudit(opts.rtl ? 'mobile-390-rtl' : 'mobile-390-light', 'mobile');
  } finally {
    cleanup();
  }

  const receipt = buildReceipt({
    target: opts.target,
    mode: opts.mode,
    authenticated,
    routesChecked: [...routesChecked],
    viewportsChecked: [...viewportsChecked],
    darkChecked,
    rtlChecked,
    defects: allIssues.length,
    shots: savedShots,
  });

  const receiptFile = opts.receiptPath
    ? path.resolve(opts.receiptPath)
    : (opts.outDir ? path.join(path.resolve(opts.outDir), 'visual-receipt.json') : '');
  if (receiptFile) {
    fs.mkdirSync(path.dirname(receiptFile), { recursive: true });
    fs.writeFileSync(receiptFile, JSON.stringify(receipt, null, 2) + '\n', 'utf8');
  }

  if (!exitOnDone) {
    return { issues: allIssues, receipt, receiptFile };
  }

  if (savedShots.length > 0) {
    console.log(`VISUAL-CHECK SHOTS: ${savedShots.map(s => s.path).join(', ')}`);
  }
  if (receiptFile) {
    console.log(`VISUAL-CHECK RECEIPT: ${receiptFile} (status=${receipt.status}, auth=${receipt.authenticated}, routes=${receipt.routesChecked.length})`);
  }
  if (allIssues.length > 0) {
    console.error(`VISUAL-CHECK FAILED (${allIssues.length} defect${allIssues.length === 1 ? '' : 's'}) in ${opts.target}:`);
    for (const i of allIssues) {
      console.error(`  - [${i.viewport}][${i.route}][${i.rule}] ${i.message}`);
    }
    process.exit(1);
  }
  console.log(`VISUAL-CHECK PASS: ${opts.target} (0 visual defects across ${receipt.viewportsChecked.join(', ')})`);
  process.exit(0);
}

async function runSelfTest(requireChrome = false) {
  let passed = 0;
  let failed = 0;
  const assert = (cond, msg) => {
    if (cond) passed++;
    else { failed++; console.error(`VISUAL-CHECK SELF-TEST FAIL: ${msg}`); }
  };

  // 1. Expression & CLI parser assertions (always run, even on Chrome-less CI runners)
  const expr = buildAuditExpression('admin');
  for (const rule of [
    'VISUAL_LOGIN_WALL_ONLY',
    'VISUAL_ZERO_CONTENT_PADDING',
    'VISUAL_EDGE_FLUSH_CONTROL',
    'VISUAL_LOW_CONTRAST',
    'VISUAL_RAW_ID_HEADLINE',
    'VISUAL_RTL_MONO_PERSIAN_NUMERAL',
    'VISUAL_RTL_UNTRANSLATED_ENGLISH',
    'VISUAL_PRIMARY_CTA_SPAM',
    'VISUAL_NATIVE_SELECT_RENDERED',
    'VISUAL_DEGENERATE_CHART',
    'VISUAL_SYNTHETIC_PLACEHOLDER_IMG',
    'VISUAL_FLAT_TYPOGRAPHY',
  ]) {
    assert(expr.includes(rule), `missing rule ${rule} in audit expression`);
  }

  const parsed = parseCliArgs([
    'https://example.com', '--mode', 'admin', '--out-dir', '/tmp/shots',
    '--dark', '--rtl', '--click-nav', 'nav button', '--desktop-width', '1280', '--allow-login-only'
  ]);
  assert(
    parsed.target === 'https://example.com' &&
    parsed.mode === 'admin' &&
    parsed.dark &&
    parsed.rtl &&
    parsed.clickNav === 'nav button' &&
    parsed.allowLoginOnly &&
    parsed.desktopWidth === 1280,
    'CLI arg parsing failed'
  );

  const rec = buildReceipt({ target: 'https://example.com', mode: 'admin', authenticated: true, routesChecked: ['overview'], viewportsChecked: ['desktop-1440-light'], darkChecked: true, rtlChecked: true, defects: 0, shots: [] });
  assert(rec.status === 'pass' && typeof rec.receiptHash === 'string' && rec.receiptHash.length === 64, 'receipt hash generation failed');

  // 2. Live headless Chromium fixture tests (runs automatically whenever Chrome/Chromium is available!)
  const chrome = findChrome();
  if (!chrome) {
    if (requireChrome) {
      assert(false, 'Chrome/Chromium required (--require-chrome) but not found');
    } else {
      console.log(`VISUAL-CHECK SELF-TEST NOTE: Chrome not installed in this environment; ran ${passed} static assertions.`);
    }
  } else {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-check-v3-'));
    try {
      // Fixture A: Zero <main> padding + raw op_ hex ID + native <select> + primary CTA spam + low contrast
      const badAdmin = path.join(tmpDir, 'bad-admin.html');
      fs.writeFileSync(badAdmin, `<!doctype html>
<html lang="en" dir="ltr"><head><meta charset="utf-8"><style>
body { margin: 0; font-family: system-ui, sans-serif; font-size: 16px; background: #f4f6f9; color: #0f172a; display: flex; }
aside { width: 240px; min-height: 100vh; background: #edf1f6; }
main { flex: 1; padding: 0; }
.primary { background: #1d4ed8; color: #fff; padding: 8px 16px; border: 0; }
.low-contrast { color: #cbd5e1; background: #f4f6f9; }
</style></head><body>
<aside><nav><button>Overview</button><button>Servers</button></nav></aside>
<main>
  <h1>Fleet Overview</h1>
  <p class="low-contrast">Low contrast unreadable subtitle text</p>
  <select><option>All</option></select>
  <div>
    <button class="primary">Action One</button>
    <button class="primary">Action Two</button>
    <button class="primary">Action Three</button>
    <button class="primary">Action Four</button>
  </div>
  <div><h3>op_91b5ea305152e2cf8acb01ea</h3></div>
</main></body></html>`);
      const resA = await runVisualCheck({ ...parseCliArgs([badAdmin, '--mode', 'admin']) }, { exitOnDone: false });
      const rulesA = new Set(resA.issues.map(i => i.rule));
      for (const expected of ['VISUAL_ZERO_CONTENT_PADDING', 'VISUAL_EDGE_FLUSH_CONTROL', 'VISUAL_LOW_CONTRAST', 'VISUAL_RAW_ID_HEADLINE', 'VISUAL_PRIMARY_CTA_SPAM', 'VISUAL_NATIVE_SELECT_RENDERED']) {
        assert(rulesA.has(expected), `Fixture A missed ${expected} (got: ${[...rulesA].join(', ')})`);
      }

      // Fixture B: Login-wall-only in admin mode -> MUST FAIL with VISUAL_LOGIN_WALL_ONLY
      const loginWall = path.join(tmpDir, 'login-only.html');
      fs.writeFileSync(loginWall, `<!doctype html><html lang="en"><body style="margin:0;padding:32px;font-family:system-ui">
<main style="padding:24px"><h1>Sign In</h1><form><input type="email"><input type="password"><button style="min-height:44px;min-width:120px">Login</button></form></main>
</body></html>`);
      const resB = await runVisualCheck({ ...parseCliArgs([loginWall, '--mode', 'admin']) }, { exitOnDone: false });
      assert(resB.issues.some(i => i.rule === 'VISUAL_LOGIN_WALL_ONLY'), `Fixture B missed VISUAL_LOGIN_WALL_ONLY (got: ${resB.issues.map(i => i.rule).join(', ')})`);

      // Fixture C: Persian RTL with IBM Plex Mono numerals + untranslated English
      const badRtl = path.join(tmpDir, 'bad-rtl.html');
      fs.writeFileSync(badRtl, `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><style>
body { margin: 0; font-family: system-ui; font-size: 16px; background: #0b0e13; color: #f1f5f9; }
main { padding: 24px; }
.mono { font-family: "IBM Plex Mono", monospace; font-size: 24px; }
</style></head><body>
<nav><a href="#">نمای کلی</a><a href="#">سرورها</a></nav>
<main>
  <h1>نمای کلی ناوگان</h1>
  <div class="mono">۰</div>
  <p>No stores provisioned yet.</p>
</main></body></html>`);
      const resC = await runVisualCheck({ ...parseCliArgs([badRtl, '--mode', 'admin']) }, { exitOnDone: false });
      const rulesC = new Set(resC.issues.map(i => i.rule));
      assert(rulesC.has('VISUAL_RTL_MONO_PERSIAN_NUMERAL'), `Fixture C missed VISUAL_RTL_MONO_PERSIAN_NUMERAL (got: ${[...rulesC].join(', ')})`);
      assert(rulesC.has('VISUAL_RTL_UNTRANSLATED_ENGLISH'), `Fixture C missed VISUAL_RTL_UNTRANSLATED_ENGLISH (got: ${[...rulesC].join(', ')})`);

      // Fixture D: Clean properly padded high-contrast admin screen + receipt check -> PASS
      const cleanAdmin = path.join(tmpDir, 'clean-admin.html');
      const cleanOut = path.join(tmpDir, 'clean-out');
      fs.writeFileSync(cleanAdmin, `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><style>
body { margin: 0; font-family: system-ui, sans-serif; font-size: 16px; background: #f4f6f9; color: #0f172a; display: flex; }
aside { width: 220px; min-height: 100vh; background: #edf1f6; padding: 16px; box-sizing: border-box; }
main { flex: 1; padding: 24px; box-sizing: border-box; }
h1 { font-size: 24px; margin: 0 0 8px 0; color: #0f172a; }
p { color: #334155; }
.btn-primary { background: #1d4ed8; color: #ffffff; padding: 10px 16px; min-height: 44px; border: 0; border-radius: 6px; }
</style></head><body>
<aside><nav><button style="display:block;min-height:44px;margin-bottom:8px">Overview</button><button style="display:block;min-height:44px">Servers</button></nav></aside>
<main>
  <h1>Fleet Overview</h1>
  <p>Healthy managed clusters across production regions.</p>
  <button class="btn-primary">Provision Store</button>
</main></body></html>`);
      const resD = await runVisualCheck({ ...parseCliArgs([cleanAdmin, '--mode', 'admin', '--out-dir', cleanOut]) }, { exitOnDone: false });
      assert(resD.issues.length === 0, `Fixture D clean admin should pass, got: ${JSON.stringify(resD.issues)}`);
      assert(resD.receipt.status === 'pass' && resD.receipt.authenticated === true && resD.receipt.shots.length >= 2 && fs.existsSync(resD.receiptFile), 'Fixture D receipt verification failed');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  if (failed > 0) {
    console.error(`VISUAL-CHECK SELF-TEST FAILED (${failed} failure(s), ${passed} passed)`);
    process.exit(1);
  }
  console.log(`VISUAL-CHECK SELF-TEST PASSED: ${passed}/${passed} assertions OK`);
  process.exit(0);
}

const isDirectRun = (() => {
  try {
    if (!process.argv[1]) return false;
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(new URL(import.meta.url).pathname);
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.selfTest) {
    runSelfTest(opts.requireChrome).catch(err => {
      console.error(`VISUAL-CHECK SELF-TEST ERROR: ${err.message}`);
      process.exit(1);
    });
  } else if (!opts.target) {
    console.error('Usage: visual-check.mjs <file-or-url> [--mode commerce|marketing|admin|terminal|mobile] [--out-dir <dir>] [--dark] [--rtl] [--toggle-rtl <sel>] [--toggle-dark <sel>] [--routes /a,/b] [--click-nav <sel>] [--auth-script <file>] [--cookie name=val] [--allow-login-only] [--desktop-width 1440] [--self-test]');
    process.exit(1);
  } else {
    runVisualCheck(opts).catch(err => {
      console.error(`VISUAL-CHECK ERROR: ${err.message}`);
      process.exit(1);
    });
  }
}
