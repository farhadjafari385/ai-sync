#!/usr/bin/env node
/**
 * ui-init — Enterprise UI/UX Platform v3 Scaffolder (Zero External Dependencies)
 * Creates PRODUCT.md, DESIGN.md, and optional Tailwind v4 tokens + visual-review runner
 * so every new project starts enterprise-grade on Minute 1 by default.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VALID_MODES = ['commerce', 'admin', 'marketing', 'terminal', 'mobile'];

const MODE_PRESETS = {
  commerce: {
    label: 'Commerce / Storefront',
    impeccableMode: 'Persuade + Shop',
    displayFont: 'Familjen Grotesk',
    bodyFont: 'Public Sans',
    accentLight: '#c51942',
    accentHoverLight: '#a8143a',
    accentDark: '#e11d48',
    accentHoverDark: '#f43f5e',
    packages: 'tailwindcss @tailwindcss/postcss @radix-ui/react-dialog @radix-ui/react-dropdown-menu @radix-ui/react-tabs lucide-react',
    workflows: [
      'Home discovery: campaign hero with real photography, visual category browse, curated shelves (Offers, Bestsellers, New Arrivals).',
      'Category & search: instant URL-synced facet filters, removable active filter chips, mobile filter sheet.',
      'Product detail (PDP): gallery with clean studio framing, variant swatches, honest stock state, sticky buy box, tabbed specs & reviews.',
      'Cart & checkout: clear price/shipping summary, inline quote-error recovery, guided checkout steps.',
    ],
    apiFields: 'Every product/order endpoint MUST return human titles, brand, primary+secondary media URLs, real availability enum (never null->in_stock), and formatted currency minor units.',
    forbidden: 'No DevOps monochrome austerity, no Ctrl K dev badges in shopper search, no <form method="get"> submit-button filters, no solid-color mock placeholders.',
  },
  admin: {
    label: 'Admin / Operations Console',
    impeccableMode: 'Operate',
    displayFont: 'Plus Jakarta Sans',
    bodyFont: 'IBM Plex Sans',
    accentLight: '#2563eb',
    accentHoverLight: '#1d4ed8',
    accentDark: '#3b82f6',
    accentHoverDark: '#60a5fa',
    packages: 'tailwindcss @tailwindcss/postcss @radix-ui/react-dialog @radix-ui/react-dropdown-menu @radix-ui/react-tabs @radix-ui/react-select @tanstack/react-table recharts lucide-react cmdk',
    workflows: [
      'Operations home: actionable exception queue prioritized above vanity KPIs on mobile, interactive time-series charts (Recharts/ECharts).',
      'Resource tables (Orders, Products, Customers): human-readable primary cells (thumbnail + title + SKU/customer name — NEVER raw UUIDs), inline search/chip filters, slide-over detail drawer.',
      'Settings: borderless sticky category rail, hairline SettingRows, floating dirty-state save bar.',
      'Global keyboard navigation: Cmd/Ctrl+K command palette across all work areas.',
    ],
    apiFields: 'Every list endpoint MUST return human display names, SKUs, thumbnails/avatars, and location/customer names — never UUID-only lists.',
    forbidden: 'No raw truncated UUIDs as primary table identifiers, no hand-coded <svg> charts, no 1 polished dashboard + 15 raw CRUD forms, no button walls in table rows.',
  },
  marketing: {
    label: 'Marketing / Product Site',
    impeccableMode: 'Persuade',
    displayFont: 'Bricolage Grotesque',
    bodyFont: 'DM Sans',
    accentLight: '#0f766e',
    accentHoverLight: '#115e59',
    accentDark: '#14b8a6',
    accentHoverDark: '#2dd4bf',
    packages: 'tailwindcss @tailwindcss/postcss @radix-ui/react-dialog @radix-ui/react-accordion lucide-react',
    workflows: [
      'Above-the-fold opening: clear offer + single primary CTA + concrete product visual within 3 seconds.',
      'Proof & features: distinct visual rhythm, real UI demos/data, customer outcomes, transparent pricing.',
      'Conversion flow: low-friction signup/contact form with inline validation.',
    ],
    apiFields: 'Use real metrics, verified testimonials, and authentic product screenshots (zero Lorem ipsum or invented claims).',
    forbidden: 'No synthetic purple-to-cyan AI gradients, no bg-clip-text headings, no floating blur-3xl orbs, no generic Inter/Roboto defaults.',
  },
  terminal: {
    label: 'Trading / Analytics Terminal',
    impeccableMode: 'Operate (High-Density)',
    displayFont: 'Archivo',
    bodyFont: 'IBM Plex Sans',
    accentLight: '#0f766e',
    accentHoverLight: '#115e59',
    accentDark: '#14b8a6',
    accentHoverDark: '#2dd4bf',
    packages: 'tailwindcss @tailwindcss/postcss @radix-ui/react-dialog @radix-ui/react-tabs @tanstack/react-table lightweight-charts lucide-react',
    workflows: [
      'Live workspace: high-density hairline watchlist, real interactive candlestick/time-series chart, unambiguous order/action ticket.',
      'Approvals & risk: explicit confirmation dialogs for irreversible actions, immutable audit log table.',
    ],
    apiFields: 'Strict precision decimals, ISO timestamps, unambiguous status enums, and explicit currency/symbol metadata.',
    forbidden: 'No muddy drop shadows, no decorative KPI bloat, no non-tabular numeric columns.',
  },
  mobile: {
    label: 'Mobile / Mini-App',
    impeccableMode: 'Operate + Touch-First',
    displayFont: 'Plus Jakarta Sans',
    bodyFont: 'Public Sans',
    accentLight: '#2563eb',
    accentHoverLight: '#1d4ed8',
    accentDark: '#3b82f6',
    accentHoverDark: '#60a5fa',
    packages: 'tailwindcss @tailwindcss/postcss @radix-ui/react-dialog lucide-react',
    workflows: [
      'Thumb-zone navigation: bottom tab bar (3-5 destinations) + bottom sheets for filters and actions.',
      'Single-column stacked cards with >= 44px touch targets and zero horizontal overflow at 360-390px.',
    ],
    apiFields: 'Compact payloads with primary title, concise status, thumbnail, and single next action.',
    forbidden: 'No desktop multi-column tables crammed onto phones, no < 32px tap targets, no hidden primary search/action.',
  },
};

function renderProductMd(name, mode, rtl) {
  const p = MODE_PRESETS[mode];
  return `# ${name} — Product Contract (\`PRODUCT.md\`)

## Product & Surface Mode
- **Name:** ${name}
- **Surface Mode:** \`${mode}\` (${p.label} · Impeccable Mode: \`${p.impeccableMode}\`)
- **Primary Locales:** ${rtl ? '`fa-IR` (RTL, primary) + `en-US` (LTR)' : '`en-US` (LTR)'}
- **Governance:** Follows \`~/.config/ui-gate/DESIGN_STANDARD.md\` (v4.0) precedence:
  1. \`PRODUCT.md\` + \`DESIGN.md\`
  2. \`impeccable\`
  3. \`product-design-ui-ux\` (v4, surface-aware)
  4. \`taste-copywriting\` + \`web-design-guidelines\`

## Audience & Usage Context
- Primary users: domain operators and end-users completing real daily workflows in light/dark ambient lighting across desktop (\`1440px\`) and mobile (\`390px\`).

## Brand & Visual Direction
- Surface archetype: \`${mode}\` (\`${p.impeccableMode}\`) with calm, intentional contrast, zero decorative clutter, and clear primary vs secondary action hierarchy.

## Core User Workflows
${p.workflows.map((w, i) => `${i + 1}. ${w}`).join('\n')}

## Required Backend / API Display Contract
- ${p.apiFields}

## Explicit Anti-Patterns Refused
- ${p.forbidden}
- Zero AI-slop (emoji UI chrome, synthetic purple-cyan gradients, neon glows, glassmorphism soup, \`Inter\`-only defaults).
- Zero WordPress/CRUD slop (raw UUID table columns, >1,500 LOC raw CSS with no UI library, synthetic pink/grey mock boxes, DOM-freezing \`.outerHTML\` tests).
`;
}

function renderDesignMd(name, mode, rtl) {
  const p = MODE_PRESETS[mode];
  return `# ${name} — Design System (\`DESIGN.md\`)

Single source of truth for visual craft, tokens, typography, and component primitives.

## Surface & Visual Direction
- **Archetype:** \`${mode}\` (${p.label})
- **Light Surface Ladder:** Canvas \`#f4f6f9\` → Inset \`#f8fafc\` → Surface \`#ffffff\` → Hairline \`#e2e8f0\` → Text \`#111827\` / \`#4b5565\`
- **Dark Surface Ladder:** Canvas \`#0b0e13\` → Inset \`#10141c\` → Surface \`#151a24\` → Elevated \`#1c2331\` → Hairline \`rgba(255,255,255,0.09)\` → Text \`#f2f4f8\` / \`#b4bccb\`
- **Brand Accent:** Light \`${p.accentLight}\` (hover \`${p.accentHoverLight}\`) · Dark \`${p.accentDark}\` (hover \`${p.accentHoverDark}\`)

## Typography
- **Display (Latin):** \`${p.displayFont}\` (weights 500/600/700, tight tracking \`-0.02em\`)
- **Body (Latin):** \`${p.bodyFont}\` (weights 400/500/600, \`14–15px\`, leading \`1.55\`)
- **Monospace (IDs / SKUs / Metrics):** \`IBM Plex Mono\` (\`font-variant-numeric: tabular-nums\`, wrapped in \`<bdi dir="ltr">\`)
${rtl ? '- **Persian / RTL (`fa` / `ar`):** `Vazirmatn` (variable font, body leading `1.75`, strict `letter-spacing: 0`, logical CSS properties ONLY)\n' : ''}
## Frontend Golden Stack
- **CSS & Tokens:** Tailwind CSS v4 (\`@theme\` in \`src/styles/tokens.css\` — ONE token vocabulary)
- **Recommended Packages:**
  \`pnpm add ${p.packages}\`

## Visual Verification Gate (Before Marking Done)
1. \`node ~/.config/ui-gate/ui-gate.mjs --check-dir src\` (0 violations)
2. \`ui-audit .\` (Grade A/B, 0 architectural errors)
3. \`node ~/.config/ui-gate/visual-check.mjs <url> --mode ${mode} --dark --out-dir .visual-review\`
4. Inspect rendered \`desktop-1440-light.png\`, \`desktop-1440-dark.png\`, and \`mobile-390-light.png\` via \`read_file\` with **real data & real imagery**.
`;
}

function renderTokensCss(mode, rtl) {
  const p = MODE_PRESETS[mode];
  return `/* Single canonical semantic token sheet (Tailwind CSS v4 @theme + Light/Dark stepped planes) */
