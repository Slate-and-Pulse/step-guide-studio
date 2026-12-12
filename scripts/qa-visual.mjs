#!/usr/bin/env node
/**
 * Layer 4 Visual Snapshot Harness (`npm run qa:visual`)
 *
 * Captures standardized screenshots across all 4 themes and 2 viewports
 * (1360x860 and 1024x768) plus key dialogs and /privacy.html, while enforcing
 * layout overflow and zero-pageerror invariants.
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const WEB_DIR = path.resolve('dist/web');
const outArgIdx = process.argv.indexOf('--out');
const OUT_DIR = path.resolve(
  outArgIdx >= 0 && process.argv[outArgIdx + 1]
    ? process.argv[outArgIdx + 1]
    : 'dist/qa-visual'
);

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const rawUrl = req.url || '/';
      const [urlPath, rawQuery] = rawUrl.split('?');
      const safeRel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      let fullPath = path.resolve(rootDir, safeRel);
      if (fullPath.startsWith(rootDir) && fs.existsSync(fullPath) && fs.statSync(fullPath).isDirectory()) {
        if (!urlPath.endsWith('/')) {
          res.writeHead(301, { Location: `${urlPath}/${rawQuery ? `?${rawQuery}` : ''}` });
          res.end();
          return;
        }
        fullPath = path.join(fullPath, 'index.html');
      }
      if (!fullPath.startsWith(rootDir) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function assertNoOverflow(page, label) {
  const metrics = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
    const header = document.querySelector('.sg-editor-header');
    const headerOverflow = header ? header.scrollWidth - header.clientWidth : 0;
    return { docOverflow, headerOverflow };
  });
  if (metrics.docOverflow > 2) {
    throw new Error(`Horizontal page overflow on "${label}": +${metrics.docOverflow}px`);
  }
  if (metrics.headerOverflow > 2) {
    throw new Error(`Header overflow on "${label}": +${metrics.headerOverflow}px`);
  }
}

function loadThemeVarsFromSource() {
  const themesSrc = fs.readFileSync(path.resolve('src/core/themes.ts'), 'utf8');
  const map = {};
  for (const themeId of ['paper-light', 'midnight-slate', 'warm-editorial', 'high-contrast']) {
    const escaped = themeId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = themesSrc.match(
      new RegExp(`'${escaped}'\\s*:\\s*\\{[\\s\\S]*?vars\\s*:\\s*\\{([\\s\\S]*?)\\n\\s*\\},`, 'm')
    );
    const vars = {};
    if (match) {
      for (const m of match[1].matchAll(/'(--sg-[a-zA-Z0-9_-]+)'\s*:\s*'([^']+)'/g)) {
        vars[m[1]] = m[2];
      }
    }
    map[themeId] = vars;
  }
  return map;
}

async function run() {
  if (!fs.existsSync(path.join(WEB_DIR, 'index.html'))) {
    throw new Error('dist/web/index.html not found. Run "npm run build" first.');
  }

  const themeVarsMap = loadThemeVarsFromSource();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { server, url } = await startStaticServer(WEB_DIR);
  const browser = await chromium.launch({ headless: true });
  const pageErrors = [];
  const captured = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    const page = await context.newPage();
    page.on('pageerror', err => pageErrors.push(err.message));

    const snap = async filename => {
      const target = path.join(OUT_DIR, filename);
      await page.screenshot({ path: target });
      captured.push(filename);
    };

    const applyTheme = async themeId => {
      const vars = themeVarsMap[themeId] || {};
      await page.evaluate(
        ({ id, cssVars }) => {
          const shell = document.querySelector('.sg-app-shell');
          if (!shell) return;
          shell.setAttribute('data-sg-theme', id);
          for (const [k, v] of Object.entries(cssVars)) {
            shell.style.setProperty(k, v);
          }
        },
        { id: themeId, cssVars: vars }
      );
      await page.waitForTimeout(80);
    };

    // 0. Static landing page at 1360x860, 1024x768 & mobile 390x844
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="hero-launch-app"]');
    await assertNoOverflow(page, 'landing-1360x860');
    await snap('00-landing-1360x860.png');

    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(80);
    await assertNoOverflow(page, 'landing-1024x768');
    await snap('00-landing-1024x768.png');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(80);
    await assertNoOverflow(page, 'landing-mobile-390x844');
    await snap('00-landing-mobile-390x844.png');

    // 1. Welcome screen at /app/ (1360x860 & 1024x768)
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto(`${url}/app/`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="welcome-screen"]');
    await assertNoOverflow(page, 'welcome-1360x860');
    await snap('01-welcome-1360x860.png');

    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(100);
    await assertNoOverflow(page, 'welcome-1024x768');
    await snap('02-welcome-1024x768.png');

    // 2. Open interactive demo and capture all 4 themes at 1360x860
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.getByRole('button', { name: /Explore Interactive Demo/i }).click();
    await page.waitForSelector('.sg-step-item');
    await assertNoOverflow(page, 'editor-paper-light-1360x860');
    await snap('03-editor-paper-light-1360x860.png');

    const themes = [
      { id: 'midnight-slate', file: '04-editor-midnight-slate-1360x860.png' },
      { id: 'warm-editorial', file: '05-editor-warm-editorial-1360x860.png' },
      { id: 'high-contrast', file: '06-editor-high-contrast-1360x860.png' },
    ];
    for (const theme of themes) {
      await applyTheme(theme.id);
      await assertNoOverflow(page, `editor-${theme.id}`);
      await snap(theme.file);
    }

    // Restore paper-light and verify compact 1024x768 editor layout
    await applyTheme('paper-light');
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(100);
    await assertNoOverflow(page, 'editor-compact-1024x768');
    await snap('07-editor-compact-1024x768.png');

    // 3. Capture key overlays & preview at 1360x860
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.waitForTimeout(80);

    const exportBtn = page.getByRole('button', { name: 'Export', exact: true });
    if (await exportBtn.isVisible()) {
      await exportBtn.click();
      await page.waitForSelector('dialog[open]');
      await snap('08-export-dialog-1360x860.png');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(80);
    }

    const previewBtn = page.getByRole('button', { name: 'Preview', exact: true });
    if (await previewBtn.isVisible()) {
      await previewBtn.click();
      await page.waitForSelector('.sg-tour-card');
      await assertNoOverflow(page, 'preview-tour-1360x860');
      await snap('09-preview-tour-1360x860.png');
    }

    // 4. Static privacy page
    const privRes = await page.goto(`${url}/privacy.html`, { waitUntil: 'networkidle' });
    if (!privRes || privRes.status() !== 200) {
      throw new Error(`Expected HTTP 200 for /privacy.html, got ${privRes?.status()}`);
    }
    await assertNoOverflow(page, 'privacy-1360x860');
    await snap('10-privacy-1360x860.png');

    if (pageErrors.length > 0) {
      throw new Error(`Uncaught pageerror(s) during visual capture: ${pageErrors.join(' | ')}`);
    }

    console.log(`\nQA Visual Harness captured ${captured.length} screenshot(s) in ${OUT_DIR}:`);
    for (const file of captured) {
      console.log(`  OK  ${file}`);
    }
    console.log('');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(err => {
  console.error(`\nQA Visual Harness failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
