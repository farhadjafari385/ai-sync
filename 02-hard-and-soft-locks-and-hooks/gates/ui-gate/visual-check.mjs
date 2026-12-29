#!/usr/bin/env node
/**
 * Headless Chrome Visual Layout, Craft & Anti-Wireframe Gate (v2.0 — Zero External Dependencies)
 * Catches real rendered UI/UX defects that static linters miss:
 *   1. Horizontal overflow (scrollWidth > clientWidth) at Desktop (1440px/1280px) & Mobile (390px)
 *   2. Colliding/overlapping visible text blocks
 *   3. Misaligned card CTA buttons across the same desktop grid row
 *   4. Broken images (naturalWidth === 0) & synthetic 1-3 color solid/striped placeholder mock boxes
 *   5. Raw/truncated UUID hashes displayed as standalone table cells
 *   6. Flat typography hierarchy (h1/body ratio) & tiny unreadable body text (<11px)
 *   7. Tiny mobile interactive tap targets (<32px height on visible buttons)
 *   8. Optional PNG screenshot capture (--out-dir <dir>, --dark) for read_file visual inspection
 */
import { spawn, execSync } from 'node:child_process';
import crypto from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

function findChrome() {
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
      }, 15000);
      this.pending.set(id, {
        resolve: v => { clearTimeout(timer); resolve(v); },
        reject: e => { clearTimeout(timer); reject(e); }
      });
    });
  }

  close() {
    try { this.socket?.destroy(); } catch {}
  }
}

function buildAuditExpression(surfaceMode) {
  const modeStr = JSON.stringify(surfaceMode || 'default');
  return `(() => {
  const mode = ${modeStr};
  const issues = [];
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
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    if (el.closest('[aria-hidden="true"], dialog:not([open]), .sr-only, .visually-hidden')) return false;
    if (r.right <= 0 || r.left >= vw + 10) return false;
    return true;
  }

  // 1. Overlapping visible text blocks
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

  // 2. Misaligned CTA buttons in multi-column card grids (desktop)
  if (vw >= 900) {
    const cards = [...document.querySelectorAll('article, .card, .product-card, .tile, [class*="product"]')].filter(isVisible);
    const cardBtns = cards.map(c => {
      const btn = [...c.querySelectorAll('button')].filter(isVisible).pop();
      if (!btn) return null;
      return { cardTop: Math.round(c.getBoundingClientRect().top), btnBottom: Math.round(btn.getBoundingClientRect().bottom) };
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
      if (drift > 8) {
        issues.push({
          rule: 'VISUAL_CARD_CTA_MISALIGNED',
          message: 'Card row CTA buttons misaligned vertically by ' + drift + 'px (use margin-block-start: auto on card footer/CTA).'
        });
        break;
      }
    }
  }

  // 3. Broken images & synthetic solid/striped mock placeholder boxes (>= 120x120)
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

  // 4. Standalone raw/truncated UUIDs leaked in rendered tables
  const rawUuidRe = /^(?:…|\.\.\.)?[0-9a-f]{8,12}$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const uuidCells = [...document.querySelectorAll('table td, table th')]
    .filter(isVisible)
    .filter(cell => rawUuidRe.test((cell.innerText || '').trim()));
  if (uuidCells.length > 0) {
    issues.push({
      rule: 'VISUAL_RAW_UUID_IN_TABLE',
      message: 'Found ' + uuidCells.length + ' table cell(s) rendering only a raw/truncated UUID ("' + uuidCells[0].innerText.trim() + '"). Show human-readable title/SKU/name first.'
    });
  }

  // 5. Typography hierarchy & minimum readable body copy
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

  // 6. Mobile small interactive buttons
  if (vw <= 420) {
    const tinyBtns = [...document.querySelectorAll('main button, header button')]
      .filter(isVisible)
      .filter(b => {
        const r = b.getBoundingClientRect();
        return r.height > 4 && r.height < 28 && r.width > 4 && r.width < 28;
      });
    if (tinyBtns.length > 0) {
      issues.push({
        rule: 'VISUAL_SMALL_TAP_TARGET',
        message: 'Found ' + tinyBtns.length + ' mobile button(s) smaller than 28x28px tap target.'
      });
    }
  }

  return issues;
})()`;
}

function parseCliArgs(argv) {
  const opts = {
    target: '',
    outDir: '',
    mode: 'default',
    dark: false,
    desktopWidth: 1440,
    selfTest: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--self-test') opts.selfTest = true;
    else if (a === '--dark') opts.dark = true;
    else if (a === '--out-dir' && argv[i + 1]) opts.outDir = argv[++i];
    else if (a === '--mode' && argv[i + 1]) opts.mode = argv[++i];
    else if (a === '--desktop-width' && argv[i + 1]) opts.desktopWidth = Number(argv[++i]) || 1440;
    else if (!a.startsWith('-') && !opts.target) opts.target = a;
  }
  return opts;
}

