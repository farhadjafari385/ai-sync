#!/usr/bin/env node
/**
 * Universal Deterministic Enterprise UI/UX, RTL, Anti-AI-Slop & Anti-Wireframe Gate (v4.0)
 * Enforces design & frontend architecture standards across Antigravity, Claude Code, Codex, Cursor, OpenCode, and Git.
 * Zero external dependencies — pure Node.js ESM.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const UI_EXTENSIONS = new Set([
  '.html', '.htm', '.css', '.scss', '.sass', '.less',
  '.jsx', '.tsx', '.vue', '.svelte', '.astro'
]);

const APP_JS_EXTENSIONS = new Set(['.ts', '.js', '.mjs', '.mts']);
const STUB_EXCLUDED_RE = /(?:^|\/)(?:(?:\.config|gates)\/(?:ui-gate|prod-gate|graphify-gate)|__tests__|tests?|spec)\/|\.(test|spec)\.[a-z]+$/i;
const FAKE_SPEECH_RE = new RegExp('\\b(?:' + 'SpeechSynthesis' + 'Utterance|window\\.' + 'speechSynthesis|' + 'speechSynthesis\\.speak)\\b', 'g');
const NATIVE_DIALOG_RE = new RegExp('\\bwindow\\.(?:' + 'prompt|alert|confirm)\\s*\\(', 'g');

const IGNORED_PATH_PARTS = [
  'node_modules', '.git', 'dist', 'build', '.next', '.nuxt',
  'coverage', '.cache', '.turbo', 'vendor', '.impeccable', 'graphify-out'
];

const TOKEN_FILE_RE = /(^|\/)(tokens|theme|variables|palette|design-tokens)\.(css|scss|ts|js)$/i;

const BANNED_EMOJI_RE = /[\u{2728}\u{1F680}\u{26A1}\u{1F4CA}\u{1F525}\u{1F48E}\u{1F389}\u{1F31F}\u{1F4A1}\u{1F6D2}\u{1F6CD}\u{1F512}\u{1F310}\u{1F3AF}\u{2B50}\u{1F4C8}\u{1F4B0}\u{1F3C6}\u{1F451}\u{1F381}\u{1F4E6}\u{2705}\u{274C}\u{1F449}]/gu;

const AI_GRADIENT_HEX_RE = /linear-gradient\([^)]*(#6366f1|#8b5cf6|#a855f7|#7c3aed|#9333ea|#ec4899|#c084fc)[^)]*(#06b6d4|#22d3ee|#3b82f6|#60a5fa|#ec4899|#f472b6)|linear-gradient\([^)]*(#06b6d4|#22d3ee|#3b82f6)[^)]*(#6366f1|#8b5cf6|#a855f7|#7c3aed|#ec4899)/gi;

const AI_TAILWIND_GRADIENT_RE = /\bfrom-(purple|indigo|violet|fuchsia)-\d{2,3}\b[^"'`]*\bto-(cyan|blue|pink|sky|teal|emerald)-\d{2,3}\b/g;

const GRADIENT_TEXT_RE = /bg-clip-text[^"'`]*text-transparent|-webkit-background-clip\s*:\s*text/gi;

const NEON_GLOW_RE = /box-shadow\s*:[^;]*(rgba\(\s*(99|139|168|124|6|34|236)\s*,\s*(102|92|85|58|182|211|72)\s*,|#6366f1|#8b5cf6|#a855f7|#06b6d4|#22d3ee)/gi;

const BLUR_ORB_RE = /\bblur-3xl\b|\bblur-\[\d{2,3}px\]|filter\s*:\s*blur\(\s*(6\d|7\d|8\d|9\d|\d{3,})px\s*\)/gi;

const LOREM_RE = /\blorem\s+ipsum\b|via\.placeholder\.com|placehold\.it|\bacme\s+corp\b/gi;

const DATED_HTML_RE = /<(center|marquee|font)\b|<table\b[^>]*\bborder\s*=/gi;

const PERSIAN_FONTS_RE = /Vazirmatn|Vazir|IRANSans|IRANYekan|Yekan|Dana|Estedad|Peyda|Sahel|Shabnam|Lalezar|Noto\s+(Naskh|Sans)\s+Arabic/i;

const SILENT_IN_STOCK_RE = /\bavailability\s*(?:\?\?|\|\|)\s*['"]in_stock['"]/g;
const RAW_UUID_ROW_HEADER_RE = /rowHeader\s*:\s*true[\s\S]{0,260}?(?:<Id\b|\.slice\(\s*-12\s*\))/g;
const PREFIXED_RAW_ID_LITERAL_RE = /\b(?:op|usr|cust|inst|srv|lic|ord|pay|tx|evt)_[0-9a-f]{10,}\b/gi;
const RAW_ID_HEADING_RE = /<(?:h[1-6]|th)\b[^>]*>\s*\{[^}]*\.(?:id|uuid|operator_id|actor_id|target_id|customer_id|instance_id|order_id)(?:\.slice\([^)]*\))?\s*\}\s*<\/(?:h[1-6]|th)>/gi;

const RAW_SAFE_AREA_PAD_RE = /\bpadding(?:-(?:top|bottom|left|right|inline|inline-start|inline-end|block|block-start|block-end))?\s*:\s*env\(\s*safe-area-inset-[a-z-]+\s*(?:,\s*0(?:px|rem|em)?\s*)?\)\s*(?:!important\s*)?[;}]/gi;

const RTL_PHYSICAL_TW_RE = /\b(?:ml|mr|pl|pr|border-l|border-r|rounded-l|rounded-r|left|right)-(?:\[[^\]]+\]|\d+(?:\.\d+)?|px|auto|full|sm|md|lg|xl|2xl|none)\b|\btext-(?:left|right)\b/g;

const OVERLAY_SELECTOR_RE = /overlay|modal|drawer|dialog|popover|dropdown|menu|tooltip|toast|floating|sheet|command/i;

const MODERN_UI_DEPS = [
  'tailwindcss',
  '@tailwindcss/',
  '@radix-ui/',
  '@base-ui-components/',
  '@headlessui/',
  'react-aria',
  'react-aria-components',
  'antd',
  '@mui/',
  '@chakra-ui/',
  '@mantine/',
  'daisyui',
  'primereact',
  'primevue',
  'vuetify',
  'nativewind',
  'tamagui',
  'react-native-paper',
];

const PRIMITIVE_UI_DEPS = [
  '@radix-ui/',
  '@base-ui-components/',
  '@headlessui/',
  'react-aria',
  'react-aria-components',
  'antd',
  '@mui/',
  '@chakra-ui/',
  '@mantine/',
  'primereact',
  'primevue',
  'vuetify',
];

const CHART_DEPS = [
  'recharts',
  'echarts',
  'chart.js',
  'react-chartjs-2',
  'lightweight-charts',
  '@nivo/',
  '@visx/',
  'apexcharts',
  'react-apexcharts',
  'victory',
  'plotly.js',
  'uplot',
];

const COLLISION_SELECTORS = [
  'field', 'choice', 'crumbs', 'pager', 'tile', 'price', 'toolbar',
  'btn', 'card', 'tab', 'tabs', 'table', 'modal', 'dialog', 'radio-card'
];

const projectCtxCache = new Map();

function isUiFile(filePath) {
  if (!filePath) return false;
  const norm = filePath.replace(/\\/g, '/');
  if (IGNORED_PATH_PARTS.some(part => norm.includes(`/${part}/`) || norm.startsWith(`${part}/`))) {
    return false;
  }
  if (norm.endsWith('.min.css') || norm.endsWith('.min.js')) return false;
  const ext = path.extname(norm).toLowerCase();
  return UI_EXTENSIONS.has(ext);
}

function isStubAuditFile(filePath) {
  if (!filePath) return false;
  const norm = filePath.replace(/\\/g, '/');
  if (IGNORED_PATH_PARTS.some(part => norm.includes(`/${part}/`) || norm.startsWith(`${part}/`))) {
    return false;
  }
  if (STUB_EXCLUDED_RE.test(norm)) return false;
  if (norm.endsWith('.min.js') || norm.endsWith('.min.css')) return false;
  const ext = path.extname(norm).toLowerCase();
  return UI_EXTENSIONS.has(ext) || APP_JS_EXTENSIONS.has(ext);
}

function stripTokenBlocks(content) {
  return content
    .replace(/:root\s*\{[^}]*\}/gs, '')
    .replace(/@theme(?:\s+inline)?\s*\{[^}]*\}/gs, '')
    .replace(/\[data-theme[^\]]*\]\s*\{[^}]*\}/gs, '')
    .replace(/\.dark\s*\{[^}]*\}/gs, '');
}

function stripCommentsPreserveLines(content) {
  return content
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
    .replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '))
    .replace(/data:image\/[^"')\s]+/g, '');
}

function stripCommentsAndDataUris(content) {
  return stripCommentsPreserveLines(content);
}

function extractStyleBlocks(content, ext) {
  if (ext === '.css' || ext === '.scss' || ext === '.sass' || ext === '.less') return content;
  const blocks = [...content.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
  return blocks.map(m => m[1]).join('\n');
}

function findLineNumber(content, index) {
  return content.slice(0, index).split('\n').length;
}

function findNearestPackageRoot(filePath) {
  if (!filePath) return null;
  let dir = path.dirname(path.resolve(filePath));
  const root = path.parse(dir).root;
  let hops = 0;
  while (dir && dir !== root && hops < 10) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    dir = path.dirname(dir);
    hops++;
  }
  return null;
}

function detectProjectContext(filePath, overrides = {}) {
  const pkgRoot = overrides.pkgRoot || findNearestPackageRoot(filePath);
  if (pkgRoot && projectCtxCache.has(pkgRoot) && !overrides.deps && overrides.isRtlProject === undefined) {
    return projectCtxCache.get(pkgRoot);
  }
  const ctx = {
    pkgRoot,
    deps: overrides.deps || [],
    hasUiLib: false,
    hasPrimitiveLib: false,
    isRtlProject: Boolean(overrides.isRtlProject),
  };

  if (pkgRoot && !overrides.deps) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'));
      ctx.deps = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) });
    } catch {
      // ignore
    }
  }
  ctx.hasUiLib = ctx.deps.some(d => MODERN_UI_DEPS.some(p => d === p || d.startsWith(p)));
  ctx.hasPrimitiveLib = ctx.deps.some(d => PRIMITIVE_UI_DEPS.some(p => d === p || d.startsWith(p)));

  if (pkgRoot && overrides.isRtlProject === undefined) {
    const probes = [
      path.join(pkgRoot, 'index.html'),
      path.join(pkgRoot, 'PRODUCT.md'),
      path.join(pkgRoot, 'DESIGN.md'),
      path.join(pkgRoot, 'src', 'styles', 'tokens.css'),
      path.join(pkgRoot, 'src', 'index.css'),
      path.join(pkgRoot, 'src', 'globals.css'),
      path.join(pkgRoot, 'src', 'lib', 'i18n.ts'),
      path.join(pkgRoot, 'src', 'lib', 'i18n.tsx'),
      path.join(pkgRoot, 'src', 'i18n.ts'),
    ];
    for (const p of probes) {
      if (!fs.existsSync(p)) continue;
      try {
        const txt = fs.readFileSync(p, 'utf8');
        if (
          PERSIAN_FONTS_RE.test(txt) ||
          /\bdir\s*=\s*["']rtl["']|['"]rtl['"]|\bfa-IR\b|\blang=["']fa\b|[\u0600-\u06FF]{3,}/i.test(txt)
        ) {
          ctx.isRtlProject = true;
          break;
        }
      } catch {
        // ignore
      }
    }
  }

  if (pkgRoot && !overrides.deps && overrides.isRtlProject === undefined) {
    projectCtxCache.set(pkgRoot, ctx);
  }
  return ctx;
}

/**
 * Parse top-level CSS blocks (brace-depth aware) to detect unlayered rules in Tailwind CSS v4
 * that override @layer utilities (such as `.safe-area-pad`, `.panel-surface`, `.control-input`).
 */