@import "tailwindcss";

@theme {
  --font-display: "${p.displayFont}", ${rtl ? '"Vazirmatn", ' : ''}system-ui, sans-serif;
  --font-sans: "${p.bodyFont}", ${rtl ? '"Vazirmatn", ' : ''}system-ui, sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, Menlo, monospace;

  --color-canvas: var(--bg-canvas);
  --color-inset: var(--bg-inset);
  --color-surface: var(--bg-surface);
  --color-elevated: var(--bg-elevated);
  --color-fg: var(--fg-primary);
  --color-fg-muted: var(--fg-secondary);
  --color-border: var(--border-subtle);
  --color-border-strong: var(--border-strong);
  --color-accent: var(--accent);
  --color-accent-hover: var(--accent-hover);
  --color-accent-fg: var(--accent-fg);
}

:root,
[data-theme="light"] {
  color-scheme: light;
  --bg-canvas: #f4f6f9;
  --bg-inset: #f8fafc;
  --bg-surface: #ffffff;
  --bg-elevated: #ffffff;
  --fg-primary: #111827;
  --fg-secondary: #4b5565;
  --fg-muted: #5b6475;
  --border-subtle: #e2e8f0;
  --border-strong: #7b8698;
  --accent: ${p.accentLight};
  --accent-hover: ${p.accentHoverLight};
  --accent-fg: #ffffff;
  --ok: #15803d;
  --warn: #a16207;
  --bad: #b91c1c;
  --shadow-card: 0 1px 2px rgb(15 23 42 / 0.04);
  --shadow-pop: 0 12px 32px rgb(15 23 42 / 0.12);
}

