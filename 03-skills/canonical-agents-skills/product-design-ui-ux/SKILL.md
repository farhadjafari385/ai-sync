---
name: product-design-ui-ux
description: >-
  Surface-aware enterprise Product Design, UI craftsmanship, UX workflow, and
  Frontend System Design standard (v3.0) across Commerce Storefronts, Marketing
  Sites, Admin/Operations Consoles, Trading/Analytics Terminals, and Mobile Apps.
  Prevents both flashy AI-slop and bland WordPress/CRUD wireframes.
---

# Surface-Aware Product Design, UI, UX & Frontend System Design (v3.0)

Design and engineer every screen to enterprise production craft—**never** like flashy AI-slop AND **never** like a bland WordPress starter theme or raw OpenAPI CRUD dump.

Follow strict precedence (`~/.config/ui-gate/DESIGN_STANDARD.md`):
1. Repo `PRODUCT.md` + `DESIGN.md` (surface mode, brand world, real workflows, tokens)
2. `impeccable` (creative direction, modes, critique & polish)
3. This skill (`product-design-ui-ux` v3 — surface archetypes, primitives, RTL, architecture)
4. `taste-copywriting` + `web-design-guidelines` (microcopy, states, accessibility)

---

## Mandatory Pre-Code Gate (5 Decisions Before Writing UI)

1. **Surface Archetype (`commerce` | `marketing` | `admin` | `terminal` | `mobile`):** Never apply Admin/DevOps austerity to a consumer storefront or marketing flair to an operations console. In multi-app repos (`apps/storefront` + `apps/admin`), each app gets its own mode.
2. **Real User Workflow & Data Contract:** Name the primary user task, the exact human-readable fields required from the API (product titles, photos, SKUs, customer/warehouse names — NEVER build tables around raw UUIDs), and error/empty recovery paths.
3. **Component Architecture & Golden Stack:** Default new web apps to **Tailwind CSS v4 (`@theme`) + Radix/Base UI/shadcn primitives + `lucide-react` + Recharts/ECharts + TanStack Table**. On existing apps, reuse ONE token file and ONE primitive layer—never add a competing CSS prefix era or duplicate token aliases.
4. **Surface, Type & Visual Hierarchy:** Define Light + Dark stepped surfaces, intentional Display + Body + Mono fonts (`Vazirmatn` with `letter-spacing: 0` for `fa`/`ar`), `tabular-nums`, and contrast (`>= 4.5:1` text, `>= 3:1` controls).
5. **Real Content & Visual Proof Plan:** Use realistic domain copy and real photography/assets (never solid-color mock rectangles or `"Item 1..8"`). Verify `1440px` + `390px` Light/Dark/RTL PNGs via `visual-check.mjs --out-dir` and `read_file`.

---

## Surface Archetype Rules

### 1. `commerce` (Storefronts, Marketplaces, Cart & Checkout)
- **Visual merchandising leads:** High-craft campaign hero (real photography, clear value prop, single primary CTA), visual category discovery, curated multi-section shelves (Offers, Bestsellers, New Arrivals), and a complete trust footer.
- **Photography fit rules:** Use `object-fit: contain` on a clean studio mat (`--media-bg`) for product cutouts so items are never awkwardly cropped; use `object-fit: cover` only for editorial/lifestyle banners.
- **Rich product cards:** Brand/category eyebrow (optional), crisp 2-line title, rating + review count, variant/color swatches when present, clear discount hierarchy (discount pill + struck compare-at + bold current price + muted unit), quick-add & wishlist controls.
- **Zero-friction discovery:** Instant URL-synced filters/facets (never `<form method="get">` submit-button walls), active filter chips with 1-click clear, visible mobile search bar & category drawer, and consumer-friendly search (never `Ctrl K` developer badges).
- **Honest trust & stock states:** Never default `null`/`undefined` availability to `"in_stock"`, never hardcode `"Verified seller"` unconditionally, and always show explicit error recovery if cart/shipping quotes fail.

### 2. `marketing` (Landing Pages, Product Launches, Portfolios)
- **Strong typographic scale:** `h1 >= 2.0x` body size, tight Latin tracking (`-0.025em`), generous section rhythm, clear visual focal point within 3 seconds.
- **Proof over fluff:** Concrete product UI/demos, real numbers, specific outcomes, and one crisp primary CTA per viewport.

