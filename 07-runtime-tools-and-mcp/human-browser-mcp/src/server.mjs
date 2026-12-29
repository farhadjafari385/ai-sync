import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { BrowserManager } from './browser-manager.mjs';
import {
  ensureCursorOverlay,
  humanClick,
  humanDrag,
  humanHover,
  humanMove,
  humanScroll,
  humanType,
  scrollElementIntoViewSmooth,
  sleep,
} from './motion.mjs';
import { captureSnapshot, resolveLocator } from './snapshot.mjs';

const SCREENSHOT_DIR = join(homedir(), '.local', 'share', 'human-browser-mcp', 'screenshots');
const MAX_EVAL_CHARS = 65536;

const speedSchema = z.enum(['natural', 'fast', 'careful']).optional();

const manager = new BrowserManager();

function textResult(text) {
  return { content: [{ type: 'text', text }] };
}

function jsonResult(data) {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

function wrapTool(handler) {
  return async (args = {}) => {
    try {
      return await handler(args);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        isError: true,
        content: [{ type: 'text', text: `Error: ${msg}` }],
      };
    }
  };
}

function hasLocatorArgs(args) {
  return Boolean(args.ref || args.selector || args.text || args.role);
}

async function resolveTarget(page, state, args) {
  if (hasLocatorArgs(args)) {
    return await resolveLocator(page, state.refCache, {
      ref: args.ref,
      selector: args.selector,
      text: args.text,
      role: args.role,
    });
  }
  if (typeof args.x === 'number' && typeof args.y === 'number') {
    return { x: args.x, y: args.y };
  }
  throw new Error('Provide a target using ref, selector, role, text, or both x and y.');
}

function updateRefCache(state, snapshot) {
  state.refCache.clear();
  for (const el of snapshot.elements) {
    state.refCache.set(el.ref, {
      role: el.role,
      name: el.name,
      placeholder: el.placeholder,
    });
  }
}

const server = new McpServer({
  name: 'human-browser',
  version: '1.0.0',
});

server.registerTool(
  'browser_open',
  {
    description:
      'Open or switch the human-motion Chrome browser mode (headed laptop window, headless background Chrome, or attach to an already-open Chrome via CDP). Optionally navigate to a URL.',
    inputSchema: {
      mode: z.enum(['headed', 'headless', 'attach']).optional(),
      url: z.string().optional(),
      cdpUrl: z.string().optional(),
      speed: speedSchema,
      showCursor: z.boolean().optional(),
      viewportWidth: z.number().int().min(320).max(3840).optional(),
      viewportHeight: z.number().int().min(240).max(2160).optional(),
    },
  },
  wrapTool(async (args) => {
    const page = await manager.open(args);
    if (args.url) {
      await page.goto(args.url, { waitUntil: 'load', timeout: 30000 });
    }
    if (manager.showCursor) {
      await ensureCursorOverlay(page, true);
    } else {
      await ensureCursorOverlay(page, false);
    }
    const status = await manager.getStatus();
    return jsonResult(status);
  })
);

server.registerTool(
  'browser_status',
  {
    description: 'Report browser connection status, active mode, open tabs, active URL/title, cursor coordinates, and motion settings.',
    inputSchema: {},
  },
  wrapTool(async () => {
    return jsonResult(await manager.getStatus());
  })
);

server.registerTool(
  'browser_navigate',
  {
    description: 'Navigate the active browser tab to a URL.',
    inputSchema: {
      url: z.string(),
      waitUntil: z.enum(['load', 'domcontentloaded', 'networkidle', 'commit']).optional(),
      timeoutMs: z.number().int().min(1000).max(120000).optional(),
    },
  },
  wrapTool(async ({ url, waitUntil = 'load', timeoutMs = 30000 }) => {
    const page = await manager.ensurePage();
    await page.goto(url, { waitUntil, timeout: timeoutMs });
    if (manager.showCursor) {
      await ensureCursorOverlay(page, true);
    }
    const title = await page.title().catch(() => '');
    return jsonResult({ url: page.url(), title });
  })
);

server.registerTool(
  'browser_snapshot',
  {
    description:
      'Capture a compact DOM snapshot of visible interactive elements with refs (e1, e2, ...), page text excerpt, and passive login/2FA/CAPTCHA handoff hints.',
    inputSchema: {
      maxElements: z.number().int().min(1).max(400).optional(),
      maxTextChars: z.number().int().min(0).max(20000).optional(),
    },
  },
  wrapTool(async ({ maxElements = 150, maxTextChars = 4000 }) => {
    const page = await manager.ensurePage();
    const state = manager.getPageState(page);
    const snap = await captureSnapshot(page, { maxElements, maxTextChars });
    updateRefCache(state, snap);
    return textResult(snap.formatted);
  })
);