[data-theme="dark"] {
  color-scheme: dark;
  --bg-canvas: #0b0e13;
  --bg-inset: #10141c;
  --bg-surface: #151a24;
  --bg-elevated: #1c2331;
  --fg-primary: #f2f4f8;
  --fg-secondary: #b4bccb;
  --fg-muted: #8f98a9;
  --border-subtle: rgb(255 255 255 / 0.09);
  --border-strong: #5e6b7e;
  --accent: ${p.accentDark};
  --accent-hover: ${p.accentHoverDark};
  --accent-fg: #ffffff;
  --ok: #4ade80;
  --warn: #facc15;
  --bad: #f87171;
  --shadow-card: inset 0 1px 0 rgb(255 255 255 / 0.035);
  --shadow-pop: 0 16px 40px rgb(0 0 0 / 0.5);
}

@layer base {
  body {
    background-color: var(--bg-canvas);
    color: var(--fg-primary);
    font-family: var(--font-sans);
  }

  :focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
${rtl ? `
  :root:lang(fa),
  :root:lang(ar),
  :lang(fa),
  :lang(ar) {
    font-family: "Vazirmatn", system-ui, sans-serif;
    line-height: 1.75;
    letter-spacing: 0;
  }
` : ''}}

@layer components {
  .panel-surface {
    background-color: var(--bg-surface);
    border: 1px solid var(--border-subtle);
  }

  .overlay-surface {
    background-color: var(--bg-elevated);
    border: 1px solid var(--border-strong);
    box-shadow: var(--shadow-pop);
  }

  .safe-area-main {
    padding-top: calc(1.25rem + env(safe-area-inset-top));
    padding-bottom: calc(1.5rem + env(safe-area-inset-bottom));
    padding-inline-start: calc(1rem + env(safe-area-inset-left));
    padding-inline-end: calc(1rem + env(safe-area-inset-right));
  }
}`;
}

function renderVisualReviewScript(mode) {
  return `#!/usr/bin/env node
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const url = process.argv[2] || 'http://127.0.0.1:3000';
const outDir = process.argv[3] || '.visual-review';
const script = path.join(os.homedir(), '.config', 'ui-gate', 'visual-check.mjs');
const res = spawnSync(process.execPath, [script, url, '--mode', '${mode}', '--dark', '--out-dir', outDir], { stdio: 'inherit' });
process.exit(res.status ?? 1);
`;
}

function parseArgs(argv) {
  const opts = {
    dir: '.',
    mode: 'admin',
    name: '',
    rtl: false,
    withStarter: false,
    dryRun: false,
    force: false,
    selfTest: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--self-test') opts.selfTest = true;
    else if (a === '--rtl') opts.rtl = true;
    else if (a === '--with-starter') opts.withStarter = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--mode' && argv[i + 1]) opts.mode = argv[++i];
    else if (a === '--name' && argv[i + 1]) opts.name = argv[++i];
    else if (!a.startsWith('-')) opts.dir = a;
  }
  return opts;
}

function scaffold(opts) {
  if (!VALID_MODES.includes(opts.mode)) {
    console.error(`ui-init: invalid --mode "${opts.mode}". Choose one of: ${VALID_MODES.join(', ')}`);
    process.exit(1);
  }
  const targetDir = path.resolve(opts.dir);
  const projectName = opts.name || path.basename(targetDir);
  const files = [
    [path.join(targetDir, 'PRODUCT.md'), renderProductMd(projectName, opts.mode, opts.rtl), false],
    [path.join(targetDir, 'DESIGN.md'), renderDesignMd(projectName, opts.mode, opts.rtl), false],
  ];
  if (opts.withStarter) {
    files.push([path.join(targetDir, 'src', 'styles', 'tokens.css'), renderTokensCss(opts.mode, opts.rtl), false]);
    files.push([path.join(targetDir, 'scripts', 'visual-review.mjs'), renderVisualReviewScript(opts.mode), true]);
  }

  const created = [];
  const skipped = [];
  for (const [filePath, content, exec] of files) {
    const exists = fs.existsSync(filePath);
    if (exists && !opts.force) {
      skipped.push(filePath);
      continue;
    }
    if (opts.dryRun) {
      created.push(`[dry-run] ${filePath}`);
      continue;
    }
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, 'utf8');
    if (exec) {
      try { fs.chmodSync(filePath, 0o755); } catch {}
    }
    created.push(filePath);
  }

  return { created, skipped, preset: MODE_PRESETS[opts.mode] };
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log(`Usage:
  ui-init [dir] --mode <${VALID_MODES.join('|')}> [--name "App Name"] [--rtl] [--with-starter] [--dry-run] [--force] [--self-test]`);
  process.exit(0);
}

if (opts.selfTest) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-init-test-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({
      name: 'demo-shop',
      dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0', '@radix-ui/react-dialog': '^1.0.0' }
    }));
    const res = scaffold({ ...opts, dir: tmpDir, mode: 'commerce', name: 'DemoShop', rtl: true, withStarter: true });
    if (res.created.length !== 4) {
      console.error(`UI-INIT SELF-TEST FAILED: expected 4 created files, got ${res.created.length}`);
      process.exit(1);
    }
    const gate = path.join(__dirname, 'ui-gate.mjs');
    const chk = spawnSync(process.execPath, [gate, '--file', path.join(tmpDir, 'src', 'styles', 'tokens.css')], { encoding: 'utf8' });
    if (chk.status !== 0) {
      console.error(`UI-INIT SELF-TEST FAILED: tokens.css rejected by ui-gate:\n${chk.stderr}`);
      process.exit(1);
    }
    const aud = spawnSync(process.execPath, [gate, '--audit-project', tmpDir], { encoding: 'utf8' });
    if (aud.status !== 0) {
      console.error(`UI-INIT SELF-TEST FAILED: audit-project failed:\n${aud.stdout}\n${aud.stderr}`);
      process.exit(1);
    }
    console.log('UI-INIT SELF-TEST PASSED: 3/3 assertions OK');
    process.exit(0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const { created, skipped, preset } = scaffold(opts);
console.log(`ui-init (${opts.mode}): ${created.length} written, ${skipped.length} skipped (existing)`);
for (const f of created) console.log(`  + ${f}`);
for (const f of skipped) console.log(`  = ${f} (kept; pass --force to overwrite)`);
console.log(`\nGolden Stack install command:\n  pnpm add ${preset.packages}`);
