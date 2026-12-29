# Human-Browser MCP Server

A permanent, local **Model Context Protocol (MCP)** server that lets every AI provider inside T3 Code drive Google Chrome with authentic, browser-trusted (`isTrusted: true`) human-like motion:

- Smooth curved **cubic Bézier mouse trajectories** with minimum-jerk easing (not instant jumps)
- Natural **hover dwell** before clicks so hover-reveal menus and tooltips work reliably
- Realistic **press-hold-release clicks** (left/right/middle, single/double/triple)
- Character-by-character **typing cadence** with natural punctuation pauses
- Smooth **incremental mouse wheel scrolling** instead of sudden page jumps
- Curved **drag-and-drop** trajectories
- Optional **visible cursor overlay** (`#__hb_cursor_root`) so you can watch the AI move inside the page in real time
- Passive **login / 2FA / CAPTCHA handoff hints** in snapshots so the AI pauses for you instead of getting stuck

---

## Why This Exists

T3 Code's built-in internal browser (`preview_*`) only exposes direct single-step actions (`click`, `type`, `hover`, `scroll`, `drag`) with no curved mouse paths, no per-keystroke cadence, and no smooth incremental scrolling. Because `preview_*` is built into T3 Code itself, it cannot be patched from a workspace.

Registering `human-browser` as a T3 Code MCP server makes these 18 human-motion tools available to **all AI providers** in T3 Code while running against your real **Google Chrome** (`/usr/bin/google-chrome`).

> **Scope & Safety Boundary:** This server does **not** bypass CAPTCHAs, solve anti-bot challenges, or spoof browser fingerprints (`navigator.webdriver` is untouched, and no stealth flags are added). Its purpose is authentic UI interaction (hover menus, drag-and-drop, debounced inputs, smooth scrolling, live visibility) and clean human-in-the-loop handoff for logins, 2FA, and verification widgets.

---

## Installed Files & T3 Registration

- **Install directory:** `$HOME/.local/share/human-browser-mcp`
- **Entrypoint:** `$HOME/.local/share/human-browser-mcp/src/server.mjs`
- **Motion engine:** `$HOME/.local/share/human-browser-mcp/src/motion.mjs`
- **Snapshot & locator engine:** `$HOME/.local/share/human-browser-mcp/src/snapshot.mjs`
- **Browser lifecycle manager:** `$HOME/.local/share/human-browser-mcp/src/browser-manager.mjs`
- **Laptop Chrome CDP helper:** `$HOME/.local/share/human-browser-mcp/bin/launch-laptop-chrome.sh`
- **End-to-end verification suite:** `$HOME/.local/share/human-browser-mcp/test/verify.mjs`
- **Persistent headed profile:** `$HOME/.local/share/human-browser-mcp/chrome-profile`
- **Screenshots directory:** `$HOME/.local/share/human-browser-mcp/screenshots`

### Where It Is Registered & Global Default Rules

All 5 MCP registrations point to the same local server (`node $HOME/.local/share/human-browser-mcp/src/server.mjs`) with the exact name **`human-browser`**:

| Client / Tool | Config Location | Registration Method |
| --- | --- | --- |
| **T3 Code (all enabled providers)** | T3 Code MCP store | `t3_mcp_server_update` |
| **Claude Code CLI** | `$HOME/.claude.json` (user scope) | `claude mcp add --scope user ...` |
| **Codex / ChatGPT CLI** | `$HOME/.codex/config.toml` | `codex mcp add ...` |
| **OpenCode CLI** | `$HOME/.config/opencode/opencode.json` | `opencode mcp add --global ...` |
| **Antigravity (global)** | `$HOME/.gemini/config/mcp_config.json` | JSON `mcpServers["human-browser"]` |

**Shared environment variables configured everywhere:**
- `DISPLAY=":1"`
- `HUMAN_BROWSER_MODE="headed"` (default; can be switched per call via `browser_open`)
- `HUMAN_BROWSER_SPEED="natural"` (`natural` | `fast` | `careful`)
- `HUMAN_BROWSER_SHOW_CURSOR="true"`
- `HUMAN_BROWSER_CHROME_PATH="/usr/bin/google-chrome"`

Optional env overrides:
- `HUMAN_BROWSER_PROFILE_DIR` (defaults to `~/.local/share/human-browser-mcp/chrome-profile`)
- `HUMAN_BROWSER_MANAGED_CDP_PORT` (defaults to `9333`)
- `HUMAN_BROWSER_CDP_URL` (defaults to `http://127.0.0.1:9222`)

