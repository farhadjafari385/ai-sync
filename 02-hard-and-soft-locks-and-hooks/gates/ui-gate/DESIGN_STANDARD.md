# Enterprise UI/UX & Frontend Architecture Standard (v3.0)

This standard applies to **every AI model and coding agent** (Antigravity/Gemini, Claude Code, Codex/Astra, Cursor, OpenCode, and all subagents) across **all current and new projects**. It is **mechanically enforced** by `~/.config/ui-gate/ui-gate.mjs` v3, `~/.config/ui-gate/visual-check.mjs` v2, `~/.config/prod-gate/prod-gate.mjs`, and global Git `pre-commit` hooks.

---

## 1. Strict Skill & Spec Precedence (Zero Rule-Conflict Paralysis)

Resolve every UI decision strictly in this order (higher wins):
1. **Project Contract (`PRODUCT.md` + `DESIGN.md`)** — defines surface mode per app, real user workflows, required API display fields, visual world, semantic tokens, and component library. Vendored legacy repo skills (e.g., old DevOps `design/skill/*`) NEVER override this v3 standard or surface-mode rules.
2. **`impeccable`** — creative direction, surface mode (`Persuade`, `Operate`, `Read`, `Experience`), visual critique, and polish.
3. **`product-design-ui-ux` (v3, surface-aware)** — layout archetypes, component ergonomics, token ladder, WCAG 2.2 AA accessibility, and Persian/RTL craft.
4. **`taste-copywriting` + `web-design-guidelines`** — human UX copy, micro-states, and web interface best practices.
- *Optional:* `taste-skill` (`design-taste-frontend`) is for greenfield marketing/landing/portfolio art exploration only. Do NOT apply its section quotas or `style.mjs` flow to admin consoles or transactional e-commerce screens.

---

## 2. Five Surface Archetypes (Never Style Every Product Like a DevOps Panel)

Every app or panel MUST declare its surface mode in `PRODUCT.md`. A monorepo with a storefront and an admin panel MUST declare separate modes for each app:

| Surface Mode | Products | Mandatory UX & Visual Bar | Forbidden Anti-Patterns |
| :--- | :--- | :--- | :--- |
| **`commerce`** | Storefronts, Marketplaces, Shop Flows | Real product photography (`object-fit: contain` on studio mats for cutouts; `cover` only for editorial banners), clear merchandising hierarchy (campaign hero, category discovery, curated shelves), rich product cards (brand, rating, variant swatches, wishlist, quick-add), instant URL-synced filters, visible mobile search & category entry, honest stock & seller signals. | DevOps monochrome austerity, `Ctrl K` dev shortcuts in shopper search, `<form method="get">` submit-button filters, silent `null -> in_stock` or hardcoded `Verified` badges, solid-color mock boxes. |
| **`marketing`** | Landing Pages, Product Sites, Portfolios | Bold display-to-body type scale (`h1 >= 2.0x body`), clear value proposition above the fold, proof-driven sections, single primary conversion CTA. | Flat wireframe headers, generic stock gradients, AI buzzword copy, `Lorem ipsum`. |
| **`admin`** | Operations Consoles, Backoffice, SaaS Panels | Human-identifiable rows **mandatory** (thumbnail + title + SKU/customer/warehouse name), real interactive charting library, operational action queues prioritized on mobile, slide-over detail drawers, `⌘K`/`Ctrl+K` quick jump, floating dirty-state save bar, collapsible sidebar groups closed on load. | Raw truncated UUIDs (`…3172f96f8f7c`) as primary table cells, hand-drawn `<svg>` 2-point charts, 1 polished dashboard + 16 raw CRUD `<select>`/`<Form>` dumps, button walls in table rows. |
| **`terminal`** | Trading Desks, Live Telemetry, Analytics | Dense scannable hairline grids, `tabular-nums` alignment, real time-series charts, unambiguous buy/sell/risk semantic tokens, stepped dark/light planes. | Muddy shadows, noisy decorative cards, inconsistent numeral alignment. |
| **`mobile`** | Native, Expo, PWA, Telegram Mini-Apps | Touch-first targets (`>= 44px`), thumb-zone bottom nav, native sheets/drawers, zero horizontal overflow at `360–390px`. | Desktop tables squeezed onto mobile, hidden primary actions, tiny `< 32px` tap controls. |

---

## 3. Default Enterprise Frontend Golden Stack

