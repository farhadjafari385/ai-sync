# Components, Tokens, Golden Stack & Craft Reference (v3.0)

Concrete implementation tokens, primitives, and surface patterns shared across all agents and projects.

---

## 1. Default Enterprise Frontend Golden Stack

For **all new web applications** (Next.js App Router or Vite + React):
- **Styling & Tokens:** `tailwindcss` v4 (`@import "tailwindcss";` + `@theme` semantic variables in ONE `tokens.css`)
- **Accessible Primitives:** `@radix-ui/react-*` or `@base-ui-components/react` (or `shadcn/ui` built on top) — dialogs, sheets/drawers, dropdowns, tabs, selects, popovers, switches, tooltips, command palette (`cmdk`)
- **Icons:** `lucide-react` (`strokeWidth={1.5}`, `16px` UI / `18–20px` nav/header)
- **Data Tables (`admin` / `terminal`):** `@tanstack/react-table`
- **Charts (`admin` / `terminal`):** `recharts`, `echarts`, or `lightweight-charts` (never hand-coded `<svg>` polyline charts)
- **Forms:** `react-hook-form` + `zod`

**Strict Architecture Rules:**
- **One token vocabulary** per app (`--bg-canvas`, `--bg-inset`, `--bg-surface`, `--bg-elevated`, `--fg-primary`, `--fg-secondary`, `--fg-muted`, `--border-subtle`, `--border-strong`, `--accent`, `--accent-hover`, `--accent-fg`, `--ok`, `--warn`, `--bad`). Never alias two parallel token sets (`--accent` + `--color-primary`) in the same stylesheet.
- **Zero CSS `@layer` selector collisions:** Never define `.field`, `.choice`, `.crumbs`, `.pager`, `.tile`, `.card`, or `.table` in two competing stylesheets.
- **Zero dead prototype directories:** Maintain one `PRODUCT.md` and one `DESIGN.md` at repo root (or per app in a monorepo). Archive/remove superseded mockups immediately.

---

## 2. Surface & Elevation Ladder (Neutral Foundation)

### Dark Mode (Stepped Luminance — No Muddy Black Shadows)
- **L0 Canvas:** `#0b0e13`
- **L1 Sider / Recessed Inset:** `#10141c`
- **L2 Card / Surface / Row:** `#151a24` · `1px solid rgba(255,255,255,0.085)` · `inset 0 1px 0 rgba(255,255,255,0.035)`
- **L3 Elevated Popover / Drawer / Palette / Savebar:** `#1c2331` · `1px solid rgba(255,255,255,0.145)`
- **Recessed Track (Segmented / Toggle):** `#080a0f`
- **Input Background / Border:** `#0d1118` / `#5e6b7e` (`>= 3:1` WCAG AA boundary contrast)

### Light Mode (Calm Neutral Canvas + Crisp White Surfaces)
- **L0 Canvas:** `#f4f6f9` (or warm stone `#f7f6f3` for editorial/commerce brands)
- **L1 Inset / Table Header:** `#f8fafc`
- **L2 Surface / Card / Header:** `#ffffff` · `1px solid #e2e8f0` · whisper shadow `0 1px 2px rgba(15,23,42,0.04)`
- **Recessed Track (Segmented):** `#e6ecf2` · `1px solid #dce3ec`
- **Input Background / Border:** `#ffffff` / `#7b8698` (`>= 3:1` WCAG AA boundary contrast)

*Adapt brand accent, warmth, and radius to `DESIGN.md`, keeping `>= 4.5:1` text contrast and `>= 3:1` control boundary contrast in both themes.*

---

## 3. Typography & Bilingual RTL (`en` + `fa` / `ar`)

