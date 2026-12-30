# Enterprise UI/UX & Frontend Architecture Standard (v4.0)

This standard applies to **every AI model and coding agent** (Antigravity/Gemini, Claude Code, Codex/Astra, Cursor, OpenCode, and all subagents) across **all current and new projects**. It is **mechanically enforced** by `~/.config/ui-gate/ui-gate.mjs` v4, `~/.config/ui-gate/visual-check.mjs` v3, `~/.config/ui-gate/impeccable-bridge.mjs`, `~/.config/prod-gate/prod-gate.mjs` (Lock #9), OpenCode `ui-gate` plugin, and global Git `pre-commit` / `pre-push` hooks.

---

## 1. Strict Skill & Spec Precedence (Zero Rule-Conflict Paralysis)

Resolve every UI decision strictly in this order (higher wins):
1. **Project Contract (`PRODUCT.md` + `DESIGN.md`)** — defines surface mode per app, audience, visual world, real user workflows, required API display fields, semantic tokens, and component library. Vendored legacy repo skills (e.g., old DevOps `design/skill/*`) NEVER override this v4 standard or surface-mode rules.
2. **`impeccable`** — creative direction, surface mode (`Persuade`, `Operate`, `Read`, `Experience`), `reference/craft-floor.md` (mandatory read before any UI edit), `reference/operate.md` (for admin/app UIs), visual critique, and polish.
3. **`product-design-ui-ux` (v4, surface-aware)** — layout archetypes, component ergonomics, token ladder, WCAG 2.2 AA accessibility, and Persian/RTL craft.
4. **`taste-copywriting` + `web-design-guidelines`** — human UX copy, micro-states, and web interface best practices.
- *Optional:* `taste-skill` (`design-taste-frontend`) is for greenfield marketing/landing/portfolio art exploration only. Do NOT apply its section quotas or `style.mjs` flow to admin consoles or transactional e-commerce screens.

---

## 2. Five Surface Archetypes (Never Style Every Product Like a DevOps Panel)

Every app or panel MUST declare its surface mode in `PRODUCT.md`. A monorepo with a storefront and an admin panel MUST declare separate modes for each app:

| Surface Mode | Products | Mandatory UX & Visual Bar | Forbidden Anti-Patterns |
| :--- | :--- | :--- | :--- |
| **`commerce`** | Storefronts, Marketplaces, Shop Flows | Real product photography (`object-fit: contain` on studio mats for cutouts; `cover` only for editorial banners), clear merchandising hierarchy (campaign hero, category discovery, curated shelves), rich product cards (brand, rating, variant swatches, wishlist, quick-add), instant URL-synced filters, visible mobile search & category entry, honest stock & seller signals. | DevOps monochrome austerity, `Ctrl K` dev shortcuts in shopper search, `<form method="get">` submit-button filters, silent `null -> in_stock` or hardcoded `Verified` badges, solid-color mock boxes. |
| **`marketing`** | Landing Pages, Product Sites, Portfolios | Bold display-to-body type scale (`h1 >= 2.0x body`), clear value proposition above the fold, proof-driven sections, single primary conversion CTA. | Flat wireframe headers, generic stock gradients, AI buzzword copy, `Lorem ipsum`. |
| **`admin`** | Operations Consoles, Backoffice, SaaS Panels | Human-identifiable rows **mandatory** (thumbnail + title + SKU/customer/warehouse name), real interactive charting library (`maxBarSize` capped on sparse bars), operational action queues prioritized on mobile, slide-over detail drawers, `⌘K`/`Ctrl+K` quick jump, floating dirty-state save bar, collapsible sidebar groups closed on load, **single primary CTA per viewport**. | Raw truncated UUIDs (`…3172f96f8f7c`) or prefixed hex IDs (`op_91b5ea...`) as headlines/table cells, raw native `<select>` walls, primary blue CTA buttons repeated inside `.map()` grids, unlayered Tailwind v4 CSS wiping `<main>` padding, hand-drawn `<svg>` charts, 1 polished dashboard + 10 raw CRUD dumps. |
| **`terminal`** | Trading Desks, Live Telemetry, Analytics | Dense scannable hairline grids, `tabular-nums` alignment, real time-series charts, unambiguous buy/sell/risk semantic tokens, stepped dark/light planes. | Muddy shadows, noisy decorative cards, inconsistent numeral alignment. |
| **`mobile`** | Native, Expo, PWA, Telegram Mini-Apps | Touch-first targets (`>= 44px`), thumb-zone bottom nav, native sheets/drawers, zero horizontal overflow at `360–390px`. | Desktop tables squeezed onto mobile, hidden primary actions, tiny `< 32px` tap controls. |

---

## 3. Default Enterprise Frontend Golden Stack & Tailwind CSS v4 Cascade Law

**All new web apps** MUST start with this stack (scaffold instantly with `ui-init --mode <mode> --with-starter`). **Existing apps** migrate incrementally on redesigned surfaces without adding new legacy CSS prefixes:
- **Tailwind CSS v4 Cascade Layer Law (HARD-BLOCKED by `ui-gate.mjs` v4):**
  - After `@import "tailwindcss";`, **NEVER** declare custom utility/component/element CSS classes unlayered (only `:root` / `[data-theme]` token declarations, `@theme`, `@keyframes`, `@font-face`, `@property`, and `@media (prefers-reduced-motion)` may be unlayered).
  - Unlayered rules ALWAYS beat Tailwind `@layer utilities` (`px-*`, `py-*`, `bg-*`, `border-*`) and silently wipe content padding to `0px`. Put ALL custom classes inside `@layer base { ... }` or `@layer components { ... }`.
  - **NEVER** set raw `padding*: env(safe-area-inset-*)` without `calc(var(--pad) + env(...))` or `max(..., env(...))` — `env()` resolves to `0px` on desktop and normal mobile viewports.
- **Accessible Primitives (NO Raw `<select>` Walls):** Radix UI / Base UI / shadcn/ui (dialogs, drawers, popovers, dropdowns, tabs, selects, switches, comboboxes) — NEVER hand-code `<details>` dropdowns or dump raw native `<select>` elements in Golden Stack apps (hard-blocked by `ui-gate.mjs` v4 unless explicitly waived with `// ui-gate-allow: native-select (<reason>)`).
- **Icons, Charts & Tables:** `lucide-react` (`1.5px` stroke), Recharts / ECharts / Lightweight Charts (with `maxBarSize` on bar charts so single-item series never render giant solid rectangles; NEVER hand-code `<svg>` data charts), TanStack Table, React Hook Form + Zod.
- **Single Elevation Rule:** Declare elevation ONCE — 1px hairline border OR soft shadow, never both on standard cards (modals/drawers/popovers/toasts exempt).
- **Single Primary CTA Rule:** Reserve `variant="primary"` for the single primary page CTA. Never render `variant="primary"` inside `.map()` card/row loops (`NO_PRIMARY_BUTTON_SPAM`).
- **Single Design Source of Truth:** Keep **one** `PRODUCT.md`, **one** `DESIGN.md`, and **one** token/component layer. Delete stale prototype folders (`design/mockups`, `design/market`, `design/prototype`) once superseded.

---

## 4. Zero AI-Slop & Zero WordPress/CRUD Slop (Hard-Blocked by `ui-gate.mjs` v4)

### Blocked AI-Slop Tells
- **No emoji UI chrome** (`✨`, `🚀`, `⚡`, `📊`, `🔥`, `💎`, `🛒`, `🛍️`, `⭐`, etc.) — use uniform `1.5px` monoline SVG icons.
- **No synthetic AI gradients, gradient text, neon drop-glows, or floating blur orbs** (`blur-3xl`).
- **No glassmorphism soup** (`backdrop-filter: blur()` max 1 per file, e.g., sticky top bar).
- **No default `Inter`/`Roboto`/`Arial`-only typography** — pair an intentional display/editorial font with a refined body font and `tabular-nums`.
- **No `Lorem ipsum`, `via.placeholder`, `window.alert/confirm/prompt`, or `window.speechSynthesis` stubs.**

### Blocked WordPress / CRUD Wireframe Tells
- **No raw UUID or prefixed hex internal IDs (`op_91b5ea...`, `usr_...`)** as primary table cells or headlines — surface human display names/titles/SKUs first; demote IDs to muted `<bdi dir="ltr">` secondary metadata.
- **No unlayered Tailwind v4 CSS, raw `safe-area-inset` padding wipes, `@layer` selector collisions, or duplicate token vocabularies.**
- **No raw native `<select>` walls** when Radix/Base UI/shadcn/MUI/AntD is installed.
- **No silent stock/trust lies** (`availability ?? "in_stock"` or hardcoded `Verified` badges without data backing).
- **No synthetic solid-color/striped mock boxes in visual reviews** — use real photography and realistic domain data before approving UI.
- **No DOM-freezing `.outerHTML` assertions in unit tests** — test accessible roles and behavior; lock Playwright pixel baselines ONLY *after* visual sign-off.

---

## 5. Accessibility, Responsive & Persian/RTL Native Parity (Project-Aware Enforcement)

- Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`), real `<button>`/`<a>` (no `<div onClick>`), visible `:focus-visible` ring, WCAG 2.2 AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text & controls — mechanically verified by `visual-check.mjs` v3).
- Minimum `<main>` content padding `>= 12px` and `>= 8px` breathing room from sidebar, topbar, and viewport edges (`VISUAL_ZERO_CONTENT_PADDING`, `VISUAL_EDGE_FLUSH_CONTROL`).
- Zero horizontal overflow from `360px` mobile to `1440px+` desktop.
- **Persian / Arabic (`dir="rtl"` / `lang="fa"`):**
  - Logical CSS & logical Tailwind classes ONLY (`ms-*`, `me-*`, `ps-*`, `pe-*`, `border-s-*`, `border-e-*`, `start-*`, `end-*`, `text-start`, `text-end`; `margin-inline`, `padding-inline`, `border-inline`).
  - `Vazirmatn` (or approved Persian variable font), `line-height: 1.72–1.8`, strict `letter-spacing: 0`.
  - **NEVER apply Latin `font-mono` (`IBM Plex Mono`, etc.) to localized Persian/Arabic numerals** (`formatNumber(..., locale)`) — Latin monospace fonts lack Persian glyphs and break `۰` into a dot/box (`RTL_PERSIAN_FONT_MONO`, `VISUAL_RTL_MONO_PERSIAN_NUMERAL`). Use `Vazirmatn` + `tabular-nums` for localized KPIs; wrap Latin IDs/IPs/emails/SKUs in `<bdi dir="ltr" className="font-mono">`.
  - Zero untranslated English prose sentences inside i18n-enabled RTL views (`RTL_HARDCODED_ENGLISH_IN_I18N`, `VISUAL_RTL_UNTRANSLATED_ENGLISH`).

---

## 6. Mandatory Visual-First Workflow & Mechanical Verification Gates (`prod-gate` Lock #9)

1. **Contract & Craft-Floor Prereq (Lock #9A):** Ensure `PRODUCT.md` + `DESIGN.md` exist (`ui-init` / `ui-audit`) and read `DESIGN_STANDARD.md` / `PRODUCT.md` + `impeccable/reference/craft-floor.md` + `product-design-ui-ux` BEFORE editing any app UI file.
2. **Senior UI Model Routing (Lock #9B):** Route major multi-screen UI builds/redesigns to `claudeAgent_2` (Opus, `effort: high`) via `delegate_task` (configurable in `~/.config/ui-gate/policy.json`); fast/weak models (`flash`/`helium`/`haiku`/`mini`) are gated by `UI_DELEGATE_WEAK_MODEL`.
3. **1 Real-Stack Flagship Screen First (Lock #9C):** Build 1–2 flagship screens with real data, pass `visual-check.mjs` v3 (`1440px` + `390px`, Light + Dark, LTR + RTL), and inspect high-res PNGs via `read_file` BEFORE creating screen #3+ (`UI_FLAGSHIP_GATE_UNAPPROVED`).
4. **Run All Mechanical Gates Before Stopping (Lock #9D):**
   - `node ~/.config/ui-gate/ui-gate.mjs --check-dir <src>` (MUST exit `0`).
   - `ui-audit <project-dir>` (MUST exit `0`, 0 errors, real file + compiled CSS audit).
   - `node ~/.config/ui-gate/visual-check.mjs <url> --mode <mode> --dark --rtl --click-nav "<nav-sel>" --auth-script <auth.mjs> --out-dir <dir>` — MUST authenticate on admin/terminal apps (`VISUAL_LOGIN_WALL_ONLY` blocks login-only screenshots), walk ALL nav routes, exit `0`, and emit a passing `visual-receipt.json`.
   - `node ~/.config/ui-gate/impeccable-bridge.mjs --detect-url <url>` (Ubuntu AppArmor-safe live `impeccable detect`).
   - Open the saved PNGs from `visual-receipt.json` via `read_file` with **`MediaResolution: "high"`** (never `"low"` — hard-blocked by `LOW_RES_UI_INSPECTION`).