**All new web apps** MUST start with this stack (scaffold instantly with `ui-init --mode <mode> --with-starter`). **Existing apps** migrate incrementally on redesigned surfaces without adding new legacy CSS prefixes:
- **Styling & Tokens:** Tailwind CSS v4 (CSS-first `@theme` + **one** semantic token file) — NEVER author >1,500 lines of unstructured vanilla CSS with zero UI library, dual competing token vocabularies (`--accent` alongside `--color-primary`), or stacked era prefixes (`.dk-` + `.ov-` + `.sf-`).
- **Accessible Primitives:** Radix UI / Base UI / shadcn/ui (dialogs, drawers, popovers, dropdowns, tabs, selects, switches, comboboxes) — NEVER hand-code `<details>` dropdowns or raw native `<select>` filter walls.
- **Icons, Charts & Tables:** `lucide-react` (`1.5px` stroke), Recharts / ECharts / Lightweight Charts (NEVER hand-code `<svg>` data charts), TanStack Table, React Hook Form + Zod.
- **Single Design Source of Truth:** Keep **one** `PRODUCT.md`, **one** `DESIGN.md`, and **one** token/component layer. Delete stale prototype folders (`design/mockups`, `design/market`, `design/prototype`) once superseded.

---

## 4. Zero AI-Slop & Zero WordPress/CRUD Slop (Hard-Blocked by `ui-gate.mjs` v3)

### Blocked AI-Slop Tells
- **No emoji UI chrome** (`✨`, `🚀`, `⚡`, `📊`, `🔥`, `💎`, `🛒`, `🛍️`, `⭐`, etc.) — use uniform `1.5px` monoline SVG icons.
- **No synthetic AI gradients, gradient text, neon drop-glows, or floating blur orbs** (`blur-3xl`).
- **No glassmorphism soup** (`backdrop-filter: blur()` max 1 per file, e.g., sticky top bar).
- **No default `Inter`/`Roboto`/`Arial`-only typography** — pair an intentional display/editorial font with a refined body font and `tabular-nums`.
- **No `Lorem ipsum`, `via.placeholder`, `window.alert/confirm/prompt`, or `window.speechSynthesis` stubs.**

### Blocked WordPress / CRUD Wireframe Tells
- **No raw UUID primary table cells** — APIs and UI MUST display human titles, SKUs, customer/location names, and thumbnails.
- **No CSS `@layer` selector collisions or duplicate token vocabularies** across stylesheets.
- **No silent stock/trust lies** (`availability ?? "in_stock"` or hardcoded `Verified` badges without data backing).
- **No synthetic solid-color/striped mock boxes in visual reviews** — use real photography and realistic domain data before approving UI.
- **No DOM-freezing `.outerHTML` assertions in unit tests** — test accessible roles and behavior; lock Playwright pixel baselines ONLY *after* visual sign-off.

---

## 5. Accessibility, Responsive & Persian/RTL Native Parity

- Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`), real `<button>`/`<a>` (no `<div onClick>`), visible `:focus-visible` ring, WCAG 2.2 AA contrast (`>= 4.5:1` text, `>= 3:1` controls/boundaries).
- Zero horizontal overflow from `360px` mobile to `1440px+` desktop.
- **Persian / Arabic (`dir="rtl"` / `lang="fa"`):** Logical CSS properties ONLY (`margin-inline`, `padding-inline`, `border-inline`, `inset-inline-start/end`, `text-align: start/end`), `Vazirmatn` (or approved Persian variable font), `line-height: 1.72–1.8`, strict `letter-spacing: 0`, `<bdi dir="ltr">` around SKUs/IDs/emails/CIDRs.

---

## 6. Mandatory Visual-First Workflow & Verification Gates

1. **Contract first:** Ensure `PRODUCT.md` + `DESIGN.md` exist (run `ui-init` for new projects or `ui-audit` on existing repos). Verify backend APIs return human display fields (names, thumbnails, statuses) before building tables/cards.
2. **1 real-stack flagship screen first:** For redesigns/new apps, build 1 real screen with real photography & data, render `1440px` + `390px` (Light + Dark, RTL + LTR), inspect PNGs via `read_file`, get approval, then scale uniformly across all screens.
3. **Run mechanical gates before stopping:**
   - `node ~/.config/ui-gate/ui-gate.mjs --file <path>` (MUST exit `0`).
   - `ui-audit <project-dir>` (audit architecture, tokens, CSS collisions, UUIDs, mock media).
   - `node ~/.config/ui-gate/visual-check.mjs <path-or-url> --mode <mode> --out-dir <dir>` (checks overflow, text collisions, broken/synthetic images, raw UUID cells, flat typography, tap targets, and saves PNGs for `read_file` inspection).
   - `impeccable` hook / critique pass (0 unresolved issues).