export function findTailwindV4UnlayeredViolations(cssText) {
  const results = [];
  if (!/@import\s+["']tailwindcss["']/.test(cssText)) return results;

  const src = stripCommentsPreserveLines(cssText);
  const len = src.length;
  let i = 0;

  const ALLOWED_UNLAYERED_AT = /^@(?:import|charset|namespace|theme|layer|keyframes|-webkit-keyframes|font-face|property|supports|container|starting-style|custom-variant|source|plugin|config|utility|variant)\b/i;

  const isTokenOnlyRule = (selector, body) => {
    const selNorm = selector.trim();
    const isThemeHost = /^(?::root|\[data-theme[^\]]*\]|\.dark)(?:\s*,\s*(?::root|\[data-theme[^\]]*\]|\.dark))*$/i.test(selNorm);
    if (!isThemeHost) return false;
    const decls = body.split(';').map(s => s.trim()).filter(Boolean);
    return decls.every(d => /^--[a-zA-Z0-9_-]+\s*:|^color-scheme\s*:/i.test(d));
  };

  while (i < len) {
    while (i < len && /\s/.test(src[i])) i++;
    if (i >= len) break;
    const start = i;

    // Read prelude up to '{' or ';'
    let inStr = null;
    while (i < len) {
      const ch = src[i];
      if (inStr) {
        if (ch === '\\') { i += 2; continue; }
        if (ch === inStr) inStr = null;
      } else {
        if (ch === '"' || ch === "'") inStr = ch;
        else if (ch === '{' || ch === ';') break;
      }
      i++;
    }
    if (i >= len) break;

    const prelude = src.slice(start, i).trim();
    if (src[i] === ';') {
      i++;
      continue;
    }

    // Consume block matching '{' ... '}'
    const blockStart = i;
    let depth = 0;
    inStr = null;
    while (i < len) {
      const ch = src[i];
      if (inStr) {
        if (ch === '\\') { i += 2; continue; }
        if (ch === inStr) inStr = null;
      } else {
        if (ch === '"' || ch === "'") inStr = ch;
        else if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) { i++; break; }
        }
      }
      i++;
    }

    const body = src.slice(blockStart + 1, Math.max(blockStart + 1, i - 1));
    if (!prelude) continue;

    if (prelude.startsWith('@')) {
      if (ALLOWED_UNLAYERED_AT.test(prelude)) continue;
      if (/^@media\b/i.test(prelude)) {
        if (/prefers-reduced-motion/i.test(prelude)) continue;
        // Inspect rules inside unlayered @media block (e.g. @media (pointer: fine) or breakpoints)
        if (/[.#a-zA-Z\[][^{]*\{/.test(body)) {
          results.push({
            rule: 'TAILWIND_V4_UNLAYERED_OVERRIDE',
            line: findLineNumber(src, start),
            message: `Unlayered "${prelude.slice(0, 60)}" in Tailwind CSS v4 stylesheet overrides @layer utilities. Wrap custom rules inside @layer base { ... } or @layer components { ... }.`
          });
        }
      }
      continue;
    }

    if (isTokenOnlyRule(prelude, body)) continue;

    results.push({
      rule: 'TAILWIND_V4_UNLAYERED_OVERRIDE',
      line: findLineNumber(src, start),
      message: `Unlayered CSS rule "${prelude.slice(0, 60)}" in Tailwind CSS v4 stylesheet ALWAYS overrides @layer utilities (px-*, py-*, bg-*, border-*). Move it inside @layer components { ... } or @layer base { ... }.`
    });
  }

  return results;
}

/**
 * Inspect compiled dist CSS for Tailwind v4 unlayered custom classes overriding @layer utilities.
 */
export function auditCompiledTailwindCss(cssText) {
  const issues = [];
  if (!/@layer\s+utilities\b/.test(cssText)) return issues;
  const idx = cssText.lastIndexOf('@layer utilities');
  if (idx === -1) return issues;
  // Walk past the @layer utilities { ... } block
  let braceStart = cssText.indexOf('{', idx);
  if (braceStart === -1) return issues;
  let depth = 0;
  let pos = braceStart;
  while (pos < cssText.length) {
    if (cssText[pos] === '{') depth++;
    else if (cssText[pos] === '}') {
      depth--;
      if (depth === 0) { pos++; break; }
    }
    pos++;
  }
  const trailing = cssText.slice(pos).replace(/@(?:keyframes|property|media\s*\(prefers-reduced-motion[^)]*\))[^{]*\{[\s\S]*?\}\s*\}?/g, '');
  const overrideRe = /\.([a-zA-Z_-][a-zA-Z0-9_-]*)\s*\{([^}]*(?:padding(?:-[a-z-]+)?|margin(?:-[a-z-]+)?|background-color|border)\s*:[^}]*)\}/g;
  const found = [];
  for (const m of trailing.matchAll(overrideRe)) {
    const cls = m[1];
    if (cls === 'dark') continue;
    found.push(`.${cls}`);
    if (found.length >= 6) break;
  }
  if (found.length > 0) {
    issues.push(`Compiled Tailwind v4 CSS contains unlayered class rule(s) after @layer utilities (${found.join(', ')}) which override Tailwind utility classes.`);
  }
  return issues;
}

/**
 * Check non-overlay CSS blocks for double elevation (1px solid border + non-inset drop shadow).
 */