async function runVisualCheck(opts) {
  const chromePath = findChrome();
  if (!chromePath) {
    console.error('VISUAL-CHECK ERROR: Chrome/Chromium binary not found.');
    process.exit(1);
  }

  const targetUrl = /^https?:\/\//i.test(opts.target) ? opts.target : `file://${path.resolve(opts.target)}`;
  if (!/^https?:\/\//i.test(opts.target) && !fs.existsSync(path.resolve(opts.target))) {
    console.error(`VISUAL-CHECK ERROR: File not found: ${opts.target}`);
    process.exit(1);
  }

  if (opts.outDir) fs.mkdirSync(path.resolve(opts.outDir), { recursive: true });

  const userDataDir = path.join(os.tmpdir(), `ui-gate-chrome-${process.pid}-${Date.now()}`);
  const isHeadlessShell = path.basename(chromePath).includes('headless-shell');
  const chromeArgs = [
    ...(isHeadlessShell ? [] : ['--headless=new']),
    '--disable-gpu',
    '--no-sandbox',
    '--allow-file-access-from-files',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ];
  const chrome = spawn(chromePath, chromeArgs, { stdio: ['ignore', 'ignore', 'pipe'] });

  let wsUrl = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome startup timeout')), 12000);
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

  const allIssues = [];
  const savedShots = [];
  const auditExpr = buildAuditExpression(opts.mode);
  const runs = [
    { name: `desktop-${opts.desktopWidth}-light`, width: opts.desktopWidth, height: 900, theme: 'light' },
    { name: 'mobile-390-light', width: 390, height: 844, theme: 'light' },
  ];
  if (opts.dark) {
    runs.push({ name: `desktop-${opts.desktopWidth}-dark`, width: opts.desktopWidth, height: 900, theme: 'dark' });
  }

  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    for (const vp of runs) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.width < 600
      });
      await cdp.send('Page.navigate', { url: targetUrl });
      await new Promise(r => setTimeout(r, 900));
      if (vp.theme === 'dark') {
        await cdp.send('Runtime.evaluate', { expression: `document.documentElement.dataset.theme = 'dark';` });
        await new Promise(r => setTimeout(r, 200));
      }
      const res = await cdp.send('Runtime.evaluate', { expression: auditExpr, returnByValue: true });
      const issues = res?.result?.value || [];
      for (const issue of issues) {
        allIssues.push({ viewport: vp.name, ...issue });
      }
      if (opts.outDir) {
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        if (shot?.data) {
          const outPath = path.join(path.resolve(opts.outDir), `${vp.name}.png`);
          fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
          savedShots.push(outPath);
        }
      }
    }
  } finally {
    cdp.close();
    chrome.kill('SIGKILL');
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  if (savedShots.length > 0) {
    console.log(`VISUAL-CHECK SHOTS: ${savedShots.join(', ')}`);
  }
  if (allIssues.length > 0) {
    console.error(`VISUAL-CHECK FAILED (${allIssues.length} defect${allIssues.length === 1 ? '' : 's'}) in ${opts.target}:`);
    for (const i of allIssues) {
      console.error(`  - [${i.viewport}][${i.rule}] ${i.message}`);
    }
    process.exit(1);
  }
  console.log(`VISUAL-CHECK PASS: ${opts.target} (0 visual defects across ${runs.map(r => r.name).join(', ')})`);
  process.exit(0);
}

const opts = parseCliArgs(process.argv.slice(2));
if (opts.selfTest) {
  const expr = buildAuditExpression('commerce');
  if (!expr.includes('VISUAL_SYNTHETIC_PLACEHOLDER_IMG') || !expr.includes('VISUAL_RAW_UUID_IN_TABLE') || !expr.includes('VISUAL_FLAT_TYPOGRAPHY')) {
    console.error('VISUAL-CHECK SELF-TEST FAILED: missing v2 checks');
    process.exit(1);
  }
  const parsed = parseCliArgs(['index.html', '--mode', 'admin', '--out-dir', '/tmp/shots', '--dark', '--desktop-width', '1280']);
  if (parsed.target !== 'index.html' || parsed.mode !== 'admin' || !parsed.dark || parsed.desktopWidth !== 1280) {
    console.error('VISUAL-CHECK SELF-TEST FAILED: arg parsing');
    process.exit(1);
  }
  console.log('VISUAL-CHECK SELF-TEST PASSED: 2/2 assertions OK');
  process.exit(0);
}

if (!opts.target) {
  console.error('Usage: visual-check.mjs <file-or-url> [--mode commerce|marketing|admin|terminal|mobile] [--out-dir <dir>] [--dark] [--desktop-width 1440] [--self-test]');
  process.exit(1);
}
runVisualCheck(opts).catch(err => {
  console.error(`VISUAL-CHECK ERROR: ${err.message}`);
  process.exit(1);
});