server.registerTool(
  'browser_move',
  {
    description: 'Move the mouse smoothly along a curved human-like Bezier path to an element or x/y coordinates.',
    inputSchema: {
      ref: z.string().optional(),
      selector: z.string().optional(),
      text: z.string().optional(),
      role: z.string().optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      speed: speedSchema,
    },
  },
  wrapTool(async (args) => {
    const page = await manager.ensurePage();
    const state = manager.getPageState(page);
    const speed = args.speed || manager.speed;
    const target = await resolveTarget(page, state, args);

    let finalPt;
    if (target && typeof target.boundingBox === 'function') {
      const box = await scrollElementIntoViewSmooth(page, state.cursor, target, {
        speed,
        showCursor: manager.showCursor,
      });
      if (!box) throw new Error('Target element has no visible bounding box.');
      finalPt = await humanMove(
        page,
        state.cursor,
        box.x + box.width * 0.5,
        box.y + box.height * 0.5,
        { speed, showCursor: manager.showCursor }
      );
    } else {
      finalPt = await humanMove(page, state.cursor, target.x, target.y, {
        speed,
        showCursor: manager.showCursor,
      });
    }
    return jsonResult({ movedTo: finalPt });
  })
);

server.registerTool(
  'browser_hover',
  {
    description: 'Smoothly glide the mouse to an element or coordinates and dwell so hover menus and tooltips open naturally.',
    inputSchema: {
      ref: z.string().optional(),
      selector: z.string().optional(),
      text: z.string().optional(),
      role: z.string().optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      dwellMs: z.number().int().min(0).max(5000).optional(),
      speed: speedSchema,
    },
  },
  wrapTool(async (args) => {
    const page = await manager.ensurePage();
    const state = manager.getPageState(page);
    const target = await resolveTarget(page, state, args);
    const pt = await humanHover(page, state.cursor, target, {
      speed: args.speed || manager.speed,
      dwellMs: args.dwellMs,
      showCursor: manager.showCursor,
    });
    return jsonResult({ hoveredAt: pt });
  })
);

server.registerTool(
  'browser_click',
  {
    description:
      'Move along a curved path to an element or x/y coordinates, hover briefly, press mouse down, hold, and release naturally.',
    inputSchema: {
      ref: z.string().optional(),
      selector: z.string().optional(),
      text: z.string().optional(),
      role: z.string().optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      button: z.enum(['left', 'right', 'middle']).optional(),
      clickCount: z.number().int().min(1).max(3).optional(),
      speed: speedSchema,
    },
  },
  wrapTool(async (args) => {
    const page = await manager.ensurePage();
    const state = manager.getPageState(page);
    const target = await resolveTarget(page, state, args);
    const pt = await humanClick(page, state.cursor, target, {
      button: args.button || 'left',
      clickCount: args.clickCount || 1,
      speed: args.speed || manager.speed,
      showCursor: manager.showCursor,
    });
    return jsonResult({ clickedAt: pt, button: args.button || 'left', clickCount: args.clickCount || 1 });
  })
);

server.registerTool(
  'browser_type',
  {
    description:
      'Type text character-by-character with realistic keystroke cadence. If ref/selector is provided, moves to and clicks the field first.',
    inputSchema: {
      text: z.string(),
      ref: z.string().optional(),
      selector: z.string().optional(),
      clear: z.boolean().optional(),
      submit: z.boolean().optional(),
      speed: speedSchema,
    },
  },
  wrapTool(async (args) => {
    const page = await manager.ensurePage();
    const state = manager.getPageState(page);
    const target =
      args.ref || args.selector
        ? await resolveLocator(page, state.refCache, { ref: args.ref, selector: args.selector })
        : null;
    const res = await humanType(page, state.cursor, args.text, {
      target,
      clear: Boolean(args.clear),
      submit: Boolean(args.submit),
      speed: args.speed || manager.speed,
      showCursor: manager.showCursor,
    });
    return jsonResult(res);
  })
);

