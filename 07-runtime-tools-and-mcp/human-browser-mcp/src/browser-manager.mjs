import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

function detectDefaultChromePath() {
  const candidates =
    process.platform === 'win32'
      ? [
          process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
          process.env['PROGRAMFILES(X86)'] && join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
          process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Chromium.app/Contents/MacOS/Chromium',
          ]
        : [
            '/usr/bin/google-chrome',
            '/usr/bin/google-chrome-stable',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
          ];
  for (const cand of candidates) {
    if (cand && existsSync(cand)) return cand;
  }
  return process.platform === 'win32'
    ? 'chrome.exe'
    : process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : '/usr/bin/google-chrome';
}

const DEFAULT_CHROME_PATH = detectDefaultChromePath();
const DEFAULT_PROFILE_DIR = join(homedir(), '.local', 'share', 'human-browser-mcp', 'chrome-profile');
const DEFAULT_MANAGED_CDP_PORT = 9333;
const DEFAULT_ATTACH_CDP_URL = 'http://127.0.0.1:9222';

async function probeCdp(cdpUrl, timeoutMs = 600) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const clean = cdpUrl.replace(/\/+$/, '');
    const res = await fetch(`${clean}/json/version`, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export class BrowserManager {
  constructor() {
    this.mode = process.env.HUMAN_BROWSER_MODE || 'headed';
    this.speed = process.env.HUMAN_BROWSER_SPEED || 'natural';
    this.showCursor = process.env.HUMAN_BROWSER_SHOW_CURSOR !== 'false';
    this.chromePath = process.env.HUMAN_BROWSER_CHROME_PATH || DEFAULT_CHROME_PATH;
    this.profileDir = process.env.HUMAN_BROWSER_PROFILE_DIR || DEFAULT_PROFILE_DIR;
    this.managedCdpPort = Number(process.env.HUMAN_BROWSER_MANAGED_CDP_PORT || DEFAULT_MANAGED_CDP_PORT);
    this.attachCdpUrl = process.env.HUMAN_BROWSER_CDP_URL || DEFAULT_ATTACH_CDP_URL;

    this.browser = null;
    this.context = null;
    this.activePage = null;
    this.activeMode = null;
    this.isExternalAttach = false;
    this.isSharedManaged = false;
    this.fallbackReason = null;

    this.pageStates = new WeakMap();
    this.attachedPages = new WeakSet();
  }

  getPageState(page) {
    let state = this.pageStates.get(page);
    if (!state) {
      state = {
        cursor: { x: 120, y: 120 },
        consoleLogs: [],
        refCache: new Map(),
      };
      this.pageStates.set(page, state);
    }
    return state;
  }

  attachPageListeners(page) {
    if (!page || this.attachedPages.has(page)) return;
    this.attachedPages.add(page);
    const state = this.getPageState(page);

    const pushLog = (entry) => {
      state.consoleLogs.push({
        time: new Date().toISOString(),
        ...entry,
      });
      if (state.consoleLogs.length > 100) {
        state.consoleLogs.splice(0, state.consoleLogs.length - 100);
      }
    };

    page.on('console', (msg) => {
      pushLog({
        type: msg.type(),
        text: msg.text(),
      });
    });
    page.on('pageerror', (err) => {
      pushLog({
        type: 'pageerror',
        text: err.message || String(err),
      });
    });
    page.on('close', () => {
      if (this.activePage === page) {
        this.activePage = null;
      }
    });
  }

  isAlive() {
    if (!this.context) return false;
    try {
      if (this.browser && typeof this.browser.isConnected === 'function' && !this.browser.isConnected()) {
        return false;
      }
      // Accessing pages() checks whether the context is still usable
      this.context.pages();
      return true;
    } catch {
      return false;
    }
  }

  async open(opts = {}) {
    const requestedMode = opts.mode || this.mode || 'headed';
    if (opts.speed) this.speed = opts.speed;
    if (typeof opts.showCursor === 'boolean') this.showCursor = opts.showCursor;
    if (opts.cdpUrl) this.attachCdpUrl = opts.cdpUrl;

    const needsRestart =
      !this.isAlive() ||
      this.activeMode !== requestedMode ||
      (requestedMode === 'attach' && opts.cdpUrl && opts.cdpUrl !== this._currentAttachUrl);

    if (needsRestart) {
      await this.close();
      await this._launch(requestedMode, opts);
    }

    const page = await this.ensurePage();
    if (opts.viewportWidth && opts.viewportHeight) {
      await page.setViewportSize({
        width: Number(opts.viewportWidth),
        height: Number(opts.viewportHeight),
      });
    }
    return page;
  }

  async _launch(requestedMode, opts = {}) {
    this.fallbackReason = null;
    this.isExternalAttach = false;
    this.isSharedManaged = false;
    this._currentAttachUrl = null;

    let effectiveMode = requestedMode;
    if (effectiveMode === 'headed' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
      effectiveMode = 'headless';
      this.fallbackReason = 'No DISPLAY or WAYLAND_DISPLAY found; fell back from headed to headless mode.';
    }

    if (effectiveMode === 'attach') {
      const cdpUrl = opts.cdpUrl || this.attachCdpUrl;
      const version = await probeCdp(cdpUrl, 1200);
      if (!version) {
        throw new Error(
          `Cannot reach Chrome CDP endpoint at ${cdpUrl}. Start Chrome with bin/launch-laptop-chrome.sh or enable remote debugging in chrome://inspect/#remote-debugging.`
        );
      }
      this.browser = await chromium.connectOverCDP(cdpUrl);
      this.isExternalAttach = true;
      this._currentAttachUrl = cdpUrl;
      const existingContexts = this.browser.contexts();
      this.context = existingContexts[0] || (await this.browser.newContext());
      this.activeMode = 'attach';
    } else if (effectiveMode === 'headed') {
      const managedUrl = `http://127.0.0.1:${this.managedCdpPort}`;
      const existing = await probeCdp(managedUrl, 500);
      if (existing) {
        this.browser = await chromium.connectOverCDP(managedUrl);
        this.isSharedManaged = true;
        const existingContexts = this.browser.contexts();
        this.context = existingContexts[0] || (await this.browser.newContext({ viewport: null }));
        this.activeMode = 'headed';
      } else {
        await mkdir(this.profileDir, { recursive: true });
        this.context = await chromium.launchPersistentContext(this.profileDir, {
          executablePath: this.chromePath,
          headless: false,
          viewport: null,
          args: [
            `--remote-debugging-port=${this.managedCdpPort}`,
            '--no-first-run',
            '--no-default-browser-check',
          ],
        });
        this.browser = this.context.browser();
        this.activeMode = 'headed';
      }
    } else {
      this.browser = await chromium.launch({
        executablePath: this.chromePath,
        headless: true,
        args: ['--no-first-run', '--no-default-browser-check'],
      });
      this.context = await this.browser.newContext({
        viewport: {
          width: Number(opts.viewportWidth || 1366),
          height: Number(opts.viewportHeight || 860),
        },
      });
      this.activeMode = 'headless';
    }

    if (this.browser) {
      this.browser.on('disconnected', () => {
        this.browser = null;
        this.context = null;
        this.activePage = null;
        this.activeMode = null;
        this.isExternalAttach = false;
        this.isSharedManaged = false;
      });
    }

    const pages = this.context.pages();
    for (const p of pages) {
      this.attachPageListeners(p);
    }
    this.activePage = pages[0] || null;
  }

  async ensurePage() {
    if (!this.isAlive()) {
      await this._launch(this.mode || 'headed');
    }

    if (this.activePage && !this.activePage.isClosed()) {
      this.attachPageListeners(this.activePage);
      return this.activePage;
    }

    const openPages = this.context.pages().filter((p) => !p.isClosed());
    if (openPages.length > 0) {
      this.activePage = openPages[0];
    } else {
      this.activePage = await this.context.newPage();
    }
    this.attachPageListeners(this.activePage);
    return this.activePage;
  }

  listTabs() {
    if (!this.isAlive()) return [];
    const pages = this.context.pages().filter((p) => !p.isClosed());
    return pages.map((p, index) => ({
      index,
      active: p === this.activePage,
      url: p.url(),
    }));
  }

  async switchTab(index) {
    if (!this.isAlive()) throw new Error('Browser is not open.');
    const pages = this.context.pages().filter((p) => !p.isClosed());
    if (index < 0 || index >= pages.length) {
      throw new Error(`Invalid tab index ${index}. Open tabs: ${pages.length}.`);
    }
    this.activePage = pages[index];
    this.attachPageListeners(this.activePage);
    await this.activePage.bringToFront().catch(() => {});
    return this.activePage;
  }

  async newTab(url) {
    if (!this.isAlive()) {
      await this.open();
    }
    const page = await this.context.newPage();
    this.attachPageListeners(page);
    this.activePage = page;
    if (url) {
      await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    }
    return page;
  }

  async closeTab(index) {
    if (!this.isAlive()) throw new Error('Browser is not open.');
    const pages = this.context.pages().filter((p) => !p.isClosed());
    const targetIdx = typeof index === 'number' ? index : pages.indexOf(this.activePage);
    if (targetIdx < 0 || targetIdx >= pages.length) {
      throw new Error(`Invalid tab index ${targetIdx}. Open tabs: ${pages.length}.`);
    }
    const target = pages[targetIdx];
    await target.close();
    const remaining = this.context.pages().filter((p) => !p.isClosed());
    this.activePage = remaining[Math.min(targetIdx, remaining.length - 1)] || null;
  }

  async getStatus() {
    const alive = this.isAlive();
    let activeUrl = null;
    let activeTitle = null;
    let cursor = { x: 120, y: 120 };
    const tabs = [];

    if (alive) {
      const pages = this.context.pages().filter((p) => !p.isClosed());
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        let title = '';
        try {
          title = await p.title();
        } catch {
          title = '';
        }
        tabs.push({
          index: i,
          active: p === this.activePage,
          url: p.url(),
          title,
        });
      }
      if (this.activePage && !this.activePage.isClosed()) {
        activeUrl = this.activePage.url();
        try {
          activeTitle = await this.activePage.title();
        } catch {
          activeTitle = '';
        }
        cursor = { ...this.getPageState(this.activePage).cursor };
      }
    }

    return {
      connected: alive,
      defaultMode: this.mode,
      activeMode: this.activeMode,
      isExternalAttach: this.isExternalAttach,
      isSharedManaged: this.isSharedManaged,
      fallbackReason: this.fallbackReason,
      speed: this.speed,
      showCursor: this.showCursor,
      activeUrl,
      activeTitle,
      cursor,
      tabs,
    };
  }

  async close({ forceKillShared = false } = {}) {
    const prevBrowser = this.browser;
    const prevContext = this.context;
    const wasExternal = this.isExternalAttach;
    const wasShared = this.isSharedManaged;

    this.browser = null;
    this.context = null;
    this.activePage = null;
    this.activeMode = null;
    this.isExternalAttach = false;
    this.isSharedManaged = false;
    this._currentAttachUrl = null;

    try {
      if (wasExternal || (wasShared && !forceKillShared)) {
        // Disconnect CDP only — never kill the user's or shared Chrome window.
        if (prevBrowser) {
          await prevBrowser.close().catch(() => {});
        }
      } else if (prevContext) {
        await prevContext.close().catch(() => {});
        if (prevBrowser) {
          await prevBrowser.close().catch(() => {});
        }
      } else if (prevBrowser) {
        await prevBrowser.close().catch(() => {});
      }
    } catch {
      // Ignore shutdown errors
    }
  }
}
