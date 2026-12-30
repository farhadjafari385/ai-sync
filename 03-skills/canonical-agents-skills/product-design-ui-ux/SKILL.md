---
name: product-design-ui-ux
description: >-
  Surface-aware enterprise Product Design, UI craftsmanship, UX workflow, and
  Frontend System Design standard (v4.0) across Commerce Storefronts, Marketing
  Sites, Admin/Operations Consoles, Trading/Analytics Terminals, and Mobile Apps.
  Mechanically enforced by UI-GATE v4, VISUAL-CHECK v3, and PROD-GATE Lock #9.
---

# Surface-Aware Product Design, UI, UX & Frontend System Design (v4.0)

Design and engineer every screen to enterprise production craft—**never** like flashy AI-slop AND **never** like a bland WordPress starter theme or broken raw CRUD dump.

Follow strict precedence (`~/.config/ui-gate/DESIGN_STANDARD.md` v4):
1. Repo `PRODUCT.md` + `DESIGN.md` (surface mode, audience, brand world, real workflows, tokens)
2. `impeccable` (creative direction, modes, `reference/craft-floor.md`, `reference/operate.md` for admin/app UIs)
3. This skill (`product-design-ui-ux` v4 — surface archetypes, Tailwind v4 cascade law, primitives, RTL, visual receipts)
4. `taste-copywriting` + `web-design-guidelines` (microcopy, states, accessibility)

---

## Mandatory Pre-Code Gate (5 Decisions Before Writing UI — Enforced by Lock #9A–C)

1. **Surface Archetype (`commerce` | `marketing` | `admin` | `terminal` | `mobile`):** Never apply Admin/DevOps austerity to a consumer storefront or marketing flair to an operations console. In multi-app repos (`apps/storefront` + `apps/admin`), each app gets its own mode.
2. **Real User Workflow & Data Contract:** Name the primary user task, the exact human-readable fields required from the API (product titles, photos, SKUs, customer/warehouse/operator names — NEVER build tables or audit feeds around raw UUIDs or prefixed hex IDs like `op_91b5ea...`), and error/empty recovery paths.
3. **Component Architecture, Golden Stack & Tailwind CSS v4 Cascade Law:** Default new web apps to **Tailwind CSS v4 (`@theme`) + Radix/Base UI/shadcn primitives + `lucide-react` + Recharts/ECharts + TanStack Table**.
   - **CRITICAL Tailwind v4 rule:** Wrap ALL custom classes/element rules inside `@layer base` or `@layer components` — NEVER declare unlayered custom rules after `@import "tailwindcss";` (they override `@layer utilities` and wipe `<main>` padding to `0px`). Never use raw `padding: env(safe-area-inset-*)` without `calc(...)`/`max(...)`.
   - **NO raw native `<select>` walls** when Radix/Base UI/shadcn/MUI/AntD is installed.