server.registerTool(
  'browser_press',
  {
    description: 'Press a keyboard key (with optional modifiers) on the currently focused element.',
    inputSchema: {
      key: z.string(),
      modifiers: z.array(z.enum(['Alt', 'Control', 'Meta', 'Shift'])).optional(),
    },
  },
  wrapTool(async ({ key, modifiers = [] }) => {
    const page = await manager.ensurePage();
    const combo = modifiers.length > 0 ? `${modifiers.join('+')}+${key}` : key;
    await page.keyboard.press(combo);
    return jsonResult({ pressed: combo });
  })
);

server.registerTool(
  'browser_scroll',
  {
    description:
      'Scroll smoothly using incremental eased mouse wheel events. Optionally target a scrollable container via ref or selector.',
    inputSchema: {
      deltaY: z.number().optional(),
      deltaX: z.number().optional(),
      steps: z.number().int().min(1).max(60).optional(),
      ref: z.string().optional(),
      selector: z.string().optional(),
      speed: speedSchema,
    },
  },
  wrapTool(async (args) => {
    const page = await manager.ensurePage();
    const state = manager.getPageState(page);
    const target =
      args.ref || args.selector
        ? await resolveLocator(page, state.refCache, { ref: args.ref, selector: args.selector })
        : null;
    const res = await humanScroll(page, state.cursor, {
      deltaY: args.deltaY ?? 480,
      deltaX: args.deltaX ?? 0,
      steps: args.steps,
      target,
      speed: args.speed || manager.speed,
      showCursor: manager.showCursor,
    });
    return jsonResult(res);
  })
);

server.registerTool(
  'browser_drag',
  {
    description: 'Perform a human-like drag-and-drop: move to source, press down, drag along a curved path, pause, and release at target.',
    inputSchema: {
      sourceRef: z.string().optional(),
      sourceSelector: z.string().optional(),
      fromX: z.number().optional(),
      fromY: z.number().optional(),
      targetRef: z.string().optional(),
      targetSelector: z.string().optional(),
      toX: z.number().optional(),
      toY: z.number().optional(),
      speed: speedSchema,
    },
  },
  wrapTool(async (args) => {
    const page = await manager.ensurePage();
    const state = manager.getPageState(page);
    const source =
      args.sourceRef || args.sourceSelector
        ? await resolveLocator(page, state.refCache, {
            ref: args.sourceRef,
            selector: args.sourceSelector,
          })
        : typeof args.fromX === 'number' && typeof args.fromY === 'number'
          ? { x: args.fromX, y: args.fromY }
          : null;
    const target =
      args.targetRef || args.targetSelector
        ? await resolveLocator(page, state.refCache, {
            ref: args.targetRef,
            selector: args.targetSelector,
          })
        : typeof args.toX === 'number' && typeof args.toY === 'number'
          ? { x: args.toX, y: args.toY }
          : null;
    if (!source || !target) {
      throw new Error('Provide both a source (sourceRef/sourceSelector or fromX/fromY) and target (targetRef/targetSelector or toX/toY).');
    }
    const res = await humanDrag(page, state.cursor, source, target, {
      speed: args.speed || manager.speed,
      showCursor: manager.showCursor,
    });
    return jsonResult(res);
  })
);

server.registerTool(
  'browser_select',
  {
    description: 'Move naturally to a native <select> element and select option value(s) or label(s).',
    inputSchema: {
      values: z.array(z.string()).min(1),
      ref: z.string().optional(),
      selector: z.string().optional(),
      speed: speedSchema,
    },
  },
  wrapTool(async (args) => {
    const page = await manager.ensurePage();
    const state = manager.getPageState(page);
    const locator = await resolveLocator(page, state.refCache, {
      ref: args.ref,
      selector: args.selector,
    });
    await humanHover(page, state.cursor, locator, {
      speed: args.speed || manager.speed,
      dwellMs: 80,
      showCursor: manager.showCursor,
    });
    const selected = await locator.selectOption(args.values);
    return jsonResult({ selected });
  })
);

server.registerTool(
  'browser_tabs',
  {
    description: 'List, create, switch, or close browser tabs.',
    inputSchema: {
      action: z.enum(['list', 'new', 'switch', 'close']),
      index: z.number().int().min(0).optional(),
      url: z.string().optional(),
    },
  },
  wrapTool(async ({ action, index, url }) => {
    if (action === 'list') {
      return jsonResult({ tabs: manager.listTabs() });
    }
    if (action === 'new') {
      const page = await manager.newTab(url);
      if (manager.showCursor) await ensureCursorOverlay(page, true);
      return jsonResult({ tabs: manager.listTabs(), activeUrl: page.url() });
    }
    if (action === 'switch') {
      if (typeof index !== 'number') throw new Error('Provide tab index for action="switch".');
      const page = await manager.switchTab(index);
      return jsonResult({ tabs: manager.listTabs(), activeUrl: page.url() });
    }
    if (action === 'close') {
      await manager.closeTab(index);
      return jsonResult({ tabs: manager.listTabs() });
    }
    throw new Error(`Unsupported tab action: ${action}`);
  })
);