- **Latin (`en`):** Pair an intentional display face (e.g., `Plus Jakarta Sans`, `Familjen Grotesk`, `Archivo`, `Instrument Sans`, `Bricolage Grotesque`) with a crisp UI body face (`Public Sans`, `IBM Plex Sans`, `Geist`, `DM Sans`) and monospace (`IBM Plex Mono` / `JetBrains Mono`). Never default to plain `Inter`/`Roboto`/`Arial` alone.
- **Persian / Arabic (`fa` / `ar`):** `"Vazirmatn"` (variable font), body `line-height: 1.72–1.8`, headings `1.45`, **strict `letter-spacing: 0`** on every Persian/Arabic selector.
- **Numbers & Technical Isolation:** `font-variant-numeric: tabular-nums` on table columns, metrics, latencies, totals, and countdowns (proportional digits optional on Persian storefront display prices if `tnum` spaces Persian zero wide). Always wrap SKUs, IDs, emails, IPs, URLs, and slugs in `<bdi dir="ltr" translate="no">`.
- **RTL Mirroring:**
  - **Mirror:** navigation flow, breadcrumbs, directional chevrons/arrows, inline-start active indicators, table column order, drawers.
  - **Do NOT mirror:** chronological time-series charts, brand marks, checkmarks, search glass, media play/pause icons.

---

## 4. Component Patterns by Surface Archetype

### Commerce (`commerce`)
- **Header:** Single crisp bar or 2-tier commerce header; real brand wordmark/logo; prominent shopper search with live product thumbnails/prices (zero `Ctrl K` dev badge); visible mobile search bar or instant full-bar focus + category drawer; cart button with live count badge.
- **Product Card:** Clean media frame (`aspect-square` or `4/5`, `object-fit: contain` on studio mat for cutouts, hover secondary photo when available), subtle discount badge on media start-corner, optional brand line, 2-line clamped title, rating + review count, variant color dots, price stack (struck compare-at + bold current price + muted currency unit), quick-add + wishlist action.
- **Listing / Category:** Instant URL-synced facet filters (no submit-button wall), removable active filter chips above the grid, mobile filter sheet, clean 4/5-col desktop → 3-col tablet → 2-col mobile grid.
- **PDP:** Gallery with thumbnails + zoom, sticky buy box with variant swatches, verified real stock status (never fallback `null -> in_stock`), clear delivery/return summary, and single-indicator underline tabs for specs/reviews/Q&A (each review isolated with proper bidi alignment).

### Admin / Operations (`admin` & `terminal`)
- **Shell:** Fixed/sticky sidebar (`224–240px`) on L1 with collapsible groups **closed on initial load** (active closed group gets subtle fill + `3px` start indicator); topbar over main column with breadcrumbs, `⌘K`/`Ctrl+K` command palette trigger, locale/theme controls.
- **Tables (`.table`):** One card container, inline filter toolbar (search + segmented/chip filters — never raw stacked `<select>` walls), L1 header row, **human-readable primary cell** (thumbnail + `.cell-primary` 500/600 + `.cell-secondary` muted SKU/email — **NEVER** a bare truncated UUID), semantic `7px` status dots (`is-ok`, `is-warn`, `is-bad`, `is-off`), end-aligned `tabular-nums`, quiet ghost row actions on hover/focus (`Edit` + `⋯` overflow).
- **Detail Inspection:** Slide-over `Drawer` or dedicated detail page with pure single-indicator `2px` underline tabs (transparent active background, never pill + underline).
- **Settings:** Borderless `224px` sticky category rail + hairline-divided horizontal `SettingRow`s (human title + quiet `.code-chip` key + description `<= 60ch` on start, aligned control on end) + floating dirty-state save bar (`N unsaved changes · Discard · Save`).

---

## 5. Motion, States & Accessibility

- Crisp micro-transitions (`120–160ms` ease-out) on color, background, border, opacity, and subtle transform only; honor `@media (prefers-reduced-motion: reduce)`.
- Never set both `aria-selected` and `aria-pressed` on the same element.
- Always render explicit loading skeletons, clear empty states with one next action, and recoverable inline error notices (with retry action—never dead skeletons beside active submit buttons).
