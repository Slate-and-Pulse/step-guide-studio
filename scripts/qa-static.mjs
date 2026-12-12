#!/usr/bin/env node
/**
 * Layer 1 Static & Policy QA Gate (`npm run qa:static`)
 *
 * Verifies:
 * 1. CSS custom property integrity across all 4 themes
 * 2. Manifest version parity across package.json, package-lock.json, server.json,
 *    src/web/sw.js, src/mcp/mcpServer.ts, src/web/index.html, and CHANGELOG.md
 * 3. Bundle size ceilings for compiled dist/ artifacts
 * 4. Zero em-dash (U+2014) policy across src/, docs/, skills/, and CHANGELOG.md
 * 5. Zero forbidden unsafe DOM sinks in src/
 * 6. Static enterprise trust assets in src/web/
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const errors = [];
const warnings = [];
const passes = [];

function pass(msg) {
  passes.push(msg);
}

function fail(msg) {
  errors.push(msg);
}

function warn(msg) {
  warnings.push(msg);
}

function walkFiles(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, out);
    } else if (entry.isFile() && predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. CSS Custom Property Integrity across all 4 themes
// ---------------------------------------------------------------------------
function checkCssVariables() {
  const themesPath = path.join(ROOT, 'src/core/themes.ts');
  const themesSrc = fs.readFileSync(themesPath, 'utf8');
  const expectedThemes = ['paper-light', 'midnight-slate', 'warm-editorial', 'high-contrast'];
  const themeVarSets = new Map();

  for (const themeId of expectedThemes) {
    const escaped = themeId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`'${escaped}'\\s*:\\s*\\{[\\s\\S]*?vars\\s*:\\s*\\{([\\s\\S]*?)\\n\\s*\\},`, 'm');
    const match = themesSrc.match(re);
    if (!match) {
      fail(`CSS themes: could not locate vars block for theme "${themeId}" in src/core/themes.ts`);
      continue;
    }
    const keys = new Set();
    for (const m of match[1].matchAll(/'(--sg-[a-zA-Z0-9_-]+)'\s*:/g)) {
      keys.add(m[1]);
    }
    themeVarSets.set(themeId, keys);
  }

  // Ensure every theme defines the exact same token set
  const allThemeVars = new Set();
  for (const set of themeVarSets.values()) {
    for (const key of set) allThemeVars.add(key);
  }
  for (const [themeId, set] of themeVarSets.entries()) {
    for (const key of allThemeVars) {
      if (!set.has(key)) {
        fail(`CSS themes: theme "${themeId}" is missing token "${key}" in src/core/themes.ts`);
      }
    }
  }

  // Collect locally declared CSS custom properties in stylesheets and TSX inline styles
  const declaredLocally = new Set();
  const cssFiles = [
    path.join(ROOT, 'src/ui/styles/app.css'),
    path.join(ROOT, 'src/viewer/viewer.css'),
  ];
  for (const cssFile of cssFiles) {
    const css = fs.readFileSync(cssFile, 'utf8');
    for (const m of css.matchAll(/(--sg-[a-zA-Z0-9_-]+)\s*:/g)) {
      declaredLocally.add(m[1]);
    }
  }
  const tsxFiles = walkFiles(path.join(ROOT, 'src'), f => f.endsWith('.tsx') || f.endsWith('.ts'));
  for (const tsFile of tsxFiles) {
    const src = fs.readFileSync(tsFile, 'utf8');
    for (const m of src.matchAll(/['"](--sg-[a-zA-Z0-9_-]+)['"]/g)) {
      declaredLocally.add(m[1]);
    }
  }

  // Verify every var(--sg-...) reference in CSS is defined in all 4 themes or locally
  const undefinedRefs = [];
  for (const cssFile of cssFiles) {
    const rel = path.relative(ROOT, cssFile);
    const lines = fs.readFileSync(cssFile, 'utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      for (const m of line.matchAll(/var\(\s*(--sg-[a-zA-Z0-9_-]+)/g)) {
        const token = m[1];
        const inAllThemes =
          themeVarSets.size === expectedThemes.length &&
          expectedThemes.every(t => themeVarSets.get(t)?.has(token));
        if (!inAllThemes && !declaredLocally.has(token)) {
          undefinedRefs.push(`${rel}:${i + 1} (${token})`);
        }
      }
    }
  }

  if (undefinedRefs.length > 0) {
    fail(`Undefined CSS custom properties: ${undefinedRefs.join(', ')}`);
  } else {
    pass(
      `CSS custom properties valid across all ${expectedThemes.length} themes (${allThemeVars.size} shared theme tokens)`
    );
  }
}

// ---------------------------------------------------------------------------
// 2. Manifest Version Parity
// ---------------------------------------------------------------------------
function checkVersionParity() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const version = pkg.version;
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    fail(`Invalid package.json version: "${version}"`);
    return;
  }

  const checks = [];

  // package-lock.json
  const lockPath = path.join(ROOT, 'package-lock.json');
  if (fs.existsSync(lockPath)) {
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    checks.push({ file: 'package-lock.json (version)', actual: lock.version });
    if (lock.packages && lock.packages['']) {
      checks.push({ file: 'package-lock.json (packages[""].version)', actual: lock.packages[''].version });
    }
  }

  // server.json
  const serverPath = path.join(ROOT, 'server.json');
  if (fs.existsSync(serverPath)) {
    const srv = JSON.parse(fs.readFileSync(serverPath, 'utf8'));
    checks.push({ file: 'server.json (version)', actual: srv.version });
    if (Array.isArray(srv.packages) && srv.packages[0]) {
      checks.push({ file: 'server.json (packages[0].version)', actual: srv.packages[0].version });
    }
  }

  // src/web/sw.js
  const swSrc = fs.readFileSync(path.join(ROOT, 'src/web/sw.js'), 'utf8');
  const swMatch = swSrc.match(/stepguide-pwa-v([^'"]+)/);
  checks.push({ file: 'src/web/sw.js (CACHE_NAME)', actual: swMatch ? swMatch[1] : '<missing>' });

  // src/mcp/mcpServer.ts fallback
  const mcpSrc = fs.readFileSync(path.join(ROOT, 'src/mcp/mcpServer.ts'), 'utf8');
  const mcpMatch = mcpSrc.match(/typeof __APP_VERSION__ === 'string' \? __APP_VERSION__ : '([^']+)'/);
  checks.push({
    file: 'src/mcp/mcpServer.ts (fallback version)',
    actual: mcpMatch ? mcpMatch[1] : '<missing>',
  });

  // src/web/index.html JSON-LD softwareVersion
  const indexHtml = fs.readFileSync(path.join(ROOT, 'src/web/index.html'), 'utf8');
  const ldMatch = indexHtml.match(/"softwareVersion"\s*:\s*"([^"]+)"/);
  checks.push({
    file: 'src/web/index.html (JSON-LD softwareVersion)',
    actual: ldMatch ? ldMatch[1] : '<missing>',
  });

  // CHANGELOG.md top entry
  const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  const clMatch = changelog.match(/^## \[([^\]]+)\]/m);
  checks.push({
    file: 'CHANGELOG.md (top heading)',
    actual: clMatch ? clMatch[1] : '<missing>',
  });

  let mismatches = 0;
  for (const c of checks) {
    if (c.actual !== version) {
      mismatches += 1;
      fail(`Version mismatch in ${c.file}: expected "${version}", found "${c.actual}"`);
    }
  }

  if (mismatches === 0) {
    pass(`Manifest version parity verified across ${checks.length + 1} locations (v${version})`);
  }
}

// ---------------------------------------------------------------------------
// 3. Bundle Size Ceilings
// ---------------------------------------------------------------------------
function checkBundleBudgets() {
  const budgets = [
    { rel: 'dist/web/web.js', maxKb: 560 },
    { rel: 'dist/web/viewer.js', maxKb: 105 },
    { rel: 'dist/cli.js', maxKb: 380 },
    { rel: 'dist/extension.cjs', maxKb: 300 },
  ];

  const report = [];
  let failed = false;
  for (const b of budgets) {
    const abs = path.join(ROOT, b.rel);
    if (!fs.existsSync(abs)) {
      fail(`Missing compiled bundle ${b.rel} (run "npm run build" before "npm run qa:static")`);
      failed = true;
      continue;
    }
    const bytes = fs.statSync(abs).size;
    const kb = Math.round((bytes / 1024) * 10) / 10;
    report.push(`${b.rel}=${kb}KB/${b.maxKb}KB`);
    if (kb > b.maxKb) {
      fail(`Bundle size budget exceeded for ${b.rel}: ${kb} KB > ${b.maxKb} KB`);
      failed = true;
    }
  }

  if (!failed) {
    pass(`Bundle size budgets OK (${report.join(', ')})`);
  }
}

// ---------------------------------------------------------------------------
// 4. Zero Em-Dash (U+2014) Lint
// ---------------------------------------------------------------------------
function checkEmDashes() {
  const targets = [
    ...walkFiles(path.join(ROOT, 'src'), f => /\.(ts|tsx|js|mjs|cjs|css|html|json|txt|xml)$/.test(f)),
    ...walkFiles(path.join(ROOT, 'docs'), f => /\.(md|txt|html)$/.test(f)),
    ...walkFiles(path.join(ROOT, 'skills'), f => /\.(md|txt)$/.test(f)),
    path.join(ROOT, 'CHANGELOG.md'),
  ].filter(f => fs.existsSync(f));

  const hits = [];
  for (const file of targets) {
    const rel = path.relative(ROOT, file);
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const col = lines[i].indexOf('\u2014');
      if (col >= 0) {
        hits.push(`${rel}:${i + 1}:${col + 1}`);
      }
    }
  }

  if (hits.length > 0) {
    fail(`Em-dash (U+2014) found in ${hits.length} location(s): ${hits.slice(0, 10).join(', ')}`);
  } else {
    pass(`Zero em-dashes across ${targets.length} source/doc files`);
  }
}

// ---------------------------------------------------------------------------
// 5. Forbidden Unsafe DOM Sink Scan
// ---------------------------------------------------------------------------
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function checkUnsafeSinks() {
  const files = walkFiles(path.join(ROOT, 'src'), f => /\.(ts|tsx|js|mjs|cjs)$/.test(f));
  const patterns = [
    { name: 'innerHTML', re: /\.\s*innerHTML\b/ },
    { name: 'outerHTML', re: /\.\s*outerHTML\b/ },
    { name: 'document.write', re: /\bdocument\s*\.\s*write\s*\(/ },
    { name: 'eval()', re: /(?:^|[^\w.$])eval\s*\(/ },
    { name: 'new Function()', re: /\bnew\s+Function\s*\(/ },
  ];

  const hits = [];
  for (const file of files) {
    const rel = path.relative(ROOT, file);
    const cleaned = stripComments(fs.readFileSync(file, 'utf8'));
    const lines = cleaned.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      for (const pat of patterns) {
        if (pat.re.test(lines[i])) {
          hits.push(`${rel}:${i + 1} (${pat.name})`);
        }
      }
    }
  }

  if (hits.length > 0) {
    fail(`Forbidden unsafe DOM/JS sinks detected: ${hits.join(', ')}`);
  } else {
    pass(`Zero forbidden unsafe DOM sinks across ${files.length} src files`);
  }
}

// ---------------------------------------------------------------------------
// 6. Enterprise Trust & Crawlability Static Assets
// ---------------------------------------------------------------------------
function checkEnterpriseTrustAssets() {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'src/web/index.html'), 'utf8');
  const htmlWithoutScripts = indexHtml.replace(/<script[\s\S]*?<\/script>/gi, '');
  if (
    !/<h1\b/i.test(htmlWithoutScripts) ||
    !/privacy\.html/i.test(htmlWithoutScripts) ||
    !/\.\/app\//i.test(htmlWithoutScripts) ||
    !/\$29/.test(htmlWithoutScripts)
  ) {
    fail(
      'src/web/index.html must include visible static HTML with <h1>, ./app/ CTA, $29 pricing, and privacy.html link outside <script> tags'
    );
  }
  const appIndexPath = path.join(ROOT, 'src/web/app/index.html');
  if (!fs.existsSync(appIndexPath)) {
    fail('Missing web workspace entrypoint: src/web/app/index.html');
  } else {
    const appHtml = fs.readFileSync(appIndexPath, 'utf8');
    if (!appHtml.includes('<div id="app">') || !appHtml.includes('web.js')) {
      fail('src/web/app/index.html must include <div id="app"> and load web.js');
    }
  }
  const ldJsonMatch = indexHtml.match(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/i
  );
  if (!ldJsonMatch) {
    fail('src/web/index.html is missing JSON-LD SoftwareApplication schema');
  } else {
    try {
      const parsed = JSON.parse(ldJsonMatch[1]);
      if (parsed['@type'] !== 'SoftwareApplication') {
        fail(`src/web/index.html JSON-LD @type must be "SoftwareApplication", found "${parsed['@type']}"`);
      }
    } catch (err) {
      fail(`src/web/index.html JSON-LD is invalid JSON: ${err.message}`);
    }
  }

  const requiredAssets = [
    'src/web/landing.css',
    'src/web/landing.js',
    'src/web/app/index.html',
    'src/web/privacy.html',
    'src/web/robots.txt',
    'src/web/sitemap.xml',
    'src/web/.well-known/security.txt',
    'src/web/llms.txt',
    'src/web/schema-v1.json',
  ];
  for (const rel of requiredAssets) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs) || fs.statSync(abs).size === 0) {
      fail(`Missing or empty static trust asset: ${rel}`);
    }
  }

  // Check dist/web copies if dist/web exists
  if (fs.existsSync(path.join(ROOT, 'dist/web'))) {
    for (const rel of [
      'landing.css',
      'landing.js',
      'app/index.html',
      'privacy.html',
      'robots.txt',
      'sitemap.xml',
      '.well-known/security.txt',
    ]) {
      if (!fs.existsSync(path.join(ROOT, 'dist/web', rel))) {
        fail(`dist/web/${rel} was not copied by esbuild.config.mjs`);
      }
    }
  }

  if (errors.length === 0) {
    pass(
      'Enterprise trust & Option A static storefront verified (static / landing + /app/ workspace, visible $29 pricing, JSON-LD, privacy.html, robots.txt, sitemap.xml, security.txt)'
    );
  }
}

// Run all static checks
checkCssVariables();
checkVersionParity();
checkBundleBudgets();
checkEmDashes();
checkUnsafeSinks();
checkEnterpriseTrustAssets();

console.log('\n=== Step Guide Studio: QA Static Gate ===');
for (const p of passes) console.log(`  PASS  ${p}`);
for (const w of warnings) console.warn(`  WARN  ${w}`);
for (const e of errors) console.error(`  FAIL  ${e}`);

if (errors.length > 0) {
  console.error(`\nQA Static Gate failed with ${errors.length} error(s).`);
  process.exit(1);
}
console.log(`\nQA Static Gate passed (${passes.length} checks).\n`);