### 3. `admin` (Operations Consoles, Multi-Vendor Backoffice, SaaS Settings)
- **Human-readable tables mandatory:** Primary cell = thumbnail/avatar (where applicable) + 2-level `.cell-stack` (human title `500/600` + muted secondary SKU/email/subtitle). **Never** render raw truncated UUIDs (`…3172f96f8f7c`) as the primary identifier—fix or enrich the API/projection first.
- **Uniform craft across ALL pages:** Never polish only the Dashboard while leaving Orders, Products, Customers, and Settings as raw `<select>` + `<Form>` dumps. Every area uses the same shell, filter toolbar, hairline `DataTable`, slide-over detail `Drawer`, and quiet ghost row actions (`Edit` + `⋯`).
- **Real data visualization:** Use Recharts / ECharts / Lightweight Charts—never hand-code static inline `<svg>` charts with CSS-pinned tooltips.
- **Ergonomics:** Collapsible sidebar groups start **closed** on load; pure single-indicator `2px` underline tabs (never pill + underline); recessed segmented controls; `⌘K`/`Ctrl+K` quick jump; borderless settings rail + hairline `SettingRow`s + floating dirty-state save bar (`N unsaved changes · Discard · Save`). On mobile, surface actionable queues before vanity KPIs.

### 4. `terminal` (Trading Desks, Financial / Live Telemetry)
- High-density hairline grids, stepped dark/light luminance planes, strict `tabular-nums`, semantic status signals (`buy/sell/ok/warn/bad`), real candlestick/time-series charts, unambiguous risk/kill-switch confirmation flows.

### 5. `mobile` (Native, Expo, PWA, Mini-Apps)
- Thumb-zone navigation, `>= 44px` touch targets, bottom sheets instead of cramped modals, single-column stacked cards, zero horizontal overflow at `360–390px`.

---

## Ironclad Anti-Slop & Anti-Wireframe Rules (All Modes)

### Strictly Forbidden
1. **Flashy AI-slop:** Purple/indigo-to-cyan gradients, `bg-clip-text` gradient text, neon drop-glows, `blur-3xl` floating orbs, glassmorphism soup (`>1` `backdrop-filter`), emoji UI chrome (`✨🚀⚡📊🔥🛒`), `Lorem ipsum`, `Inter`/`Roboto`-only lazy defaults.
2. **WordPress / CRUD wireframe slop:** >1,500 LOC of unstructured raw CSS with zero primitive library, CSS `@layer` selector collisions, dual token vocabularies (`--accent` + `--color-primary`), stacked legacy prefixes (`.dk-`/`.ov-`/`.sf-`), raw UUID table columns, `<details>`/`<select>` filter walls, hand-drawn `<svg>` charts, `window.alert/confirm/prompt`, silent `?? "in_stock"` fallbacks.
3. **Double-boxing & indicator stacking:** Never nest bordered cards inside bordered cards or combine filled pill + underline bar on one tab/nav item.
4. **Fake visual verification:** Never evaluate or lock visual baselines on striped/solid-color placeholder PNGs or DOM-freezing `.outerHTML` unit assertions.

---

## States, Accessibility & Bilingual RTL Parity

- **All 9 states designed:** `default`, `hover`, `active`, `focus-visible`, `dirty`, `disabled`, `loading` (skeleton), `empty` (clear next action), `error` (inline, recoverable).
- **WCAG 2.2 AA:** `>= 4.5:1` text, `>= 3:1` inputs/boundaries/icons, semantic HTML (`<button>`, `<a>`, `<main>`, `<nav>`), visible `:focus-visible`, `@media (prefers-reduced-motion: reduce)`.
- **Persian / Arabic (`fa` / `ar`):** Logical CSS ONLY (`inline-size`, `margin-inline`, `padding-inline`, `inset-inline-start/end`, `text-align: start/end`), `Vazirmatn` font, `line-height: 1.72–1.8`, strict `letter-spacing: 0`, `<bdi dir="ltr">` around SKUs/IDs/IPs/emails.

See [components-and-patterns.md](./references/components-and-patterns.md) for concrete Light/Dark token ladders, Golden Stack packages, component anatomy, and RTL mirroring rules.

---

## Mandatory Final Quality Gate
1. Run `node ~/.config/ui-gate/ui-gate.mjs --file <path>` (0 violations).
2. Run `ui-audit .` on project root to verify architecture/tokens/clean SOT.
3. Run `node ~/.config/ui-gate/visual-check.mjs <url-or-file> --mode <mode> --out-dir <dir>` and inspect desktop (`1440px`) + mobile (`390px`) PNGs via `read_file`.
4. Never self-grade as "polished/modern"—let inspected real-data screenshots prove craft.