server.registerTool(
  'browser_wait',
  {
    description: 'Wait for a selector, visible text, URL substring, and/or fixed duration in milliseconds.',
    inputSchema: {
      selector: z.string().optional(),
      text: z.string().optional(),
      urlIncludes: z.string().optional(),
      ms: z.number().int().min(0).max(30000).optional(),
      timeoutMs: z.number().int().min(100).max(60000).optional(),
    },
  },
  wrapTool(async ({ selector, text, urlIncludes, ms, timeoutMs = 15000 }) => {
    const page = await manager.ensurePage();
    if (selector) {
      await page.locator(selector).first().waitFor({ state: 'visible', timeout: timeoutMs });
    }
    if (text) {
      await page.getByText(text).first().waitFor({ state: 'visible', timeout: timeoutMs });
    }
    if (urlIncludes) {
      await page.waitForURL((u) => u.toString().includes(urlIncludes), { timeout: timeoutMs });
    }
    if (ms && ms > 0) {
      await sleep(ms);
    }
    return jsonResult({ ok: true, url: page.url() });
  })
);

server.registerTool(
  'browser_screenshot',
  {
    description: 'Capture a PNG screenshot of the active page, save it to disk, and optionally return it inline.',
    inputSchema: {
      fullPage: z.boolean().optional(),
      savePath: z.string().optional(),
      includeImage: z.boolean().optional(),
    },
  },
  wrapTool(async ({ fullPage = false, savePath, includeImage = true }) => {
    const page = await manager.ensurePage();
    const outPath = savePath || join(SCREENSHOT_DIR, `shot-${Date.now()}.png`);
    await mkdir(dirname(outPath), { recursive: true });
    const buffer = await page.screenshot({ fullPage, type: 'png' });
    await writeFile(outPath, buffer);

    const content = [{ type: 'text', text: `Saved screenshot (${buffer.length} bytes) to ${outPath}` }];
    if (includeImage) {
      content.push({
        type: 'image',
        data: buffer.toString('base64'),
        mimeType: 'image/png',
      });
    }
    return { content };
  })
);

server.registerTool(
  'browser_console',
  {
    description: 'Read recent console messages and page errors captured from the active tab.',
    inputSchema: {
      limit: z.number().int().min(1).max(100).optional(),
      clear: z.boolean().optional(),
    },
  },
  wrapTool(async ({ limit = 50, clear = false }) => {
    const page = await manager.ensurePage();
    const state = manager.getPageState(page);
    const entries = state.consoleLogs.slice(-limit);
    if (clear) {
      state.consoleLogs.length = 0;
    }
    return jsonResult({ count: entries.length, entries });
  })
);

server.registerTool(
  'browser_evaluate',
  {
    description: 'Evaluate a JavaScript expression in the active page and return its JSON-serialized result (capped at 64 KB).',
    inputSchema: {
      expression: z.string(),
    },
  },
  wrapTool(async ({ expression }) => {
    const page = await manager.ensurePage();
    const value = await page.evaluate(expression);
    let text;
    try {
      text = JSON.stringify({ value }, null, 2);
    } catch {
      text = JSON.stringify({ value: String(value) }, null, 2);
    }
    if (text.length > MAX_EVAL_CHARS) {
      text = `${text.slice(0, MAX_EVAL_CHARS)}\n... [truncated at ${MAX_EVAL_CHARS} chars]`;
    }
    return textResult(text);
  })
);

server.registerTool(
  'browser_close',
  {
    description: 'Close the managed Chrome browser, or safely disconnect without closing if attached to your personal Chrome via CDP.',
    inputSchema: {},
  },
  wrapTool(async () => {
    const wasExternal = manager.isExternalAttach;
    const wasShared = manager.isSharedManaged;
    await manager.close();
    return jsonResult({
      closed: true,
      modeNote: wasExternal
        ? 'Disconnected from external Chrome without closing it.'
        : wasShared
          ? 'Disconnected from shared managed Chrome without closing it.'
          : 'Closed managed browser.',
    });
  })
);

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  await manager.close().catch(() => {});
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.stdin.on('close', shutdown);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error('[human-browser-mcp] Server running on stdio');