function findDoubleElevationViolations(styleText) {
  const violations = [];
  const src = stripCommentsPreserveLines(styleText);
  const blockRe = /([^{}@;]+)\{([^{}]+)\}/g;
  for (const m of src.matchAll(blockRe)) {
    const sel = m[1].trim();
    const body = m[2];
    if (!sel || sel.startsWith('@') || OVERLAY_SELECTOR_RE.test(sel)) continue;
    if (/:root|\[data-theme/i.test(sel)) continue;
    const hasSolidBorder = /\bborder\s*:\s*1px\s+solid\b/i.test(body);
    const hasDropShadow = /\bbox-shadow\s*:\s*(?!\s*(?:none|inset)\b)[^;]+/i.test(body);
    if (hasSolidBorder && hasDropShadow) {
      violations.push({
        rule: 'NO_DOUBLE_ELEVATION',
        line: findLineNumber(src, m.index),
        message: `Double elevation on "${sel.slice(0, 50)}" (combines 1px solid border AND drop box-shadow). Declare elevation once: 1px hairline border OR soft shadow (overlays/modals exempt).`
      });
      if (violations.length >= 3) break;
    }
  }
  return violations;
}

/**
 * Check JSX/TSX for `variant="primary"` buttons rendered inside `.map(` loops.
 */
function findPrimaryButtonSpamInMap(clean) {
  const violations = [];
  const lines = clean.split('\n');
  let mapDepth = 0;
  let braceBalanceStack = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/\.map\s*\(/.test(line)) {
      mapDepth++;
      braceBalanceStack.push(0);
    }
    if (mapDepth > 0) {
      const opens = (line.match(/\(/g) || []).length;
      const closes = (line.match(/\)/g) || []).length;
      braceBalanceStack[braceBalanceStack.length - 1] += opens - closes;
      if (/<Button\b[^>]*\bvariant\s*=\s*["']primary["']/.test(line) || (/\bvariant\s*=\s*["']primary["']/.test(line) && /Button/.test(lines[Math.max(0, i - 2)] + lines[Math.max(0, i - 1)] + line))) {
        if (!/ui-gate-allow:\s*primary-in-loop/i.test(lines[Math.max(0, i - 1)] + line)) {
          violations.push({
            rule: 'NO_PRIMARY_BUTTON_SPAM',
            line: i + 1,
            message: 'Primary CTA button (variant="primary") rendered inside a .map() loop creates competing solid primary buttons across cards/rows. Use secondary/outline/ghost inside repeated items and reserve primary for one page-level CTA.'
          });
          if (violations.length >= 3) break;
        }
      }
      while (braceBalanceStack.length > 0 && braceBalanceStack[braceBalanceStack.length - 1] <= 0) {
        braceBalanceStack.pop();
        mapDepth--;
      }
    }
  }
  return violations;
}

export function auditContent(filePath, content, opts = {}) {
  const violations = [];
  const checkUi = isUiFile(filePath);
  const checkStubs = isStubAuditFile(filePath);
  if ((!checkUi && !checkStubs) || !content || !content.trim()) return violations;

  const normPath = filePath.replace(/\\/g, '/');
  const ext = path.extname(filePath).toLowerCase();
  const isTokenFile = TOKEN_FILE_RE.test(normPath);
  const isStylesheet = ext === '.css' || ext === '.scss' || ext === '.sass' || ext === '.less';
  const isComponentCode = ext === '.tsx' || ext === '.jsx' || ext === '.vue' || ext === '.svelte';
  const isTestFile = STUB_EXCLUDED_RE.test(normPath);
  const clean = stripCommentsPreserveLines(content);

  // 0. Line-1 stub bans (applies to UI and .ts/.js app files)
  if (checkStubs) {
    for (const m of clean.matchAll(FAKE_SPEECH_RE)) {
      violations.push({
        rule: 'NO_FAKE_BROWSER_SPEECH',
        line: findLineNumber(clean, m.index),
        message: 'Banned browser speech synthesis / OS narrator stub. Use pre-rendered audio matching the real TTS engine.'
      });
    }
    for (const m of clean.matchAll(NATIVE_DIALOG_RE)) {
      violations.push({
        rule: 'NO_NATIVE_DIALOG',
        line: findLineNumber(clean, m.index),
        message: 'Banned native browser dialog (prompt/alert/confirm). Use a proper Dialog or Snackbar component.'
      });
    }
  }

  if (!checkUi) return violations;

  const lines = content.split('\n');
  const styleText = extractStyleBlocks(clean, ext);
  const projCtx = detectProjectContext(filePath, opts);

  // 1. Banned emoji UI chrome
  for (const m of clean.matchAll(BANNED_EMOJI_RE)) {
    violations.push({
      rule: 'NO_EMOJI_CHROME',
      line: findLineNumber(clean, m.index),
      message: `Banned emoji UI chrome "${m[0]}". Use crisp monoline SVG icons instead.`
    });
    if (violations.filter(v => v.rule === 'NO_EMOJI_CHROME').length >= 3) break;
  }

  // 2. Banned AI-slop purple/indigo-to-cyan/pink gradients & gradient text
  for (const m of clean.matchAll(AI_GRADIENT_HEX_RE)) {
    violations.push({
      rule: 'NO_AI_NEON_GRADIENT',
      line: findLineNumber(clean, m.index),
      message: 'Banned synthetic AI purple/indigo-to-cyan/pink gradient.'
    });
  }
  for (const m of clean.matchAll(AI_TAILWIND_GRADIENT_RE)) {
    violations.push({
      rule: 'NO_AI_NEON_GRADIENT',
      line: findLineNumber(clean, m.index),
      message: `Banned Tailwind AI-slop gradient "${m[0]}".`
    });
  }
  for (const m of clean.matchAll(GRADIENT_TEXT_RE)) {
    violations.push({
      rule: 'NO_GRADIENT_TEXT',
      line: findLineNumber(clean, m.index),
      message: 'Banned AI-slop gradient text (bg-clip-text / -webkit-background-clip: text).'
    });
  }

  // 3. Banned neon glow shadows & floating blur orbs
  for (const m of clean.matchAll(NEON_GLOW_RE)) {
    violations.push({
      rule: 'NO_NEON_GLOW',
      line: findLineNumber(clean, m.index),
      message: 'Banned neon colored box-shadow glow. Use subtle neutral elevation or 1px hairline borders.'
    });
  }
  for (const m of clean.matchAll(BLUR_ORB_RE)) {
    violations.push({
      rule: 'NO_BLUR_ORBS',
      line: findLineNumber(clean, m.index),
      message: 'Banned decorative blurred background orb (blur-3xl / blur(>60px)).'
    });
  }

  // 4. Excessive glassmorphism (max 1 backdrop-blur per file)
  const blurMatches = [...clean.matchAll(/(?:-webkit-)?backdrop-filter\s*:\s*blur\(|backdrop-blur-/gi)];
  if (blurMatches.length > 1) {
    violations.push({
      rule: 'NO_GLASSMORPHISM_SPAM',
      line: findLineNumber(clean, blurMatches[1].index),
      message: `Found ${blurMatches.length} backdrop-blur usages (max 1 allowed, e.g. sticky header). Avoid glassmorphism soup.`
    });
  }

  // 5. Banned lazy Inter/Roboto/Arial primary font
  const interMatches = [...clean.matchAll(/font-family\s*:\s*['"]?(Inter|Roboto|Arial)['"]?/gi)];
  if (interMatches.length > 0) {
    violations.push({
      rule: 'NO_GENERIC_INTER_FONT',
      line: findLineNumber(clean, interMatches[0].index),
      message: 'Banned default Inter/Roboto/Arial as primary font-family. Use an intentional display + body typography pairing.'
    });
  }

  // 6. Placeholder / Lorem ipsum & dated 2005 HTML tags
  for (const m of clean.matchAll(LOREM_RE)) {
    violations.push({
      rule: 'NO_PLACEHOLDER_SLOP',
      line: findLineNumber(clean, m.index),
      message: `Banned placeholder content "${m[0]}". Use realistic domain copy.`
    });
  }
  for (const m of clean.matchAll(DATED_HTML_RE)) {
    violations.push({
      rule: 'NO_DATED_HTML',
      line: findLineNumber(clean, m.index),
      message: `Dated HTML markup "${m[0]}" detected. Use modern semantic HTML + CSS tokens.`
    });
  }

  // 7. Token discipline: :root/@theme tokens required + no raw hex/rgba spam outside token blocks
  if (!isTokenFile && (ext === '.html' || ext === '.htm' || isStylesheet)) {
    if (lines.length > 50 && !/:root\s*\{/.test(clean) && !/@theme\b/.test(clean) && !/var\(--/.test(clean)) {
      violations.push({
        rule: 'DESIGN_TOKENS_REQUIRED',
        line: 1,
        message: 'Stylesheet/page >50 lines must define or consume semantic CSS custom properties (:root / @theme / var(--...)).'
      });
    }

    const withoutSvg = stripTokenBlocks(clean).replace(/<svg[\s\S]*?<\/svg>/gi, '');
    const rawHexes = [...withoutSvg.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].filter(m => {
      const hex = m[0].toLowerCase();
      return hex !== '#fff' && hex !== '#ffffff' && hex !== '#000' && hex !== '#000000';
    });
    if (rawHexes.length > 4) {
      violations.push({
        rule: 'NO_RAW_HEX_SPAM',
        line: findLineNumber(withoutSvg, rawHexes[0].index),
        message: `Found ${rawHexes.length} hardcoded hex colors outside :root/[data-theme] token blocks (max 4). Move colors into semantic CSS tokens (var(--...)).`
      });
    }

    const styleNoTokens = stripTokenBlocks(styleText);
    const rawRgba = [...styleNoTokens.matchAll(/\b(?:rgba?|hsla?)\(\s*\d+/gi)];
    if (rawRgba.length > 6) {
      violations.push({
        rule: 'NO_RAW_RGBA_SPAM',
        line: findLineNumber(styleNoTokens, rawRgba[0].index),
        message: `Found ${rawRgba.length} hardcoded rgb/rgba/hsl colors outside :root token blocks (max 6). Put colors/shadows in :root tokens.`
      });
    }
  }

  // 8. Inline style hack limit (>3 inline style attributes)
  const inlineStyles = [...clean.matchAll(/\sstyle\s*=\s*(\{\{|["'])/g)];
  if (inlineStyles.length > 3) {
    violations.push({
      rule: 'NO_INLINE_STYLE_HACKS',
      line: findLineNumber(clean, inlineStyles[3].index),
      message: `Found ${inlineStyles.length} inline style attributes (max 3). Use semantic CSS classes and tokens.`
    });
  }

  // 9. Accessibility: outline: none without :focus-visible
  if (/outline\s*:\s*(none|0)\b/i.test(clean) && !/:focus-visible\b/i.test(clean)) {
    violations.push({
      rule: 'A11Y_FOCUS_VISIBLE_REQUIRED',
      line: 1,
      message: 'outline: none/0 detected without a :focus-visible replacement.'
    });
  }

  // 10. Accessibility: <div onClick> or <span onClick>
  for (const m of clean.matchAll(/<(div|span)\b[^>]*\bonClick\s*=/gi)) {
    violations.push({
      rule: 'A11Y_SEMANTIC_BUTTON',
      line: findLineNumber(clean, m.index),
      message: `Interactive <${m[1]} onClick> detected. Use a semantic <button> or <a>.`
    });
  }

  // 11. Standalone HTML page structural requirements
  if ((ext === '.html' || ext === '.htm') && /<html\b/i.test(clean) && lines.length > 60) {
    if (!/<main\b/i.test(clean)) {
      violations.push({
        rule: 'A11Y_MAIN_LANDMARK',
        line: 1,
        message: 'HTML page missing semantic <main> landmark.'
      });
    }
    if (!/:focus-visible\b/i.test(clean)) {
      violations.push({
        rule: 'A11Y_FOCUS_VISIBLE_REQUIRED',
        line: 1,
        message: 'HTML page missing explicit :focus-visible keyboard focus styling.'
      });
    }
    if (!/@media\b/i.test(clean)) {
      violations.push({
        rule: 'RESPONSIVE_MEDIA_REQUIRED',
        line: 1,
        message: 'HTML page missing @media responsive layout rules.'
      });
    }
  }

  // 12. v4 CSS Cascade Layer & Safe-Area Guards
  if (styleText.trim()) {
    // 12A. Tailwind CSS v4 unlayered rules override @layer utilities!
    const twUnlayered = findTailwindV4UnlayeredViolations(styleText);
    for (const v of twUnlayered.slice(0, 5)) violations.push(v);

    // 12B. Raw padding: env(safe-area-inset-*) without calc()/max() wipes desktop/mobile padding to 0px!
    for (const m of styleText.matchAll(RAW_SAFE_AREA_PAD_RE)) {
      violations.push({
        rule: 'UNSAFE_RAW_SAFE_AREA_PADDING',
        line: findLineNumber(styleText, m.index),
        message: `Raw "${m[0].trim()}" evaluates to 0px on desktop/standard viewports and wipes padding. Combine with base padding via calc(var(--pad) + env(safe-area-inset-*)) or max(1rem, env(safe-area-inset-*)).`
      });
      if (violations.filter(v => v.rule === 'UNSAFE_RAW_SAFE_AREA_PADDING').length >= 3) break;
    }

    // 12C. Double elevation (1px solid border + non-inset drop shadow on standard cards)
    for (const v of findDoubleElevationViolations(styleText)) violations.push(v);
  }

  // 13. Persian / RTL Engineering Rules (CSS + React/Tailwind project-aware!)
  const fileDeclaresRtl = /\bdir\s*=\s*["']rtl["']/i.test(clean) || /\blang\s*=\s*["']fa\b/i.test(clean);
  if ((fileDeclaresRtl || (projCtx.isRtlProject && isStylesheet)) && styleText.trim()) {
    const physMatches = [...styleText.matchAll(/\b(margin|padding|border)-(left|right)\s*:|\btext-align\s*:\s*(left|right)\b/gi)];
    if (physMatches.length > 0 && fileDeclaresRtl) {
      violations.push({
        rule: 'RTL_NO_PHYSICAL_CSS',
        line: findLineNumber(styleText, physMatches[0].index),
        message: `Found ${physMatches.length} physical directional CSS property/value(s) ("${physMatches[0][0].trim()}") in RTL file. Use logical properties (margin-inline, padding-inline, border-inline, text-align: start/end).`
      });
    }

    if (/\blang\s*=\s*["']fa\b/i.test(clean) && !PERSIAN_FONTS_RE.test(clean)) {
      violations.push({
        rule: 'RTL_PERSIAN_FONT_REQUIRED',
        line: 1,
        message: 'Persian (lang="fa") page must declare a native Persian typeface (e.g., Vazirmatn).'
      });
    }

    if (fileDeclaresRtl) {
      const lsBlocks = [...styleText.matchAll(/([^{}]*)\{([^{}]*letter-spacing\s*:(?!\s*(?:0(?:px|em|rem)?\s*(?:;|!important|\}|$)|normal\b))[^;}\n]+[^{}]*)\}/gi)];
      const badPersianLs = lsBlocks.filter(m => !/dir=["']ltr["']|bdi|code|pre|mono|sku|latin|en\b/i.test(m[1]));
      if (badPersianLs.length > 0) {
        violations.push({
          rule: 'RTL_ZERO_LETTER_SPACING',
          line: findLineNumber(styleText, badPersianLs[0].index),
          message: `Non-zero letter-spacing on Persian selector ("${badPersianLs[0][1].trim().slice(0, 60)}"). Persian connected glyphs require strict letter-spacing: 0.`
        });
      }
    }
  }

  // 14. Anti-WordPress / CRUD Slop & Enterprise UI v4 Rules (component files, non-test)
  if (isComponentCode && !isTestFile) {
    // 14A. Silent stock lie
    for (const m of clean.matchAll(SILENT_IN_STOCK_RE)) {
      violations.push({
        rule: 'NO_SILENT_IN_STOCK_FALLBACK',
        line: findLineNumber(clean, m.index),
        message: 'Silent fallback of unknown availability to "in_stock" misleads shoppers. Handle null/unknown stock explicitly.'
      });
    }

    // 14B. Raw UUID & prefixed internal ID primary cells/headings
    for (const m of clean.matchAll(RAW_UUID_ROW_HEADER_RE)) {
      const snippet = m[0];
      if (!/\.(name|title|label|email|display_name|sku|slug)\b/.test(snippet)) {
        violations.push({
          rule: 'NO_RAW_UUID_PRIMARY_CELL',
          line: findLineNumber(clean, m.index),
          message: 'Table rowHeader renders a raw/truncated UUID without a human-readable title/name/SKU. Surface human identifiers first and demote IDs to secondary metadata.'
        });
      }
    }
    for (const m of clean.matchAll(RAW_ID_HEADING_RE)) {
      violations.push({
        rule: 'NO_RAW_INTERNAL_ID_PRIMARY',
        line: findLineNumber(clean, m.index),
        message: `Primary heading/table header renders raw internal ID ("${m[0].slice(0, 70)}"). Display a human-readable name/title/email first and demote IDs to muted <bdi dir="ltr"> metadata.`
      });
      if (violations.filter(v => v.rule === 'NO_RAW_INTERNAL_ID_PRIMARY').length >= 3) break;
    }
    for (const m of clean.matchAll(PREFIXED_RAW_ID_LITERAL_RE)) {
      violations.push({
        rule: 'NO_RAW_INTERNAL_ID_PRIMARY',
        line: findLineNumber(clean, m.index),
        message: `Hardcoded raw internal hex ID "${m[0]}" in UI component. Display a human-readable label/name instead.`
      });
      if (violations.filter(v => v.rule === 'NO_RAW_INTERNAL_ID_PRIMARY').length >= 3) break;
    }

    // 14C. Raw native <select> walls in Golden Stack / primitive-UI apps
    // In JSX/TSX, uppercase <Select> is a React component (AntD/Radix/MUI/shadcn), not raw HTML <select>.
    const isJsxFile = /\.(tsx|jsx)$/i.test(filePath);
    const selectTagRe = isJsxFile ? /<select\b/ : /<select\b/i;
    const selectHits = [];
    for (let li = 0; li < lines.length; li++) {
      if (selectTagRe.test(lines[li])) {
        const ctxWindow = `${lines[Math.max(0, li - 2)] || ''}\n${lines[Math.max(0, li - 1)] || ''}\n${lines[li]}`;
        if (!/ui-gate-allow:\s*native-select/i.test(ctxWindow)) {
          selectHits.push(li + 1);
        }
      }
    }
    const isComponentDir = /(?:^|\/)(?:components|views|pages|screens|areas|features)\//i.test(normPath);
    if ((projCtx.hasPrimitiveLib && isComponentDir && selectHits.length >= 1) || selectHits.length >= 3) {
      violations.push({
        rule: 'NO_RAW_NATIVE_SELECT_WALL',
        line: selectHits[0],
        message: `Found ${selectHits.length} raw native <select> element(s) in ${path.basename(filePath)}. Use an accessible Select/Combobox/SegmentedControl primitive (Radix/Base UI/shadcn) or add explicit "// ui-gate-allow: native-select (<reason>)" for justified OS pickers.`
      });
    }

    // 14D. Primary button spam inside .map() loops
    for (const v of findPrimaryButtonSpamInMap(clean)) violations.push(v);

    // 14E. Project-level React RTL checks (physical Tailwind classes, font-mono on localized numerals, hardcoded English in i18n views)
    if (projCtx.isRtlProject || fileDeclaresRtl) {
      // Physical Tailwind classes inside className / cn strings
      let physTwCount = 0;
      for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        if (!/className|cn\(/.test(line)) continue;
        if (/dir\s*=\s*["']ltr["']|<bdi\b|ui-gate-allow:\s*physical-dir/i.test(line)) continue;
        // Strip rtl: / ltr: explicit overrides before checking
        const strippedLine = line.replace(/\b(?:rtl|ltr):[^\s"'`]+/g, '');
        const m = strippedLine.match(RTL_PHYSICAL_TW_RE);
        if (m) {
          physTwCount++;
          if (physTwCount === 1) {
            violations.push({
              rule: 'RTL_REACT_PHYSICAL_TAILWIND',
              line: li + 1,
              message: `Physical directional Tailwind class "${m[0]}" in RTL-enabled React project. Use logical classes (ms-*, me-*, ps-*, pe-*, border-s-*, border-e-*, start-*, end-*, text-start, text-end, rounded-s-*, rounded-e-*).`
            });
          }
        }
      }

      // font-mono breaking Persian/Arabic digits (IBM Plex Mono has no Persian glyphs -> renders '0' as tiny square dot!)
      for (let li = 0; li < lines.length; li++) {
        const win = `${lines[li]}\n${lines[li + 1] || ''}\n${lines[li + 2] || ''}`;
        if (/\bfont-mono\b/.test(lines[li]) && /\b(?:formatNumber|formatCurrency|toLocaleString\s*\(\s*['"]fa)/i.test(win)) {
          if (!/<bdi\b[^>]*dir\s*=\s*["']ltr["']/i.test(win) && !/locale\s*===\s*['"]en['"]/.test(lines[li])) {
            violations.push({
              rule: 'RTL_PERSIAN_FONT_MONO',
              line: li + 1,
              message: 'Applying font-mono to localized Persian/RTL numerals breaks Persian glyphs (Latin monospace lacks Persian digits). Use tabular-nums with Vazirmatn/sans font for localized KPIs; reserve font-mono for <bdi dir="ltr"> Latin IDs/codes.'
            });
            break;
          }
        }
      }

      // Hardcoded English prose in components already wired to i18n
      const usesI18n = /\bcopy\[locale\]|\buseTranslation\b|\bi18n\b|\bconst\s+t\s*=\s*copy\[/.test(clean);
      if (usesI18n) {
        const hardcodedRe = />\s*(No\s+[a-z]+\s+[a-z]+[^<{}]{0,40}|Audit\s+Log|Not\s+Installed|Not\s+Configured|Loading\.{2,3}|Nothing\s+here)\s*</g;
        for (const m of clean.matchAll(hardcodedRe)) {
          violations.push({
            rule: 'RTL_HARDCODED_ENGLISH_IN_I18N',
            line: findLineNumber(clean, m.index),
            message: `Hardcoded English UI string "${m[1].trim()}" inside an i18n-enabled component leaks untranslated English into Persian/RTL views. Move it into the i18n dictionary.`
          });
          if (violations.filter(v => v.rule === 'RTL_HARDCODED_ENGLISH_IN_I18N').length >= 3) break;
        }
      }
    }
  }

  return violations;
}

function formatViolations(filePath, violations) {
  const header = `UI-GATE BLOCKED (${violations.length} violation${violations.length === 1 ? '' : 's'}) in ${filePath}:`;
  const body = violations.map(v => `  - [${v.rule}] line ${v.line}: ${v.message}`).join('\n');
  return `${header}\n${body}\nFix all UI-GATE violations (see ~/.config/ui-gate/DESIGN_STANDARD.md).`;
}

function auditFile(filePath, opts = {}) {
  if ((!isUiFile(filePath) && !isStubAuditFile(filePath)) || !fs.existsSync(filePath)) return [];
  const content = fs.readFileSync(filePath, 'utf8');
  return auditContent(filePath, content, opts);
}

function walkFiles(dir, predicate, results = [], maxDepth = 8, depth = 0) {
  if (depth > maxDepth || !fs.existsSync(dir)) return results;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return results;
  }
  for (const entry of entries) {
    if (IGNORED_PATH_PARTS.includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, results, maxDepth, depth + 1);
    } else if (predicate(full)) {
      results.push(full);
    }
  }
  return results;
}

function detectWebApps(rootDir) {
  const candidates = new Set([rootDir]);
  const directDirs = ['frontend', 'web', 'client', 'admin', 'storefront', 'ui', 'mobile', 'portal'];
  for (const d of directDirs) {
    const p = path.join(rootDir, d);
    if (fs.existsSync(path.join(p, 'package.json'))) candidates.add(p);
  }
  for (const container of ['apps', 'packages']) {
    const base = path.join(rootDir, container);
    if (!fs.existsSync(base)) continue;
    try {
      for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const p = path.join(base, entry.name);
        if (fs.existsSync(path.join(p, 'package.json'))) candidates.add(p);
      }
    } catch {
      // ignore
    }
  }
  const apps = [];
  for (const dir of candidates) {
    const pkgPath = path.join(dir, 'package.json');
    if (!fs.existsSync(pkgPath)) continue;
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      const workspaces = Array.isArray(pkg.workspaces)
        ? pkg.workspaces
        : (pkg.workspaces && Array.isArray(pkg.workspaces.packages) ? pkg.workspaces.packages : []);
      for (const ws of workspaces) {
        if (typeof ws !== 'string' || /[*?[\]]/.test(ws)) continue;
        const wsPkgPath = path.join(dir, ws, 'package.json');
        if (!fs.existsSync(wsPkgPath)) continue;
        try {
          const wsPkg = JSON.parse(fs.readFileSync(wsPkgPath, 'utf8'));
          Object.assign(deps, wsPkg.dependencies || {}, wsPkg.devDependencies || {});
        } catch {
          // ignore malformed workspace package.json
        }
      }
      const depNames = Object.keys(deps);
      const isFrontend = depNames.some(d =>
        ['react', 'next', 'vue', 'svelte', 'astro', 'vite', 'expo', 'react-native', 'tailwindcss', '@angular/core'].includes(d)
      );
      if (isFrontend) {
        apps.push({
          dir,
          rel: path.relative(rootDir, dir) || '.',
          name: pkg.name || path.basename(dir),
          deps: depNames,
        });
      }
    } catch {
      // ignore malformed package.json
    }
  }
  return apps;
}

export function auditProject(rootDir) {
  const absRoot = path.resolve(rootDir);
  const findings = [];
  const apps = detectWebApps(absRoot);

  const add = (severity, rule, target, message) => {
    findings.push({ severity, rule, target, message });
  };

  if (apps.length === 0) {
    return {
      root: absRoot,
      apps: [],
      findings: [],
      score: 100,
      grade: 'N/A',
      errors: 0,
      warnings: 0,
    };
  }

  // 1. Contract files: PRODUCT.md & DESIGN.md
  const hasRootProduct = fs.existsSync(path.join(absRoot, 'PRODUCT.md'));
  const hasAnyAppProduct = apps.some(a => fs.existsSync(path.join(a.dir, 'PRODUCT.md')));
  if (!hasRootProduct && !hasAnyAppProduct) {
    add('error', 'MISSING_PRODUCT_MD', 'PRODUCT.md', 'Missing PRODUCT.md defining surface modes (commerce/admin/marketing/terminal/mobile), workflows, and required API display fields. Run `ui-init`.');
  }

  const hasRootDesign = fs.existsSync(path.join(absRoot, 'DESIGN.md'));
  const hasAnyAppDesign = apps.some(a => fs.existsSync(path.join(a.dir, 'DESIGN.md')));
  if (!hasRootDesign && !hasAnyAppDesign) {
    add('error', 'MISSING_DESIGN_MD', 'DESIGN.md', 'Missing DESIGN.md defining 1 canonical visual world, semantic tokens, fonts, and primitives. Run `ui-init`.');
  }

  // 2. Competing design/ prototype directories & vendored stale DevOps skills
  const designDir = path.join(absRoot, 'design');
  if (fs.existsSync(designDir)) {
    try {
      const subdirs = fs.readdirSync(designDir, { withFileTypes: true })
        .filter(e => e.isDirectory() && ['mockups', 'market', 'prototype', 'system', 'wireframes', 'v1', 'v2'].includes(e.name.toLowerCase()))
        .map(e => e.name);
      if (subdirs.length >= 2) {
        add('error', 'MULTIPLE_DESIGN_SYSTEMS', 'design/', `Found ${subdirs.length} competing prototype directories (${subdirs.join(', ')}). Consolidate to ONE canonical DESIGN.md + system.`);
      }
      const skillDir = path.join(designDir, 'skill');
      if (fs.existsSync(skillDir)) {
        const mdFiles = walkFiles(skillDir, f => f.endsWith('.md'), [], 3);
        for (const mf of mdFiles) {
          const txt = fs.readFileSync(mf, 'utf8');
          if (/--dfns-|Sent to nodes|Exits,\s*Users,\s*Nodes/i.test(txt)) {
            add('error', 'STALE_VENDORED_DEVOPS_SKILL', path.relative(absRoot, mf), 'Vendored legacy DevOps/VPN skill (--dfns-/Nodes) overrides surface-appropriate design. Remove or upgrade to DESIGN_STANDARD v4.');
            break;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  // 3. Per-app architecture, CSS, token, file-level ui-gate, compiled dist CSS, UUID, mock-media, and test audits
  for (const app of apps) {
    const hasUiLib = app.deps.some(d => MODERN_UI_DEPS.some(p => d === p || d.startsWith(p)));
    const hasPrimitiveLib = app.deps.some(d => PRIMITIVE_UI_DEPS.some(p => d === p || d.startsWith(p)));
    const hasChartLib = app.deps.some(d => CHART_DEPS.some(p => d === p || d.startsWith(p)));

    const cssFiles = walkFiles(app.dir, f => /\.(css|scss|less)$/i.test(f) && !f.endsWith('.min.css'), [], 6);
    let totalCssLines = 0;
    const selectorOwners = new Map();
    const eraPrefixes = new Set();
    let dualTokenFile = null;
    let twUnlayeredCount = 0;
    let rawSafeAreaCount = 0;

    for (const cf of cssFiles) {
      const txt = fs.readFileSync(cf, 'utf8');
      const relCf = path.relative(absRoot, cf);
      totalCssLines += txt.split('\n').length;

      const unlayered = findTailwindV4UnlayeredViolations(txt);
      if (unlayered.length > 0) {
        twUnlayeredCount += unlayered.length;
      }
      if (RAW_SAFE_AREA_PAD_RE.test(txt)) {
        RAW_SAFE_AREA_PAD_RE.lastIndex = 0;
        rawSafeAreaCount++;
      }

      if (TOKEN_FILE_RE.test(cf.replace(/\\/g, '/')) || /tokens/i.test(path.basename(cf))) {
        const hasShort = /--accent\s*:/.test(txt) && /--sp-4\s*:/.test(txt);
        const hasLong = /--color-primary\s*:/.test(txt) && /--space-4\s*:/.test(txt);
        if (hasShort && hasLong) dualTokenFile = relCf;
      }

      for (const m of txt.matchAll(/\.(dk|ov|sf|ups|legacy|v1|v2)-[a-z0-9_-]+/g)) {
        eraPrefixes.add(`.${m[1]}-`);
      }

      const stripped = stripCommentsAndDataUris(txt);
      for (const sel of COLLISION_SELECTORS) {
        const re = new RegExp(`(?:^|[\\n{}])\\s*\\.${sel}(?=[\\s{,:.[>])`, 'm');
        if (re.test(stripped)) {
          if (!selectorOwners.has(sel)) selectorOwners.set(sel, new Set());
          selectorOwners.get(sel).add(relCf);
        }
      }
    }

    if (twUnlayeredCount > 0) {
      add('error', 'TAILWIND_V4_UNLAYERED_OVERRIDE', app.rel, `Found ${twUnlayeredCount} unlayered CSS rule(s) in Tailwind CSS v4 stylesheet(s) overriding @layer utilities (e.g., wiping padding/borders). Wrap custom classes in @layer components.`);
    }
    if (rawSafeAreaCount > 0) {
      add('error', 'UNSAFE_RAW_SAFE_AREA_PADDING', app.rel, `Found ${rawSafeAreaCount} stylesheet(s) using raw padding: env(safe-area-inset-*) without calc()/max(), zeroing out padding on desktop/standard viewports.`);
    }

    // Check compiled dist/assets/*.css if built
    const distAssetsDir = path.join(app.dir, 'dist', 'assets');
    if (fs.existsSync(distAssetsDir)) {
      try {
        for (const f of fs.readdirSync(distAssetsDir)) {
          if (!f.endsWith('.css')) continue;
          const distCss = fs.readFileSync(path.join(distAssetsDir, f), 'utf8');
          const distIssues = auditCompiledTailwindCss(distCss);
          for (const msg of distIssues) {
            add('error', 'DIST_TAILWIND_V4_UNLAYERED_OVERRIDE', path.relative(absRoot, path.join(distAssetsDir, f)), msg);
          }
        }
      } catch {
        // ignore
      }
    }

    if (!hasUiLib && totalCssLines > 1500) {
      add('error', 'RAW_CSS_BLOAT_NO_UI_LIB', app.rel, `${totalCssLines} lines of hand-rolled CSS across ${cssFiles.length} files with ZERO UI/primitive library (no Tailwind/Radix/Base UI/shadcn). Adopt the Golden Stack.`);
    }

    const collisions = [...selectorOwners.entries()].filter(([, owners]) => owners.size >= 2);
    if (collisions.length >= 2) {
      const sample = collisions.slice(0, 5).map(([s, o]) => `.${s} (${o.size} files)`).join(', ');
      add('error', 'CSS_LAYER_SELECTOR_COLLISION', app.rel, `${collisions.length} component selectors redefined across multiple CSS files: ${sample}.`);
    }

    if (dualTokenFile) {
      add('warn', 'DUAL_TOKEN_VOCABULARY', dualTokenFile, 'File aliases two competing CSS token vocabularies (--accent/--sp-* alongside --color-primary/--space-*). Consolidate to 1 canonical token set.');
    }

    if (eraPrefixes.size >= 3) {
      add('warn', 'MULTI_ERA_CSS_PREFIXES', app.rel, `CSS mixes ${eraPrefixes.size} competing era prefixes (${[...eraPrefixes].join(', ')}). Clean up dead legacy styles.`);
    }

    const srcFiles = walkFiles(app.dir, f => /\.(tsx|jsx|ts|js|mjs|vue|svelte|css|scss|html)$/i.test(f) && !f.endsWith('.d.ts'), [], 6);
    let rawUuidTables = 0;
    let silentInStock = 0;
    let domFreezeTests = 0;
    let getFormFilters = 0;
    let handDrawnCharts = 0;
    let syntheticPngGen = null;
    let rawSelectTotal = 0;
    const fileGateRules = new Map();

    for (const sf of srcFiles) {
      const txt = fs.readFileSync(sf, 'utf8');
      const normSf = sf.replace(/\\/g, '/');
      const isTest = STUB_EXCLUDED_RE.test(normSf);

      if (isTest) {
        if (/\.outerHTML\)\s*\.toBe\(/.test(txt)) domFreezeTests++;
        if (/\bdeflateSync\b/.test(txt) && /['"]IHDR['"]/.test(txt)) syntheticPngGen = path.relative(absRoot, sf);
        continue;
      }

      if (/\bdeflateSync\b/.test(txt) && /['"]IHDR['"]/.test(txt)) {
        syntheticPngGen = path.relative(absRoot, sf);
      }
      if (SILENT_IN_STOCK_RE.test(txt)) {
        SILENT_IN_STOCK_RE.lastIndex = 0;
        silentInStock++;
      }
      if (RAW_UUID_ROW_HEADER_RE.test(txt)) {
        RAW_UUID_ROW_HEADER_RE.lastIndex = 0;
        rawUuidTables++;
      } else if (/listHasNoNames/i.test(txt)) {
        rawUuidTables++;
      }
      if (/<form\b[^>]*method\s*=\s*["']get["'][^>]*className\s*=\s*["'][^"']*filters/i.test(txt)) {
        getFormFilters++;
      }
      if (!hasChartLib && /<svg\b[^>]*viewBox=[^>]*>[\s\S]{0,1600}<(?:path|polyline)\b[^>]*className=["'][^"']*chart/i.test(txt)) {
        handDrawnCharts++;
      }

      if (/\.(tsx|jsx|vue|svelte)$/i.test(sf)) {
        const selRe = /\.(tsx|jsx)$/i.test(sf) ? /<select\b/g : /<select\b/gi;
        const selects = (txt.match(selRe) || []).length;
        const waived = (txt.match(/ui-gate-allow:\s*native-select/gi) || []).length;
        rawSelectTotal += Math.max(0, selects - waived);
      }

      // Run full v4 file-level ui-gate checks so ui-audit never inflates Grade A over broken files!
      if (isUiFile(sf)) {
        const fv = auditContent(sf, txt, { pkgRoot: app.dir, deps: app.deps });
        for (const v of fv) {
          // Deduplicate rules already counted at app level
          if (['TAILWIND_V4_UNLAYERED_OVERRIDE', 'UNSAFE_RAW_SAFE_AREA_PADDING', 'NO_RAW_NATIVE_SELECT_WALL', 'NO_SILENT_IN_STOCK_FALLBACK', 'NO_RAW_UUID_PRIMARY_CELL'].includes(v.rule)) {
            continue;
          }
          fileGateRules.set(v.rule, (fileGateRules.get(v.rule) || 0) + 1);
        }
      }
    }

    if (rawSelectTotal >= 3 || (hasPrimitiveLib && rawSelectTotal >= 1)) {
      add('error', 'RAW_NATIVE_SELECT_WALL', app.rel, `Found ${rawSelectTotal} raw native <select> element(s) despite UI primitive stack (${hasPrimitiveLib ? 'Radix/Base UI/MUI installed' : 'Golden Stack'}). Replace with accessible Select/Combobox primitives.`);
    }
    for (const [rule, count] of fileGateRules.entries()) {
      add('error', rule, app.rel, `File-level UI-GATE v4 detected ${count} violation(s) of [${rule}] across ${app.rel}. Run ui-gate.mjs --check-dir ${app.rel} for exact file:line details.`);
    }
    if (rawUuidTables > 0) {
      add('error', 'RAW_UUID_TABLE_ROWS', app.rel, `Found ${rawUuidTables} file(s) rendering raw/truncated UUIDs as primary table identifiers without human names/thumbnails.`);
    }
    if (silentInStock > 0) {
      add('error', 'SILENT_IN_STOCK_FALLBACK', app.rel, `Found ${silentInStock} file(s) defaulting unknown product availability to "in_stock".`);
    }
    if (syntheticPngGen) {
      add('warn', 'SYNTHETIC_MOCK_MEDIA', syntheticPngGen, 'Procedural solid-color PNG generator used for mock media — visual baselines cannot validate real photography craft.');
    }
    if (domFreezeTests > 0) {
      add('warn', 'DOM_FREEZING_UI_TESTS', app.rel, `Found ${domFreezeTests} test file(s) asserting exact .outerHTML equality, which blocks structural layout redesigns.`);
    }
    if (getFormFilters > 0) {
      add('warn', 'DATED_GET_FORM_FILTERS', app.rel, 'Catalog filters rely on plain HTML <form method="get"> submit buttons instead of instant URL-synced interactive filters.');
    }
    if (handDrawnCharts > 0) {
      add('warn', 'HAND_ROLLED_SVG_CHART', app.rel, 'Hand-coded inline <svg> data chart detected with zero charting library (install Recharts, ECharts, or Lightweight Charts).');
    }

    // Check PRODUCT.md schema completeness (audience/users, brand/personality, visual/surface)
    const prodFile = fs.existsSync(path.join(app.dir, 'PRODUCT.md'))
      ? path.join(app.dir, 'PRODUCT.md')
      : (fs.existsSync(path.join(absRoot, 'PRODUCT.md')) ? path.join(absRoot, 'PRODUCT.md') : null);
    if (prodFile) {
      try {
        const pTxt = fs.readFileSync(prodFile, 'utf8');
        const hasSurface = /Surface\s+Mode/i.test(pTxt);
        const hasAudience = /##\s*(?:Audience|Users|Target\s+Users)/i.test(pTxt) || /\*\*Users:\*\*/i.test(pTxt);
        const hasVisual = /##\s*(?:Visual|Brand|Aesthetic|Anti-Patterns)/i.test(pTxt);
        if (!hasSurface || !hasAudience || !hasVisual) {
          add('warn', 'PRODUCT_MD_INCOMPLETE_SCHEMA', path.relative(absRoot, prodFile), 'PRODUCT.md missing recommended sections (Surface Mode, Audience/Users, Brand/Visual Direction or Anti-Patterns). Run `ui-init` or `/impeccable init`.');
        }
      } catch {
        // ignore
      }
    }

    const bannersDir = path.join(app.dir, 'public', 'banners');
    if (fs.existsSync(bannersDir)) {
      try {
        const banners = fs.readdirSync(bannersDir).filter(f => /\.(png|jpe?g|webp|avif)$/i.test(f));
        if (banners.length > 0) {
          const allSrcText = srcFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n');
          const unused = banners.filter(b => !allSrcText.includes(b));
          if (unused.length === banners.length) {
            add('warn', 'UNUSED_BANNER_ASSETS', path.relative(absRoot, bannersDir), `${banners.length} banner asset(s) in public/banners/ (${unused.slice(0, 3).join(', ')}) have 0 references in app code.`);
          }
        }
      } catch {
        // ignore
      }
    }
  }

  const errors = findings.filter(f => f.severity === 'error').length;
  const warnings = findings.filter(f => f.severity === 'warn').length;
  let score = Math.max(0, 100 - errors * 14 - warnings * 6);
  // Never award Grade A when any hard error exists
  if (errors > 0 && score >= 90) score = 85;
  const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 65 ? 'C' : score >= 50 ? 'D' : 'F';

  return {
    root: absRoot,
    apps: apps.map(a => ({ name: a.name, path: a.rel })),
    findings,
    score,
    grade,
    errors,
    warnings,
  };
}

function formatProjectAudit(report) {
  const lines = [];
  lines.push(`UI-AUDIT: ${path.basename(report.root)} (${report.root})`);
  if (report.apps.length === 0) {
    lines.push('  No frontend web/mobile apps detected (skipped).');
    return lines.join('\n');
  }
  lines.push(`  Apps: ${report.apps.map(a => `${a.name} (${a.path})`).join(', ')}`);
  lines.push(`  Grade: ${report.grade} (${report.score}/100) · ${report.errors} error(s), ${report.warnings} warning(s)`);
  if (report.findings.length === 0) {
    lines.push('  All Enterprise UI Platform v4 architectural & static craft checks passed.');
  } else {
    for (const f of report.findings) {
      const tag = f.severity === 'error' ? 'ERR ' : 'WARN';
      lines.push(`  - [${tag}][${f.rule}] ${f.target}: ${f.message}`);
    }
  }
  return lines.join('\n');
}

function walkRecentUiFiles(dir, maxAgeMs = 10 * 60 * 1000, maxDepth = 4, depth = 0, results = []) {
  if (depth > maxDepth || !fs.existsSync(dir)) return results;
  const now = Date.now();
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return results;
  }
  for (const entry of entries) {
    if (IGNORED_PATH_PARTS.includes(entry.name) || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRecentUiFiles(full, maxAgeMs, maxDepth, depth + 1, results);
    } else if (isUiFile(full)) {
      try {
        const st = fs.statSync(full);
        if (now - st.mtimeMs <= maxAgeMs) results.push(full);
      } catch {
        // ignore stat errors
      }
    }
  }
  return results;
}

function getModifiedUiFiles(cwd) {
  try {
    execSync('git rev-parse --is-inside-work-tree', { cwd, stdio: 'ignore' });
    const out = execSync('git status --porcelain', { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return out
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean)
      .map(l => l.replace(/^[A-Z? ]+\s+/, '').replace(/^"(.*)"$/, '$1'))
      .map(rel => path.resolve(cwd, rel))
      .filter(f => isUiFile(f) && fs.existsSync(f));
  } catch {
    return walkRecentUiFiles(cwd);
  }
}

function walkDir(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_PATH_PARTS.includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkDir(full, results);
    else if (isUiFile(full)) results.push(full);
  }
  return results;
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function extractTargetPath(args) {
  return (
    args.Path ||
    args.path ||
    args.TargetFile ||
    args.file_path ||
    args.filePath ||
    args.target_file ||
    ''
  );
}

function simulateEditedContent(filePath, args) {
  let existing = '';
  if (filePath && fs.existsSync(filePath)) {
    existing = fs.readFileSync(filePath, 'utf8');
  }

  const rawContent =
    typeof args.Content === 'string' ? args.Content :
    typeof args.content === 'string' ? args.content :
    typeof args.CodeContent === 'string' ? args.CodeContent :
    typeof args.contents === 'string' ? args.contents :
    null;

  if (rawContent !== null) {
    return args.Append === true || args.append === true ? `${existing}${rawContent}` : rawContent;
  }

  if (Array.isArray(args.Edits)) {
    let next = existing;
    for (const e of args.Edits) {
      if (typeof e.Target === 'string' && typeof e.Replacement === 'string') {
        next = next.split(e.Target).join(e.Replacement);
      }
    }
    return next;
  }
  if (typeof args.Target === 'string' && typeof args.Replacement === 'string') {
    return existing ? existing.split(args.Target).join(args.Replacement) : args.Replacement;
  }

  if (Array.isArray(args.ReplacementChunks)) {
    let next = existing;
    for (const c of args.ReplacementChunks) {
      if (typeof c.TargetContent === 'string' && typeof c.ReplacementContent === 'string') {
        next = next.split(c.TargetContent).join(c.ReplacementContent);
      }
    }
    return next;
  }
  if (typeof args.TargetContent === 'string' && typeof args.ReplacementContent === 'string') {
    return existing ? existing.split(args.TargetContent).join(args.ReplacementContent) : args.ReplacementContent;
  }

  if (Array.isArray(args.edits)) {
    let next = existing;
    for (const e of args.edits) {
      const oldS = e.old_string ?? e.oldString;
      const newS = e.new_string ?? e.newString;
      if (typeof oldS === 'string' && typeof newS === 'string') {
        next = next.split(oldS).join(newS);
      }
    }
    return next;
  }
  const oldStr = args.old_string ?? args.oldString;
  const newStr = args.new_string ?? args.newString;
  if (typeof oldStr === 'string' && typeof newStr === 'string') {
    return existing ? existing.split(oldStr).join(newStr) : newStr;
  }

  return '';
}

function runSelfTest() {
  const speechSample = 'const u = new window.' + 'SpeechSynthesis' + 'Utterance("hi");';
  const alertSample = 'window.' + 'alert' + '("x");';
  const radixOpts = { deps: ['react', 'tailwindcss', '@radix-ui/react-dialog'], isRtlProject: false };
  const rtlOpts = { deps: ['react', 'tailwindcss', '@radix-ui/react-dialog'], isRtlProject: true };

  const cases = [
    ['src/hooks.ts', speechSample, ['NO_FAKE_BROWSER_SPEECH'], {}],
    ['src/App.tsx', alertSample, ['NO_NATIVE_DIALOG'], {}],
    ['src/App.tsx', 'deferredPrompt.prompt();', [], {}],
    ['graphify-out/graph.html', '<style>body{color:#112233;background:#445566;border:#778899;fill:#aabbcc;outline:#ddeeff;}</style>', [], {}],
    ['src/utils.ts', 'export const PALETTE = ["#123456", "#234567", "#345678", "#456789", "#56789a"];', [], {}],
    ['src/components/ProductCard.tsx', '<Availability value={card.availability ?? "in_stock"} />', ['NO_SILENT_IN_STOCK_FALLBACK'], {}],
    ['src/components/ProductCard.tsx', '<Availability value={card.availability} />', [], {}],
    ['src/areas/orders/Orders.tsx', '{ key: "id", header: "Order", rowHeader: true, cell: (o) => <Link to={`/orders/${o.id}`}><Id value={o.id} /></Link> }', ['NO_RAW_UUID_PRIMARY_CELL'], {}],
    ['src/areas/orders/Orders.tsx', '{ key: "id", header: "Order", rowHeader: true, cell: (o) => <div>{o.name}<Id value={o.id} /></div> }', [], {}],
    ['src/styles/app.css', '@theme { --bg-canvas: #f4f6f9; --fg: #111827; }\n'.repeat(60) + 'body { background: var(--bg-canvas); color: var(--fg); }', [], {}],

    // v4: Tailwind CSS v4 unlayered rules override @layer utilities (wipes <main> padding to 0px)
    [
      'src/styles/tokens.css',
      '@import "tailwindcss";\n:root { --bg: #fff; }\n.safe-area-pad { padding-top: env(safe-area-inset-top); padding-inline-start: env(safe-area-inset-left); }\n',
      ['TAILWIND_V4_UNLAYERED_OVERRIDE', 'UNSAFE_RAW_SAFE_AREA_PADDING'],
      {}
    ],
    // v4: Clean Tailwind CSS v4 using @layer components + calc() -> PASS!
    [
      'src/styles/tokens.css',
      '@import "tailwindcss";\n@theme { --color-bg: var(--bg); }\n:root { --bg: #fff; color-scheme: light; }\n@layer base { body { background: var(--bg); } }\n@layer components { .safe-area-pad { padding-top: calc(1rem + env(safe-area-inset-top)); } .panel-surface { border: 1px solid var(--border); } }\n',
      [],
      {}
    ],
    // v4: Double elevation on standard card (1px solid border + drop shadow) -> DENY!
    [
      'src/styles/tokens.css',
      '@import "tailwindcss";\n@layer components { .panel-surface { border: 1px solid var(--border); box-shadow: 0 4px 12px rgba(0,0,0,0.08); } }\n',
      ['NO_DOUBLE_ELEVATION'],
      {}
    ],
    // v4: Overlay/modal with border + shadow -> ALLOW!
    [
      'src/styles/tokens.css',
      '@import "tailwindcss";\n@layer components { .overlay-surface { border: 1px solid var(--border); box-shadow: 0 16px 40px rgba(0,0,0,0.16); } }\n',
      [],
      {}
    ],
    // v4: Raw native <select> in Radix app -> DENY!
    [
      'src/components/FilterBar.tsx',
      'export const F = () => <div><select value="a"><option>A</option></select></div>;\n',
      ['NO_RAW_NATIVE_SELECT_WALL'],
      radixOpts
    ],
    // v4: Explicit waived native <select> -> ALLOW!
    [
      'src/components/FilterBar.tsx',
      'export const F = () => <div>{/* ui-gate-allow: native-select (mobile date wheel) */}\n<select value="a"><option>A</option></select></div>;\n',
      [],
      radixOpts
    ],
    // v4: Physical Tailwind directional classes in RTL React project -> DENY!
    [
      'src/components/Card.tsx',
      'export const C = () => <div className="ml-4 pl-6 text-left">Hello</div>;\n',
      ['RTL_REACT_PHYSICAL_TAILWIND'],
      rtlOpts
    ],
    // v4: Logical Tailwind directional classes in RTL React project -> ALLOW!
    [
      'src/components/Card.tsx',
      'export const C = () => <div className="ms-4 ps-6 text-start">Hello</div>;\n',
      [],
      rtlOpts
    ],
    // v4: font-mono on localized Persian numerals -> DENY!
    [
      'src/components/Overview.tsx',
      'export const K = ({n, locale}: any) => <div className="font-mono text-2xl tabular-nums">{formatNumber(n, locale)}</div>;\n',
      ['RTL_PERSIAN_FONT_MONO'],
      rtlOpts
    ],
    // v4: tabular-nums sans on localized Persian numerals -> ALLOW!
    [
      'src/components/Overview.tsx',
      'export const K = ({n, locale}: any) => <div className="text-2xl font-semibold tabular-nums">{formatNumber(n, locale)}</div>;\n',
      [],
      rtlOpts
    ],
    // v4: Hardcoded English prose in i18n-enabled RTL component -> DENY!
    [
      'src/components/Overview.tsx',
      'const t = copy[locale];\nexport const V = () => <div><span>No stores provisioned yet.</span><button>Audit Log</button></div>;\n',
      ['RTL_HARDCODED_ENGLISH_IN_I18N'],
      rtlOpts
    ],
    // v4: Primary CTA button inside .map() loop -> DENY!
    [
      'src/components/Modules.tsx',
      'export const M = ({items}: any) => <div>{items.map((x: any) => (<div key={x.id}><Button variant="primary">Apply</Button></div>))}</div>;\n',
      ['NO_PRIMARY_BUTTON_SPAM'],
      radixOpts
    ],
    // v4: Secondary CTA button inside .map() loop -> ALLOW!
    [
      'src/components/Modules.tsx',
      'export const M = ({items}: any) => <div>{items.map((x: any) => (<div key={x.id}><Button variant="secondary">Apply</Button></div>))}</div>;\n',
      [],
      radixOpts
    ],
    // v4: Raw internal hex ID literal / heading -> DENY!
    [
      'src/components/AuditFeed.tsx',
      'export const A = ({evt}: any) => <div><h3>{evt.operator_id}</h3><span>op_91b5ea305152e2cf8acb01ea</span></div>;\n',
      ['NO_RAW_INTERNAL_ID_PRIMARY'],
      radixOpts
    ],
  ];

  let failed = 0;
  let total = cases.length;

  for (const [fp, content, expectedRules, opts] of cases) {
    const gotRules = [...new Set(auditContent(fp, content, opts).map(v => v.rule))];
    const ok = expectedRules.length === gotRules.length && expectedRules.every(r => gotRules.includes(r));
    if (!ok) {
      console.error(`FAIL: ${fp} got=${JSON.stringify(gotRules)} expected=${JSON.stringify(expectedRules)}`);
      failed++;
    }
  }

  // Test compiled Tailwind v4 dist CSS audit directly
  total += 2;
  const badDistCss = '@layer utilities{.px-4{padding-inline:1rem}}.safe-area-pad{padding-top:env(safe-area-inset-top)}';
  const goodDistCss = '@layer components{.safe-area-pad{padding-top:calc(1rem + env(safe-area-inset-top))}}@layer utilities{.px-4{padding-inline:1rem}}';
  if (auditCompiledTailwindCss(badDistCss).length === 0) {
    console.error('FAIL: auditCompiledTailwindCss missed unlayered trailing rule');
    failed++;
  }
  if (auditCompiledTailwindCss(goodDistCss).length !== 0) {
    console.error('FAIL: auditCompiledTailwindCss false-positived on layered CSS');
    failed++;
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-gate-v4-test-'));
  try {
    const badDir = path.join(tmpRoot, 'bad-shop');
    fs.mkdirSync(path.join(badDir, 'src', 'styles'), { recursive: true });
    fs.mkdirSync(path.join(badDir, 'design', 'mockups'), { recursive: true });
    fs.mkdirSync(path.join(badDir, 'design', 'system'), { recursive: true });
    fs.mkdirSync(path.join(badDir, 'design', 'skill'), { recursive: true });
    fs.writeFileSync(path.join(badDir, 'package.json'), JSON.stringify({ name: 'bad-shop', dependencies: { react: '^19.0.0' } }));
    fs.writeFileSync(path.join(badDir, 'design', 'skill', 'product-design-ui-ux.md'), 'Use --dfns-fg and Sent to nodes.');
    fs.writeFileSync(path.join(badDir, 'src', 'styles', 'tokens.css'), ':root{--accent:#c51942;--sp-4:1rem;--color-primary:#c51942;--space-4:1rem;}\n' + '.a{}\n'.repeat(1600));
    fs.writeFileSync(path.join(badDir, 'src', 'styles', 'a.css'), '.field{display:flex}\n.choice{display:flex}\n.dk-x{}\n.ov-x{}\n.sf-x{}\n');
    fs.writeFileSync(path.join(badDir, 'src', 'styles', 'b.css'), '.field{display:grid}\n.choice{display:grid}\n');
    fs.writeFileSync(path.join(badDir, 'src', 'Card.tsx'), 'export const C = (x:any) => <A value={x.availability ?? "in_stock"} />;');

    const badRep = auditProject(badDir);
    const badRules = new Set(badRep.findings.map(f => f.rule));
    const expectedBad = [
      'MISSING_PRODUCT_MD', 'MISSING_DESIGN_MD', 'MULTIPLE_DESIGN_SYSTEMS',
      'STALE_VENDORED_DEVOPS_SKILL', 'RAW_CSS_BLOAT_NO_UI_LIB',
      'CSS_LAYER_SELECTOR_COLLISION', 'DUAL_TOKEN_VOCABULARY', 'SILENT_IN_STOCK_FALLBACK'
    ];
    for (const r of expectedBad) {
      total++;
      if (!badRules.has(r)) {
        console.error(`FAIL project-audit bad fixture missing ${r} (got ${[...badRules].join(',')})`);
        failed++;
      }
    }

    // Fake-Grade-A fixture (like broken backoffice: has PRODUCT.md, DESIGN.md, Tailwind v4, Radix — but unlayered CSS + native selects + compiled dist override!)
    const fakeAGrade = path.join(tmpRoot, 'fake-a-backoffice');
    fs.mkdirSync(path.join(fakeAGrade, 'src', 'styles'), { recursive: true });
    fs.mkdirSync(path.join(fakeAGrade, 'src', 'components'), { recursive: true });
    fs.mkdirSync(path.join(fakeAGrade, 'dist', 'assets'), { recursive: true });
    fs.writeFileSync(path.join(fakeAGrade, 'package.json'), JSON.stringify({
      name: 'fake-a-backoffice',
      dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0', '@radix-ui/react-dialog': '^1.0.0', 'lucide-react': '^0.500.0', recharts: '^2.0.0' }
    }));
    fs.writeFileSync(path.join(fakeAGrade, 'PRODUCT.md'), '# Backoffice\nSurface Mode: admin\n## Users\nOps\n## Brand\nClean\n');
    fs.writeFileSync(path.join(fakeAGrade, 'DESIGN.md'), '# Design\nTailwind v4.\n');
    fs.writeFileSync(path.join(fakeAGrade, 'src', 'styles', 'tokens.css'), '@import "tailwindcss";\n:root { --bg: #fff; }\n.safe-area-pad { padding-top: env(safe-area-inset-top); }\n');
    fs.writeFileSync(path.join(fakeAGrade, 'src', 'components', 'Filter.tsx'), 'export const F = () => <select><option>1</option></select>;\n');
    fs.writeFileSync(path.join(fakeAGrade, 'dist', 'assets', 'index.css'), '@layer utilities{.px-4{padding-inline:1rem}}.safe-area-pad{padding-top:env(safe-area-inset-top)}');
    const fakeARep = auditProject(fakeAGrade);
    const fakeARules = new Set(fakeARep.findings.map(f => f.rule));
    for (const r of ['TAILWIND_V4_UNLAYERED_OVERRIDE', 'UNSAFE_RAW_SAFE_AREA_PADDING', 'RAW_NATIVE_SELECT_WALL', 'DIST_TAILWIND_V4_UNLAYERED_OVERRIDE']) {
      total++;
      if (!fakeARules.has(r)) {
        console.error(`FAIL fake-A fixture missing ${r} (got ${[...fakeARules].join(',')})`);
        failed++;
      }
    }
    total++;
    if (fakeARep.grade === 'A' || fakeARep.errors < 4) {
      console.error(`FAIL fake-A fixture must NOT get Grade A (got ${fakeARep.grade}, errors=${fakeARep.errors})`);
      failed++;
    }

    const goodDir = path.join(tmpRoot, 'good-app');
    fs.mkdirSync(path.join(goodDir, 'src', 'styles'), { recursive: true });
    fs.writeFileSync(path.join(goodDir, 'package.json'), JSON.stringify({
      name: 'good-app',
      dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0', '@radix-ui/react-dialog': '^1.0.0', 'lucide-react': '^0.500.0' }
    }));
    fs.writeFileSync(path.join(goodDir, 'PRODUCT.md'), '# Product\n- **Surface Mode:** commerce\n## Audience\nShoppers\n## Visual Direction\nEditorial retail.\n');
    fs.writeFileSync(path.join(goodDir, 'DESIGN.md'), '# Design\nTailwind v4 tokens.\n');
    fs.writeFileSync(path.join(goodDir, 'src', 'styles', 'tokens.css'), '@import "tailwindcss";\n:root { --bg: #fff; }\n@layer components { .panel { border: 1px solid #e2e8f0; } }\n');
    fs.writeFileSync(path.join(goodDir, 'src', 'App.tsx'), 'export const App = () => <main className="px-6 py-6"><h1>Shop</h1></main>;\n');
    const goodRep = auditProject(goodDir);
    total++;
    if (goodRep.errors !== 0 || goodRep.grade !== 'A') {
      console.error(`FAIL project-audit clean fixture: errors=${goodRep.errors} grade=${goodRep.grade} findings=${JSON.stringify(goodRep.findings)}`);
      failed++;
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  if (failed > 0) {
    console.error(`UI-GATE SELF-TEST FAILED (${failed} failure(s))`);
    process.exit(1);
  }
  console.log(`UI-GATE SELF-TEST PASSED: ${total}/${total} assertions OK`);
  process.exit(0);
}

function main() {
  const args = process.argv.slice(2);
  const mode = args[0];

  if (mode === '--self-test') {
    runSelfTest();
  }

  if (mode === '--audit-project') {
    const rest = args.slice(1);
    const jsonMode = rest.includes('--json');
    const noFail = rest.includes('--no-fail');
    const target = rest.find(a => !a.startsWith('-')) || '.';
    const report = auditProject(target);
    if (jsonMode) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatProjectAudit(report));
    }
    process.exit(!noFail && report.errors > 0 ? 1 : 0);
  }

  if (mode === '--visual-check' && args[1]) {
    const visualScript = path.join(__dirname, 'visual-check.mjs');
    const res = spawnSync(process.execPath, [visualScript, ...args.slice(1)], { stdio: 'inherit' });
    process.exit(res.status ?? 1);
  }

  if (mode === '--file' && args[1]) {
    const filePath = path.resolve(args[1]);
    const violations = auditFile(filePath);
    if (violations.length > 0) {
      console.error(formatViolations(filePath, violations));
      process.exit(1);
    }
    console.log(`UI-GATE PASS: ${filePath} (0 violations)`);
    process.exit(0);
  }

  if (mode === '--check-dir' && args[1]) {
    const dir = path.resolve(args[1]);
    const files = walkDir(dir);
    let totalViolations = 0;
    for (const f of files) {
      const v = auditFile(f);
      if (v.length > 0) {
        totalViolations += v.length;
        console.error(formatViolations(f, v));
      }
    }
    if (totalViolations > 0) process.exit(1);
    console.log(`UI-GATE PASS: ${files.length} UI file(s) checked in ${dir} (0 violations)`);
    process.exit(0);
  }

  if (mode === '--git-staged') {
    let staged = [];
    try {
      const out = execSync('git diff --cached --name-only --diff-filter=ACM', { encoding: 'utf8' });
      staged = out.split('\n').map(s => s.trim()).filter(Boolean).map(f => path.resolve(process.cwd(), f)).filter(f => isUiFile(f) || isStubAuditFile(f));
    } catch {
      process.exit(0);
    }
    let failed = false;
    for (const f of staged) {
      const v = auditFile(f);
      if (v.length > 0) {
        failed = true;
        console.error(formatViolations(f, v));
      }
    }
    if (failed) {
      console.error('\nCommit blocked by Universal UI-GATE v4. Fix violations above and re-stage.');
      process.exit(1);
    }
    process.exit(0);
  }

  if (mode === '--stdin-antigravity-pre') {
    const raw = readStdin();
    if (!raw.trim()) {
      console.log(JSON.stringify({ decision: 'allow' }));
      process.exit(0);
    }
    try {
      const payload = JSON.parse(raw);
      const toolArgs = payload?.toolCall?.args || {};
      const targetPath = extractTargetPath(toolArgs);
      if (!isUiFile(targetPath) && !isStubAuditFile(targetPath)) {
        console.log(JSON.stringify({ decision: 'allow' }));
        process.exit(0);
      }
      const proposed = simulateEditedContent(targetPath, toolArgs);
      const violations = auditContent(targetPath, proposed);
      if (violations.length > 0) {
        console.log(JSON.stringify({
          decision: 'deny',
          reason: formatViolations(targetPath, violations)
        }));
        process.exit(0);
      }
      console.log(JSON.stringify({ decision: 'allow' }));
      process.exit(0);
    } catch {
      console.log(JSON.stringify({ decision: 'allow' }));
      process.exit(0);
    }
  }

  if (mode === '--stdin-antigravity-stop') {
    const raw = readStdin();
    if (!raw.trim()) {
      console.log(JSON.stringify({ decision: 'allow' }));
      process.exit(0);
    }
    try {
      const payload = JSON.parse(raw);
      if (payload.continuationActive || payload.terminationReason !== 'NO_TOOL_CALL') {
        console.log(JSON.stringify({ decision: 'allow' }));
        process.exit(0);
      }
      const cwd = payload.cwd || process.cwd();
      const files = getModifiedUiFiles(cwd);
      const reports = [];
      for (const f of files) {
        const v = auditFile(f);
        if (v.length > 0) reports.push(formatViolations(f, v));
      }
      if (reports.length > 0) {
        console.log(JSON.stringify({
          decision: 'continue',
          reason: reports.join('\n\n')
        }));
        process.exit(0);
      }
      console.log(JSON.stringify({ decision: 'allow' }));
      process.exit(0);
    } catch {
      console.log(JSON.stringify({ decision: 'allow' }));
      process.exit(0);
    }
  }

  if (mode === '--stdin-claude-pre' || mode === '--stdin-codex-pre' || mode === '--stdin-cursor-pre') {
    const raw = readStdin();
    if (!raw.trim()) process.exit(0);
    try {
      const payload = JSON.parse(raw);
      const toolInput = payload?.tool_input || payload?.toolInput || payload?.input || payload?.args || {};
      const targetPath = extractTargetPath(toolInput);
      if (!isUiFile(targetPath) && !isStubAuditFile(targetPath)) process.exit(0);
      const proposed = simulateEditedContent(targetPath, toolInput);
      const contentToAudit = proposed || (fs.existsSync(targetPath) ? fs.readFileSync(targetPath, 'utf8') : '');
      const violations = auditContent(targetPath, contentToAudit);
      if (violations.length > 0) {
        console.error(formatViolations(targetPath, violations));
        process.exit(2);
      }
      process.exit(0);
    } catch {
      process.exit(0);
    }
  }

  if (mode === '--stdin-claude-stop' || mode === '--stdin-codex-stop' || mode === '--stdin-cursor-stop') {
    const raw = readStdin();
    if (!raw.trim()) process.exit(0);
    try {
      const payload = JSON.parse(raw);
      if (payload.stop_hook_active || payload.continuationActive) process.exit(0);
      const cwd = payload.cwd || payload.workspace_roots?.[0] || process.cwd();
      const files = getModifiedUiFiles(cwd);
      const reports = [];
      for (const f of files) {
        const v = auditFile(f);
        if (v.length > 0) reports.push(formatViolations(f, v));
      }
      if (reports.length > 0) {
        console.error(reports.join('\n\n'));
        process.exit(2);
      }
      process.exit(0);
    } catch {
      process.exit(0);
    }
  }

  console.error('Usage: ui-gate.mjs [--file <p> | --check-dir <d> | --audit-project <d> [--json] [--no-fail] | --visual-check <p> | --git-staged | --self-test | --stdin-{antigravity,claude,codex,cursor}-{pre,stop}]');
  process.exit(1);
}

const isDirectRun = (() => {
  try {
    if (!process.argv[1]) return false;
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  main();
}