4. **Surface, Type & Visual Hierarchy:** Define Light + Dark stepped surfaces, single-elevation cards (border OR shadow, never both), single primary CTA per viewport (never `variant="primary"` inside `.map()` loops), intentional Display + Body + Mono fonts (`Vazirmatn` + `tabular-nums` for Persian/RTL numerals — NEVER Latin `font-mono` on Persian digits!), and WCAG 2.2 AA contrast (`>= 4.5:1` normal, `>= 3:1` large/controls).
5. **1-Flagship-Screen-First & Authenticated Visual Receipt Plan (Lock #9C–D):** Build 1–2 flagship screens with real data first, run `visual-check.mjs` v3 (authenticated, multi-route, `1440px` + `390px`, Light + Dark, LTR + RTL), and inspect the rendered PNGs via `read_file` at **`MediaResolution: "high"`** BEFORE scaling to all screens.

---

## Surface Archetype Rules

### 1. `commerce` (Storefronts, Marketplaces, Cart & Checkout)
- **Visual merchandising leads:** High-craft campaign hero (real photography, clear value prop, single primary CTA), visual category discovery, curated multi-section shelves (Offers, Bestsellers, New Arrivals), and a complete trust footer.
- **Photography fit rules:** Use `object-fit: contain` on a clean studio mat (`--media-bg`) for product cutouts so items are never awkwardly cropped; use `object-fit: cover` only for editorial/lifestyle banners.
- **Rich product cards:** Brand/category eyebrow (optional), crisp 2-line title, rating + review count, variant/color swatches when present, clear discount hierarchy, quick-add & wishlist controls.
- **Zero-friction discovery:** Instant URL-synced filters/facets (never `<form method="get">` submit-button walls), active filter chips with 1-click clear, visible mobile search bar & category drawer, consumer-friendly search (never `Ctrl K` developer badges).
- **Honest trust & stock states:** Never default `null`/`undefined` availability to `"in_stock"`, never hardcode `"Verified seller"` unconditionally, and always show explicit error recovery if cart/shipping quotes fail.

### 2. `marketing` (Landing Pages, Product Launches, Portfolios)
- **Strong typographic scale:** `h1 >= 2.0x` body size, tight Latin tracking (`-0.025em`), generous section rhythm, clear visual focal point within 3 seconds.
- **Proof over fluff:** Concrete product UI/demos, real numbers, specific outcomes, and one crisp primary CTA per viewport.

### 3. `admin` (Operations Consoles, Multi-Vendor Backoffice, SaaS Settings)
- **Human-readable tables & feeds mandatory:** Primary cell/title = avatar/thumbnail + 2-level `.cell-stack` (human title `500/600` + muted secondary SKU/email/subtitle). **Never** render raw UUIDs or prefixed hex IDs (`op_91b5ea...`) as headlines or primary cells — enrich the API projection first.
- **Uniform craft across ALL pages:** Never polish only the Dashboard while leaving other views as raw `<select>` + `<Form>` dumps. Every view uses the same padded `<main>` gutter (`>= 20px` desktop, `>= 16px` mobile), accessible Select/Combobox primitives, hairline `DataTable`, slide-over detail `Drawer`, and quiet secondary/ghost row/card actions (never 6 competing solid primary buttons!).
- **Real data visualization:** Use Recharts / ECharts / Lightweight Charts with `maxBarSize` capped (e.g., `48px`) so single-point bar charts never become giant full-width rectangles — never hand-code static inline `<svg>` charts.
- **Ergonomics:** Collapsible sidebar groups start **closed** on load; pure single-indicator `2px` underline tabs (never pill + underline); recessed segmented controls; `⌘K`/`Ctrl+K` quick jump; borderless settings rail + hairline `SettingRow`s + floating dirty-state save bar. On mobile, surface actionable queues before vanity KPIs.

### 4. `terminal` (Trading Desks, Financial / Live Telemetry)
- High-density hairline grids, stepped dark/light luminance planes, strict `tabular-nums`, semantic status signals (`buy/sell/ok/warn/bad`), real candlestick/time-series charts, unambiguous risk/kill-switch confirmation flows.

### 5. `mobile` (Native, Expo, PWA, Mini-Apps)
- Thumb-zone navigation, `>= 44px` touch targets, bottom sheets instead of cramped modals, single-column stacked cards, zero horizontal overflow at `360–390px`.

---

## Ironclad Anti-Slop & Anti-Wireframe Rules (Mechanically Enforced — UI-GATE v4)

### Strictly Forbidden
1. **Flashy AI-slop:** Purple/indigo-to-cyan gradients, `bg-clip-text` gradient text, neon drop-glows, `blur-3xl` floating orbs, glassmorphism soup (`>1` `backdrop-filter`), emoji UI chrome (`✨🚀⚡📊🔥🛒`), `Lorem ipsum`, `Inter`/`Roboto`-only lazy defaults.
2. **Broken CSS & WordPress/CRUD slop:** Unlayered custom rules after `@import "tailwindcss"`, raw `padding: env(safe-area-inset-*)` without `calc()`/`max()`, >1,500 LOC raw CSS with zero primitive library, CSS `@layer` selector collisions, dual token vocabularies, raw UUID / prefixed hex ID primary cells or headlines, raw native `<select>` walls, `variant="primary"` repeated inside `.map()` loops, hand-drawn `<svg>` charts, `window.alert/confirm/prompt`, silent `?? "in_stock"` fallbacks.
3. **Double-boxing & double-elevation:** Never nest bordered cards inside bordered cards, combine 1px solid border + drop shadow on standard cards, or stack filled pill + underline bar on one tab/nav item.
4. **Fake or unauthenticated visual verification:** Never run `visual-check` on only a login screen (`VISUAL_LOGIN_WALL_ONLY`), never open UI screenshots with `MediaResolution: "low"` (`LOW_RES_UI_INSPECTION`), and never lock visual baselines on synthetic placeholder PNGs or `.outerHTML` tests.

---

## States, Accessibility & Bilingual RTL Parity

- **All 9 states designed:** `default`, `hover`, `active`, `focus-visible`, `dirty`, `disabled`, `loading` (skeleton), `empty` (clear next action), `error` (inline, recoverable).
- **WCAG 2.2 AA:** `>= 4.5:1` text, `>= 3:1` large text/inputs/boundaries/icons, semantic HTML (`<button>`, `<a>`, `<main>`, `<nav>`), visible `:focus-visible`, `@media (prefers-reduced-motion: reduce)`.
- **Persian / Arabic (`fa` / `ar`):** Logical CSS & logical Tailwind ONLY (`ms-*`, `me-*`, `ps-*`, `pe-*`, `border-s-*`, `text-start`, `padding-inline`), `Vazirmatn` font, `line-height: 1.72–1.8`, strict `letter-spacing: 0`, **NEVER `font-mono` on localized Persian digits**, `<bdi dir="ltr" className="font-mono">` around Latin SKUs/IDs/IPs/emails, and zero untranslated English strings inside i18n views.

See [components-and-patterns.md](./references/components-and-patterns.md) for concrete Light/Dark token ladders, Golden Stack packages, component anatomy, and RTL mirroring rules.

---

## Mandatory Final Quality Gate (All 4 Required)
1. `node ~/.config/ui-gate/ui-gate.mjs --check-dir <src>` (`0` violations).
2. `ui-audit .` (`0` architectural/file/compiled-CSS errors).
3. `node ~/.config/ui-gate/visual-check.mjs <url> --mode <mode> --dark --rtl --click-nav "<nav-sel>" --auth-script <auth.mjs> --out-dir <dir>` (`0` defects + passing `visual-receipt.json`) and `node ~/.config/ui-gate/impeccable-bridge.mjs --detect-url <url>`.
4. Inspect every saved PNG via `read_file` at **`MediaResolution: "high"`** — never self-grade or rubber-stamp broken padding, contrast, RTL, or raw IDs.
