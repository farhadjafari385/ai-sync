import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const SERVER_PATH = join(homedir(), '.local', 'share', 'human-browser-mcp', 'src', 'server.mjs');
const CHROME_PATH = process.env.HUMAN_BROWSER_CHROME_PATH || '/usr/bin/google-chrome';

const TEST_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Human Browser Telemetry Test</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 24px; background: #f8fafc; color: #0f172a; }
    .row { display: flex; gap: 20px; align-items: flex-start; margin-bottom: 20px; }
    #hover-zone { padding: 18px 24px; border: 2px solid #0284c7; border-radius: 8px; background: #e0f2fe; }
    #revealed-btn { display: none; margin-top: 10px; padding: 8px 14px; background: #0f766e; color: #fff; border: 0; border-radius: 6px; }
    #hover-zone.open #revealed-btn { display: inline-block; }
    #plain-btn { padding: 10px 18px; border: 1px solid #475569; border-radius: 6px; background: #fff; }
    #note-input { width: 320px; padding: 8px 10px; font-size: 14px; border: 1px solid #64748b; border-radius: 6px; }
    #scroll-box { width: 320px; height: 180px; overflow-y: auto; border: 1px solid #94a3b8; border-radius: 6px; padding: 8px; background: #fff; }
    .scroll-item { height: 60px; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; }
    #drag-src { width: 120px; height: 64px; background: #2563eb; color: #fff; border-radius: 8px; display: flex; align-items: center; justify-content: center; user-select: none; cursor: grab; }
    #drop-dst { width: 220px; height: 100px; border: 2px dashed #64748b; border-radius: 8px; display: flex; align-items: center; justify-content: center; background: #f1f5f9; }
    #drop-dst.done { border-color: #16a34a; background: #dcfce7; }
  </style>
</head>
<body>
  <div class="row">
    <div id="hover-zone">
      Hover Here
      <div><button id="revealed-btn" type="button">Confirm Hover Action</button></div>
    </div>
    <button id="plain-btn" type="button">Plain Action</button>
  </div>

  <div class="row">
    <input id="note-input" type="text" placeholder="Type note here" />
  </div>

  <div class="row">
    <div id="scroll-box"></div>
    <div id="drag-src">Drag Me</div>
    <div id="drop-dst">Drop Zone</div>
  </div>

  <script>
    window.__telemetry = {
      mouseMoves: [],
      hoverEntered: false,
      hoverMenuClicked: false,
      plainBtnClicked: false,
      keydowns: [],
      wheels: [],
      dragDown: false,
      dragMoves: 0,
      dragAllTrusted: true,
      dropped: false,
    };

    const box = document.getElementById('scroll-box');
    for (let i = 1; i <= 18; i++) {
      const div = document.createElement('div');
      div.className = 'scroll-item';
      div.textContent = 'Row ' + i;
      box.appendChild(div);
    }

    window.addEventListener('mousemove', (e) => {
      window.__telemetry.mouseMoves.push({
        x: e.clientX,
        y: e.clientY,
        t: performance.now(),
        isTrusted: e.isTrusted,
      });
    }, true);

    const hoverZone = document.getElementById('hover-zone');
    hoverZone.addEventListener('mouseenter', (e) => {
      if (e.isTrusted) {
        window.__telemetry.hoverEntered = true;
        hoverZone.classList.add('open');
      }
    });

    document.getElementById('revealed-btn').addEventListener('click', (e) => {
      window.__telemetry.hoverMenuClicked = Boolean(e.isTrusted);
    });

    document.getElementById('plain-btn').addEventListener('click', (e) => {
      window.__telemetry.plainBtnClicked = Boolean(e.isTrusted);
    });

    document.getElementById('note-input').addEventListener('keydown', (e) => {
      window.__telemetry.keydowns.push({
        key: e.key,
        t: performance.now(),
        isTrusted: e.isTrusted,
      });
    });

    box.addEventListener('wheel', (e) => {
      window.__telemetry.wheels.push({
        deltaY: e.deltaY,
        t: performance.now(),
        isTrusted: e.isTrusted,
      });
    });

    const dragSrc = document.getElementById('drag-src');
    const dropDst = document.getElementById('drop-dst');
    let dragging = false;

    dragSrc.addEventListener('mousedown', (e) => {
      dragging = true;
      window.__telemetry.dragDown = true;
      if (!e.isTrusted) window.__telemetry.dragAllTrusted = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      window.__telemetry.dragMoves += 1;
      if (!e.isTrusted) window.__telemetry.dragAllTrusted = false;
    });

    window.addEventListener('mouseup', (e) => {
      if (!dragging) return;
      dragging = false;
      if (!e.isTrusted) window.__telemetry.dragAllTrusted = false;
      const r = dropDst.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        window.__telemetry.dropped = true;
        dropDst.classList.add('done');
        dropDst.textContent = 'Dropped!';
      }
    });
  </script>