**Global default-browser rule files** (so providers pick `human-browser` by default for website browsing instead of raw Playwright or T3's `preview_*` tools):
- `$HOME/.gemini/config/GEMINI.md` (Antigravity — Rule 7)
- `$HOME/.claude/CLAUDE.md` (Claude Code — `# Default Human-Motion Browser Policy`)
- `$HOME/.codex/AGENTS.md` (Codex / ChatGPT — `# Default Human-Motion Browser Policy`, also symlinked by `$HOME/.config/opencode/AGENTS.md` for OpenCode)

**Quick status checks:**
```bash
claude mcp list
codex mcp list
opencode mcp list
```

> **About T3's internal browser (`preview_*`):** Because `preview_*` is compiled into T3 Code itself, its internal binary cannot be patched to emit curved mouse paths or per-keystroke cadence. Instead, the global rule above makes **`human-browser` MCP the default** for website browsing across all providers, and instructs providers to apply human-paced discipline whenever `preview_*` is explicitly requested (always chain `hover` before `click`, scroll in small incremental chunks, use `drag` for drag targets, and switch to `human-browser` if a site needs curved pointer trails, realistic typing cadence, or full Chrome).

> Note: Newly started T3 sessions and CLI sessions automatically load the registered `human-browser` MCP server and updated global rules.

---

## The 3 Browser Modes

You (or the AI) can switch modes anytime with `browser_open({ mode: "..." })`.

| Mode | What it does | Best for | Profile & Shutdown Behavior |
| --- | --- | --- | --- |
| **`headed`** *(default)* | Opens a real visible Google Chrome window on your laptop (`DISPLAY=:1`) with persistent cookies/logins and optional cursor dot. Automatically falls back to `headless` if no display is available. | Interactive browsing, watching the AI work, completing logins/2FA/CAPTCHAs manually. | Uses `~/.local/share/human-browser-mcp/chrome-profile` on CDP port `9333`. If another T3 thread already started it, new threads attach cleanly instead of failing with profile lock errors. |
| **`headless`** | Runs background Google Chrome with an isolated context (`1366x860` default viewport) and the exact same real CDP human-motion input pipeline. | Automated checks, scraping/reading pages in the background, parallel tasks that must not pop up windows. | Isolated fresh context per run; never collides with your laptop Chrome window. |
| **`attach`** | Connects via CDP to a Chrome browser you launched yourself (default `http://127.0.0.1:9222`). | Using your already-open laptop Chrome session and tabs. | `browser_close` **only disconnects** — it never closes your Chrome window. |

### How to use `attach` mode on your laptop Chrome

Run the helper script to launch a dedicated CDP-enabled Chrome window:

```bash
$HOME/.local/share/human-browser-mcp/bin/launch-laptop-chrome.sh
```

Or specify a custom port and profile directory:

```bash
$HOME/.local/share/human-browser-mcp/bin/launch-laptop-chrome.sh 9222 "$HOME/.local/share/human-browser-mcp/laptop-cdp-profile"
```

Then ask your AI provider to run `browser_open({ mode: "attach", cdpUrl: "http://127.0.0.1:9222" })`.

> On Chrome 144+ (this machine has Chrome 158), you can also enable remote debugging directly inside your regular browser via `chrome://inspect/#remote-debugging` if you prefer inspecting/approving connections there.

---

## Speed Profiles

| Profile | Motion Step Delay | Hover Dwell | Click Hold | Typing Delay (per char) | Scroll Tick Delay |
| --- | --- | --- | --- | --- | --- |
| **`natural`** *(default)* | 6–15 ms | 60–140 ms | 40–95 ms | 35–90 ms | 16–38 ms |
| **`fast`** | 3–7 ms | 25–55 ms | 20–45 ms | 15–38 ms | 10–22 ms |
| **`careful`** | 10–22 ms | 120–250 ms | 65–130 ms | 65–135 ms | 26–55 ms |

Pass `speed: "natural" | "fast" | "careful"` to `browser_open` (sets default) or to any individual action tool.

---

## All 18 MCP Tools

| Tool | Purpose |
| --- | --- |
| `browser_open` | Launch or switch mode (`headed` / `headless` / `attach`), optionally navigate to `url`, set `speed`, `showCursor`, `viewportWidth`, `viewportHeight`, or `cdpUrl`. |
| `browser_status` | Show connection state, active mode, open tabs, active URL/title, cursor coordinates, speed, and cursor overlay status. |
| `browser_navigate` | Navigate the active tab to a URL (`load`, `domcontentloaded`, `networkidle`, or `commit`). |
| `browser_snapshot` | Return visible interactive elements with refs (`e1`, `e2`, ...), page text excerpt, and passive login/2FA/CAPTCHA handoff hints. |
| `browser_move` | Move the pointer smoothly along a curved Bézier path to a ref, selector, role, text, or `x`/`y` coordinates. |
| `browser_hover` | Glide smoothly to an element or coordinates and dwell so hover menus/tooltips open naturally. |
| `browser_click` | Curved move → hover dwell → mouse down → hold → release (`left`/`right`/`middle`, `clickCount` 1–3). |
| `browser_type` | Click target (optional), clear (optional), type character-by-character with cadence, optionally press Enter (`submit`). |
| `browser_press` | Press a key with optional modifiers (`Alt`, `Control`, `Meta`, `Shift`). |
| `browser_scroll` | Smooth incremental mouse wheel scrolling on the page or inside a specific container (`ref`/`selector`). |
| `browser_drag` | Curved drag-and-drop from source (`sourceRef`/`sourceSelector` or `fromX`/`fromY`) to target (`targetRef`/`targetSelector` or `toX`/`toY`). |
| `browser_select` | Smoothly hover a native `<select>` and select option value(s) or label(s). |
| `browser_tabs` | `list`, `new`, `switch`, or `close` browser tabs. |
| `browser_wait` | Wait for a selector, visible text, URL substring, and/or fixed duration (`ms`). |
| `browser_screenshot` | Capture a PNG screenshot, save it to disk, and optionally return it inline to the AI model. |
| `browser_console` | Read (and optionally clear) the last 100 console messages and page errors on the active tab. |
| `browser_evaluate` | Execute JavaScript in the active page and return JSON-serialized output (capped at 64 KB). |
| `browser_close` | Close managed Chrome, or safely disconnect without closing when in `attach` or shared `headed` mode. |

---

## When to Use T3's Internal Browser vs `human-browser` MCP

- **Use T3's internal `preview_*` tools** for quick local dev-server inspection or simple static UI checks inside the T3 pane.
- **Use `human-browser` MCP** whenever you need:
  - Real curved mouse motion and hover trails (hover menus, canvas/rich editors, drag-and-drop)
  - Per-keystroke typing cadence (debounced search bars, custom inputs, rich text editors)
  - Smooth incremental wheel scrolling (lazy-loaded lists, scroll listeners)
  - Real Google Chrome (headed on your laptop with persistent logins, headless in the background, or attached to an existing CDP window)

---

## Human-in-the-Loop Workflow (Logins, 2FA & CAPTCHAs)

When `browser_snapshot` detects a visible password input, 2FA/OTP field, or CAPTCHA iframe (`recaptcha`, `hcaptcha`, `challenges.cloudflare.com`, `turnstile`), it outputs a `HANDOFF HINTS:` section. The AI should:

1. Ensure the browser is in **`headed`** (or **`attach`**) mode so you can see the window.
2. Stop automating and ask you to complete the login, 2FA code, or verification widget directly in the Chrome window.
3. Once you confirm it is done, call `browser_snapshot` again and continue in that same logged-in session.

---

## Verification & Troubleshooting

### Run the End-to-End Verification Suite

```bash
node $HOME/.local/share/human-browser-mcp/test/verify.mjs
```

This tests all 3 modes against real Google Chrome over the real MCP stdio protocol:
- **Pass 0:** Confirms all 18 MCP tools register properly.
- **Pass 1 (`headless`):** Verifies curved trusted `mousemove` path, hover-reveal menu click, per-character typing cadence, multi-event wheel scroll, drag-and-drop completion, and PNG screenshot capture.
- **Pass 2 (`headed` on `DISPLAY=:1`):** Verifies visible Chrome launches, `#__hb_cursor_root` overlay renders, and trusted pointer clicks work.
- **Pass 3 (`attach` via CDP):** Verifies attaching to an external Chrome instance, clicking with trusted events, and disconnecting on `browser_close` **without killing** the external Chrome process.

### Common Fixes

- **"Cannot reach Chrome CDP endpoint at http://127.0.0.1:9222":** Run `$HOME/.local/share/human-browser-mcp/bin/launch-laptop-chrome.sh` first, or use `mode: "headed"` instead of `mode: "attach"`.
- **Headed mode falls back to headless:** Check `echo $DISPLAY`. In X11 sessions on this laptop it is `:1`. `browser_status` reports `fallbackReason` when a fallback occurs.
- **Stale Chrome lock after a crash:** Only if no managed Chrome window is actually running, remove lock files (`SingletonLock`, `SingletonCookie`, `SingletonSocket`) inside `~/.local/share/human-browser-mcp/chrome-profile`.
- **Want headless by default for an agent prompt?** Simply tell the AI: *"Use `human-browser` in `headless` mode"* (or pass `HUMAN_BROWSER_MODE=headless` if you want to change the global default via `t3_mcp_server_update`).