</body>
</html>`;

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(TEST_HTML);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForCdp(cdpUrl, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${cdpUrl}/json/version`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for CDP at ${cdpUrl}`);
}

function maxPerpDeviation(points) {
  if (points.length < 3) return 0;
  const start = points[0];
  const end = points[points.length - 1];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return 0;
  let maxDist = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const dist = Math.abs(dy * p.x - dx * p.y + end.x * start.y - end.y * start.x) / len;
    if (dist > maxDist) maxDist = dist;
  }
  return maxDist;
}

function parseTextJson(res) {
  assert.ok(!res.isError, `Tool returned error: ${JSON.stringify(res.content)}`);
  const text = res.content?.[0]?.text;
  assert.ok(typeof text === 'string', 'Expected text content');
  return JSON.parse(text);
}

async function createClient() {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_PATH],
    env: {
      ...process.env,
      DISPLAY: process.env.DISPLAY || ':1',
      HUMAN_BROWSER_CHROME_PATH: CHROME_PATH,
      HUMAN_BROWSER_MANAGED_CDP_PORT: String(await getFreePort()),
    },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'human-browser-verifier', version: '1.0.0' });
  await client.connect(transport);
  return { client, transport };
}

async function getTelemetry(client) {
  const res = await client.callTool({
    name: 'browser_evaluate',
    arguments: {
      expression: `({
        ...window.__telemetry,
        inputValue: document.getElementById('note-input').value,
        scrollTop: document.getElementById('scroll-box').scrollTop,
        hasCursorOverlay: Boolean(document.getElementById('__hb_cursor_root'))
      })`,
    },
  });
  return parseTextJson(res).value;
}

async function main() {
  const { server: httpServer, url } = await startTestServer();
  const tempRoot = await mkdtemp(join(tmpdir(), 'human-browser-verify-'));
  let client;
  let extChrome;

  try {
    ({ client } = await createClient());

    const toolsRes = await client.listTools();
    assert.ok(toolsRes.tools.length >= 18, `Expected >= 18 tools, got ${toolsRes.tools.length}`);
    console.log(`[PASS 0] Listed ${toolsRes.tools.length} MCP tools.`);

    // === PASS 1: Headless mode ===
    const openHeadless = parseTextJson(
      await client.callTool({
        name: 'browser_open',
        arguments: { mode: 'headless', url, speed: 'fast', showCursor: true },
      })
    );
    assert.equal(openHeadless.activeMode, 'headless');

    const snap = await client.callTool({ name: 'browser_snapshot', arguments: {} });
    assert.ok(!snap.isError, 'browser_snapshot failed');
    assert.ok(snap.content[0].text.includes('Interactive Elements'), 'Snapshot missing element list');

    // Hover to reveal menu, then click revealed button
    await client.callTool({
      name: 'browser_hover',
      arguments: { selector: '#hover-zone', dwellMs: 120, speed: 'fast' },
    });
    const afterHoverMoves = (await getTelemetry(client)).mouseMoves.length;
    const hoverCurve = maxPerpDeviation((await getTelemetry(client)).mouseMoves);

    await client.callTool({
      name: 'browser_click',
      arguments: { selector: '#revealed-btn', speed: 'fast' },
    });

    const typedText = 'Hello human browser!';
    await client.callTool({
      name: 'browser_type',
      arguments: { selector: '#note-input', text: typedText, clear: true, speed: 'fast' },
    });

    await client.callTool({
      name: 'browser_scroll',
      arguments: { selector: '#scroll-box', deltaY: 500, speed: 'fast' },
    });

    await client.callTool({
      name: 'browser_drag',
      arguments: { sourceSelector: '#drag-src', targetSelector: '#drop-dst', speed: 'fast' },
    });

    const shotPath = join(tempRoot, 'headless-check.png');
    const shotRes = await client.callTool({
      name: 'browser_screenshot',
      arguments: { savePath: shotPath, includeImage: false },
    });
    assert.ok(!shotRes.isError, 'browser_screenshot failed');
    const shotStat = await stat(shotPath);
    assert.ok(shotStat.size > 1000, `Screenshot too small: ${shotStat.size}`);

    const t1 = await getTelemetry(client);
    const allMovesTrusted = t1.mouseMoves.every((m) => m.isTrusted === true);
    const typingDurationMs =
      t1.keydowns.length >= 2 ? t1.keydowns[t1.keydowns.length - 1].t - t1.keydowns[0].t : 0;

    assert.ok(t1.mouseMoves.length >= 15, `Expected >= 15 mousemove events, got ${t1.mouseMoves.length}`);
    assert.equal(allMovesTrusted, true, 'All mousemove events must be isTrusted: true');
    assert.ok(hoverCurve > 1, `Expected curved hover trajectory (> 1px deviation), got ${hoverCurve.toFixed(2)}px`);
    assert.equal(t1.hoverEntered, true, 'Hover zone was not entered with trusted event');
    assert.equal(t1.hoverMenuClicked, true, 'Revealed hover menu button was not clicked');
    assert.equal(t1.inputValue, typedText, `Expected input "${typedText}", got "${t1.inputValue}"`);
    assert.ok(t1.keydowns.length >= typedText.length, `Expected >= ${typedText.length} keydowns, got ${t1.keydowns.length}`);
    assert.ok(typingDurationMs > 100, `Expected typing duration > 100ms, got ${typingDurationMs.toFixed(1)}ms`);
    assert.ok(t1.wheels.length >= 5, `Expected >= 5 wheel events, got ${t1.wheels.length}`);
    assert.ok(t1.scrollTop > 100, `Expected scrollTop > 100, got ${t1.scrollTop}`);
    assert.equal(t1.dropped, true, 'Drag-and-drop did not complete on drop zone');
    assert.equal(t1.dragAllTrusted, true, 'Drag pointer events were not all trusted');

    console.log(
      '[PASS 1: headless]',
      JSON.stringify({
        mouseMoves: t1.mouseMoves.length,
        afterHoverMoves,
        hoverMaxCurvePx: Number(hoverCurve.toFixed(2)),
        allMovesTrusted,
        hoverMenuClicked: t1.hoverMenuClicked,
        keydowns: t1.keydowns.length,
        typingDurationMs: Number(typingDurationMs.toFixed(1)),
        wheels: t1.wheels.length,
        scrollTop: t1.scrollTop,
        dragMoves: t1.dragMoves,
        dropped: t1.dropped,
        screenshotBytes: shotStat.size,
      })
    );

    await client.callTool({ name: 'browser_close', arguments: {} });

    // === PASS 2: Headed mode on DISPLAY=:1 ===
    const openHeaded = parseTextJson(
      await client.callTool({
        name: 'browser_open',
        arguments: { mode: 'headed', url, speed: 'fast', showCursor: true },
      })
    );
    assert.equal(openHeaded.activeMode, 'headed', `Expected headed mode, got ${openHeaded.activeMode} (${openHeaded.fallbackReason || 'no fallback'})`);

    await client.callTool({ name: 'browser_move', arguments: { x: 520, y: 260, speed: 'fast' } });
    await client.callTool({ name: 'browser_click', arguments: { selector: '#plain-btn', speed: 'fast' } });

    const t2 = await getTelemetry(client);
    assert.equal(t2.hasCursorOverlay, true, 'Expected #__hb_cursor_root overlay in headed mode');
    assert.equal(t2.plainBtnClicked, true, 'Expected plain button clicked in headed mode');
    assert.ok(t2.mouseMoves.length >= 10, `Expected >= 10 mousemoves in headed mode, got ${t2.mouseMoves.length}`);
    assert.equal(t2.mouseMoves.every((m) => m.isTrusted === true), true, 'Headed mousemoves must be trusted');

    console.log(
      '[PASS 2: headed]',
      JSON.stringify({
        activeMode: openHeaded.activeMode,
        hasCursorOverlay: t2.hasCursorOverlay,
        mouseMoves: t2.mouseMoves.length,
        plainBtnClicked: t2.plainBtnClicked,
      })
    );

    await client.callTool({ name: 'browser_close', arguments: {} });

    // === PASS 3: Attach mode via CDP ===
    const extPort = await getFreePort();
    const extProfile = join(tempRoot, 'ext-chrome-profile');
    const extCdpUrl = `http://127.0.0.1:${extPort}`;
    extChrome = spawn(
      CHROME_PATH,
      [
        '--headless=new',
        '--disable-gpu',
        `--remote-debugging-port=${extPort}`,
        `--user-data-dir=${extProfile}`,
        '--no-first-run',
        '--no-default-browser-check',
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    await waitForCdp(extCdpUrl, 12000);

    const openAttach = parseTextJson(
      await client.callTool({
        name: 'browser_open',
        arguments: { mode: 'attach', cdpUrl: extCdpUrl, speed: 'fast', showCursor: false },
      })
    );
    assert.equal(openAttach.activeMode, 'attach');
    assert.equal(openAttach.isExternalAttach, true);

    await client.callTool({ name: 'browser_navigate', arguments: { url } });
    const attachSnap = await client.callTool({ name: 'browser_snapshot', arguments: {} });
    assert.ok(!attachSnap.isError, 'Snapshot failed in attach mode');

    await client.callTool({ name: 'browser_click', arguments: { selector: '#plain-btn', speed: 'fast' } });
    const t3 = await getTelemetry(client);
    assert.equal(t3.plainBtnClicked, true, 'Expected plain button clicked in attach mode');
    assert.equal(t3.mouseMoves.every((m) => m.isTrusted === true), true, 'Attach mousemoves must be trusted');

    const closeAttach = parseTextJson(await client.callTool({ name: 'browser_close', arguments: {} }));
    assert.equal(closeAttach.closed, true);

    // Confirm external Chrome is STILL ALIVE after browser_close
    const stillAlive = await waitForCdp(extCdpUrl, 2000);
    assert.ok(stillAlive && stillAlive.Browser, 'External Chrome should still be running after browser_close');

    console.log(
      '[PASS 3: attach]',
      JSON.stringify({
        activeMode: openAttach.activeMode,
        plainBtnClicked: t3.plainBtnClicked,
        mouseMoves: t3.mouseMoves.length,
        externalChromeStillAlive: true,
        browserVersion: stillAlive.Browser,
      })
    );
  } finally {
    if (client) {
      await client.close().catch(() => {});
    }
    if (extChrome && !extChrome.killed) {
      extChrome.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((resolve) => httpServer.close(resolve));
    await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error('[VERIFY FAILED]', err);
  process.exit(1);
});
