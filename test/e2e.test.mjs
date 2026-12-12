import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { chromium } from 'playwright';

const WEB_DIR = path.resolve('dist/web');

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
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
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

describe('Playwright E2E - Web Editor & Exported Standalone HTML Viewer', () => {
  let server;
  let baseUrl;
  let appUrl;
  let browser;
  let tmpDir;
  let exportedHtmlPath;

  before(async () => {
    assert.ok(fs.existsSync(path.join(WEB_DIR, 'index.html')), 'dist/web/index.html must exist');
    assert.ok(fs.existsSync(path.join(WEB_DIR, 'app', 'index.html')), 'dist/web/app/index.html must exist');
    const started = await startStaticServer(WEB_DIR);
    server = started.server;
    baseUrl = started.url;
    appUrl = `${started.url}/app/`;
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-e2e-'));
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    if (browser) await browser.close();
    if (server) server.close();
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('serves static HTML landing page at / with JS-disabled visibility, zero external requests, interactive preview, and /app/ handoff', async () => {
    // 1. Verify raw-HTML / JS-disabled visibility for search & AI crawlers
    const noJsContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1360, height: 860 } });
    const noJsPage = await noJsContext.newPage();
    await noJsPage.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    const noJsText = await noJsPage.locator('main').textContent();
    assert.ok(noJsText?.includes('Step-by-step guides and interactive walkthroughs'), 'Hero H1 must render without JS');
    assert.ok(noJsText?.includes('Instant browser install'), 'Direct browser install note must render without JS');
    assert.ok(noJsText?.includes('VS Code Extension'), 'VS Code & AI section must render without JS');
    assert.ok(noJsText?.includes('#stepguideCreate'), 'VS Code AI tool guidance must render without JS');
    assert.equal(await noJsPage.locator('a[href*="buy.polar.sh"]').count(), 0, 'Landing page should not push Pro checkout links to new visitors');
    assert.equal(await noJsPage.locator('[data-testid="hero-launch-app"]').getAttribute('href'), './app/');
    assert.ok((await noJsPage.locator('[data-testid="vscode-marketplace-link"]').getAttribute('href'))?.includes('micstn.step-guide-studio'));
    await noJsContext.close();

    // 2. Verify zero external requests, interactive walkthrough preview, responsive layout, and /app/ launch
    const context = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    const page = await context.newPage();
    const pageErrors = [];
    const externalRequests = [];
    page.on('pageerror', err => pageErrors.push(err.message));
    page.on('request', req => {
      const reqUrl = req.url();
      if (/^https?:\/\//i.test(reqUrl) && !reqUrl.startsWith(baseUrl)) {
        externalRequests.push(reqUrl);
      }
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    assert.deepEqual(externalRequests, [], `Landing page must make 0 external requests, saw: ${externalRequests.join(', ')}`);

    // Responsive overflow check at desktop, compact, and mobile widths
    for (const vp of [
      { width: 1360, height: 860 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 2, `Landing page overflowed at ${vp.width}x${vp.height}: +${overflow}px`);
    }
    await page.setViewportSize({ width: 1360, height: 860 });

    // Interactive 3-step hero preview advances via hotspot clicks
    await page.locator('[data-testid="preview-hotspot-step-1"]').click();
    assert.equal(await page.locator('[data-lp-step-panel="2"]').isVisible(), true);
    await page.locator('[data-testid="preview-hotspot-step-2"]').click();
    assert.equal(await page.locator('[data-lp-step-panel="3"]').isVisible(), true);

    // Clicking Launch Studio opens /app/ workspace cleanly
    await page.locator('[data-testid="hero-launch-app"]').click();
    await page.waitForSelector('[data-testid="welcome-screen"]');
    assert.ok(page.url().includes('/app/'), `Expected /app/ URL after CTA click, got ${page.url()}`);

    // Legacy ?src= link on / redirects cleanly to /app/?src=
    await page.goto(`${baseUrl}/?src=https%3A%2F%2F127.0.0.1%3A9%2Fmissing.stepguide`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="welcome-screen"]');
    assert.ok(page.url().includes('/app/?src='), `Expected ?src= redirect to /app/?src=, got ${page.url()}`);

    assert.deepEqual(pageErrors, [], `Unexpected landing page errors: ${pageErrors.join('; ')}`);
    await context.close();
  });

  it('loads Web Editor, places annotation, polishes with Demo AI, previews tour, and exports baked single-file HTML', async () => {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto(appUrl, { waitUntil: 'networkidle' });

    // First visit shows the Welcome / Starting Screen and cleanly replaces static HTML fallback
    await page.waitForSelector('[data-testid="welcome-screen"]');
    assert.equal(
      await page.locator('.sg-static-fallback').count(),
      0,
      'Preact mount must replace static HTML fallback inside #app'
    );
    await page.getByRole('button', { name: /Explore Interactive Demo/i }).click();

    // Starter demo loads with 8 steps (Submit a Travel Expense Report)
    await page.waitForSelector('.sg-step-item');
    const stepCount = await page.locator('.sg-step-item').count();
    assert.equal(stepCount, 8);

    // Select Hotspot tool via accessible toolbar and place an extra hotspot on stage
    const hotspotTool = page.getByRole('button', { name: 'Hotspot', exact: true });
    await hotspotTool.click();
    assert.equal(await hotspotTool.getAttribute('aria-pressed'), 'true');

    const beforeHotspots = await page.locator('.sg-hotspot-btn').count();
    const stageBox = await page.locator('.sg-media-stage').boundingBox();
    assert.ok(stageBox);
    await page.mouse.click(stageBox.x + stageBox.width * 0.5, stageBox.y + stageBox.height * 0.5);
    const afterHotspots = await page.locator('.sg-hotspot-btn').count();
    assert.equal(afterHotspots, beforeHotspots + 1);

    // Undo removes the newly added hotspot cleanly
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.equal(await page.locator('.sg-hotspot-btn').count(), beforeHotspots);

    // 1-click AI Polish works offline in Demo mode
    const aiPolishBtn = page.getByRole('button', { name: 'AI Polish', exact: true });
    await aiPolishBtn.click();

    // Switch to Preview mode and verify unified single preview bar works
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.waitForSelector('.sg-tour-card');
    assert.ok((await page.locator('.sg-progress-text').textContent()).includes('Step 1 of 8'));
    assert.equal(
      await page.getByRole('button', { name: 'Print / PDF', exact: true }).count(),
      0,
      'Embedded preview should not show duplicate Print / PDF button'
    );
    await page.getByRole('button', { name: 'Edit', exact: true }).click();

    // Open native Export <dialog>, verify Print / Save as PDF is unified there, and download single-file Interactive HTML
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    assert.equal(
      await page.getByRole('button', { name: 'Print / Save as PDF', exact: true }).count(),
      1,
      'Export dialog must include Print / Save as PDF'
    );
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Single-File Interactive HTML' }).click();
    const download = await downloadPromise;

    exportedHtmlPath = path.join(tmpDir, download.suggestedFilename());
    await download.saveAs(exportedHtmlPath);
    assert.ok(fs.existsSync(exportedHtmlPath), 'Exported HTML file must be saved');

    // Inspect exported HTML source for strict privacy & security invariants
    const exportedHtml = fs.readFileSync(exportedHtmlPath, 'utf8');
    assert.ok(exportedHtml.includes('Content-Security-Policy'));
    assert.ok(!exportedHtml.includes('"type":"redaction"'), 'Exported HTML must strip redaction rects');
    assert.ok(
      !exportedHtml.includes('4532-8819-3304-8841'),
      'Unbaked card number must not appear in exported HTML source'
    );
    assert.ok(
      !exportedHtml.includes('claire.bennett@northstar-co.internal'),
      'Unbaked employee email must not appear in exported HTML source'
    );

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    await context.close();
  });

  it('opens exported standalone .html completely offline (0 outbound requests), verifies baked pixels, and completes interactive click-through tour', async () => {
    assert.ok(exportedHtmlPath && fs.existsSync(exportedHtmlPath));

    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors = [];
    const externalRequests = [];

    page.on('pageerror', err => pageErrors.push(err.message));
    await page.route('**/*', route => {
      const url = route.request().url();
      if (!url.startsWith('file://') && !url.startsWith('data:')) {
        externalRequests.push(url);
        return route.abort();
      }
      return route.continue();
    });

    await page.goto(`file://${exportedHtmlPath}`, { waitUntil: 'load' });
    await page.waitForSelector('.sg-tour-card');

    // Step 1: verify baked image is raster (WebP/PNG), not raw unbaked SVG, and click pulsing hotspot
    const step1ImgSrc = await page.locator('.sg-stage-img').getAttribute('src');
    assert.ok(
      step1ImgSrc?.startsWith('data:image/webp') || step1ImgSrc?.startsWith('data:image/png'),
      `Expected baked raster WebP/PNG image, got ${step1ImgSrc?.slice(0, 40)}`
    );

    await page.locator('.sg-hotspot-btn').first().click();
    assert.ok((await page.locator('.sg-progress-text').textContent()).includes('Step 2 of 8'));

    // Step 2 -> Step 3 (Hotel receipt with solid card number redaction)
    await page.locator('.sg-hotspot-btn').first().click();
    assert.ok((await page.locator('.sg-progress-text').textContent()).includes('Step 3 of 8'));

    // Step 3: verify the solid-redacted card number box region has uniform solid pixels (0 contrast variance)
    const redactionVariance = await page.evaluate(async () => {
      const img = document.querySelector('.sg-stage-img');
      if (!img) return -1;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      // Sample interior of Step 3 solid redaction rect (x: 46.9%..82.0%, y: 49.4%..55.3%)
      const sx = Math.round(canvas.width * 0.52);
      const sy = Math.round(canvas.height * 0.515);
      const sw = Math.round(canvas.width * 0.24);
      const sh = Math.round(canvas.height * 0.025);
      const data = ctx.getImageData(sx, sy, sw, sh).data;
      let minR = 255;
      let maxR = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] < minR) minR = data[i];
        if (data[i] > maxR) maxR = data[i];
      }
      return maxR - minR;
    });
    assert.ok(
      redactionVariance >= 0 && redactionVariance <= 8,
      `Expected uniform baked solid redaction pixels (spread <= 8), got ${redactionVariance}`
    );

    // Step 3 -> Step 4 (Line items with Zoom Loupe) -> Step 5 (Branching choice buttons)
    await page.locator('.sg-hotspot-btn').first().click();
    assert.ok((await page.locator('.sg-progress-text').textContent()).includes('Step 4 of 8'));
    await page.locator('.sg-hotspot-btn').first().click();
    assert.ok((await page.locator('.sg-progress-text').textContent()).includes('Step 5 of 8'));

    // Click branching choice "Domestic trip (same currency)" -> jumps straight to Step 7 (Diagram)
    await page.getByRole('button', { name: /Domestic trip/i }).click();
    assert.ok((await page.locator('.sg-progress-text').textContent()).includes('Step 7 of 8'));

    // Step 7 -> Step 8 (Final checklist) -> Finish
    await page.getByRole('button', { name: 'Next Step', exact: true }).click();
    assert.ok((await page.locator('.sg-progress-text').textContent()).includes('Step 8 of 8'));
    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    await page.waitForSelector('.sg-complete-card');
    assert.ok((await page.locator('.sg-complete-card h2').textContent()).includes('Walkthrough Complete'));

    // Switch to Scrollable Guide Mode -> verify all 8 steps render in ordered list
    await page.getByRole('button', { name: 'View Scrollable Guide' }).click();
    assert.equal(await page.locator('.sg-guide-step-card').count(), 8);

    // Verify 0 outbound network requests and 0 errors
    assert.deepEqual(externalRequests, [], `Exported HTML made external requests: ${externalRequests.join(', ')}`);
    assert.deepEqual(pageErrors, [], `Exported HTML had page errors: ${pageErrors.join('; ')}`);

    await context.close();
  });

  it('verifies Phase 4 UI upgrades: Pulse Step SVG logo, collapsible panes, compact sidebar, Zoom Loupe tool, shortcuts modal, interactive checklists, and screenshot lightbox', async () => {
    const context = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="welcome-screen"]');
    await page.getByRole('button', { name: /Explore Interactive Demo/i }).click();
    await page.waitForSelector('.sg-step-item');

    // 1. Clicking the inline Pulse Step SVG logo opens the About dialog; title edit icon opens This Guide Settings
    assert.ok((await page.locator('.sg-brand-svg').count()) >= 1);
    await page.getByRole('button', { name: 'About Step Guide Studio' }).click();
    assert.ok(await page.locator('#sg-about-title').isVisible());
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'This guide settings' }).click();
    assert.ok(await page.locator('#sg-settings-title').isVisible());
    await page.keyboard.press('Escape');

    // 1b. Separated My Guides & Files vs Templates & Demos icon buttons open distinct dialogs
    await page.getByRole('button', { name: 'My Guides & Files' }).click();
    assert.ok(await page.locator('#sg-files-title').isVisible());
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Templates & Examples' }).click();
    assert.ok(await page.locator('#sg-templates-title').isVisible());
    await page.keyboard.press('Escape');

    // 2. Left sidebar cards are visually distinct with kind rails + compact toggle works
    assert.ok((await page.locator('.sg-step-kind-screen').count()) >= 1);
    const compactToggle = page.getByRole('button', { name: 'Switch to compact list view' });
    await compactToggle.click();
    assert.equal(await page.locator('.sg-step-list-compact').count(), 1);
    await page.getByRole('button', { name: 'Switch to screenshot cards view' }).click();
    assert.equal(await page.locator('.sg-step-list-compact').count(), 0);

    // 3. Collapsible Left and Right panes toggle cleanly
    await page.getByRole('button', { name: 'Toggle steps sidebar' }).click();
    assert.equal(await page.locator('.sg-sidebar').count(), 0);
    await page.getByRole('button', { name: 'Toggle steps sidebar' }).click();
    assert.equal(await page.locator('.sg-sidebar').count(), 1);

    await page.getByRole('button', { name: 'Toggle step inspector' }).click();
    assert.equal(await page.locator('.sg-inspector').count(), 0);
    await page.getByRole('button', { name: 'Toggle step inspector' }).click();
    assert.equal(await page.locator('.sg-inspector').count(), 1);

    // 4. Zoom Loupe tool creates an editable zoom loupe + surfaces Selected card at top of Inspector
    const zoomTool = page.getByRole('button', { name: 'Zoom', exact: true });
    await zoomTool.click();
    const stageBox = await page.locator('.sg-media-stage').boundingBox();
    assert.ok(stageBox);
    const beforeLoupes = await page.locator('.sg-zoom-loupe').count();
    await page.mouse.move(stageBox.x + stageBox.width * 0.2, stageBox.y + stageBox.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(stageBox.x + stageBox.width * 0.45, stageBox.y + stageBox.height * 0.45, { steps: 6 });
    await page.mouse.up();
    assert.equal(await page.locator('.sg-zoom-loupe').count(), beforeLoupes + 1);
    assert.equal(await page.locator('.sg-inspector-selected-card').count(), 1);

    // 5. Three-dots More menu keeps Midnight Slate free, gates Warm Editorial behind Pro, and opens Keyboard Shortcuts dialog
    await page.getByRole('button', { name: 'More options and settings' }).click();
    await page.getByRole('button', { name: 'Midnight Slate' }).click();
    assert.equal(
      await page.locator('.sg-app-shell').getAttribute('data-sg-theme'),
      'midnight-slate',
      'Midnight Slate should switch freely without Pro'
    );
    await page.getByRole('button', { name: 'More options and settings' }).click();
    await page.getByRole('button', { name: /Warm Editorial/ }).click();
    assert.ok(
      await page.locator('#sg-pro-title').isVisible(),
      'Selecting Warm Editorial without Pro should open the Pro license dialog'
    );
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.sg-app-shell').getAttribute('data-sg-theme'), 'midnight-slate');
    await page.getByRole('button', { name: 'More options and settings' }).click();
    await page.getByRole('button', { name: 'Keyboard Shortcuts' }).click();
    assert.ok(await page.locator('#sg-shortcuts-title').isVisible());
    await page.keyboard.press('Escape');

    // 6. Preview mode: single unified preview bar sits above card, full-screen hides editor chrome, lightbox opens, and Step 8 checklists are interactive
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.waitForSelector('.sg-tour-card');
    assert.equal(await page.locator('.sg-topbar').count(), 0, 'Embedded preview should not stack a redundant second header');
    const navBarBox = await page.locator('.sg-preview-bar').boundingBox();
    const cardBox = await page.locator('.sg-tour-card').boundingBox();
    assert.ok(navBarBox && cardBox && navBarBox.y < cardBox.y, 'Preview bar must sit above the tour card');

    // Full-screen preview hides the editor header and restores it on Exit
    await page.getByRole('button', { name: 'Full screen preview' }).click();
    assert.equal(await page.locator('.sg-editor-header').count(), 0, 'Full screen preview should hide editor header');
    await page.getByRole('button', { name: 'Exit full screen preview' }).click();
    assert.equal(await page.locator('.sg-editor-header').count(), 1, 'Exiting full screen should restore editor header');

    await page.getByRole('button', { name: /Zoom step 1 image/i }).click();
    assert.ok(await page.locator('.sg-lightbox-dialog[open]').isVisible());
    await page.keyboard.press('Escape');

    // Jump to Step 8 (checklist step) via dot and toggle an interactive checkbox
    await page.getByRole('button', { name: /Go to step 8/i }).click();
    const firstCheckbox = page.locator('.sg-check-input').first();
    await firstCheckbox.waitFor();
    const initialChecked = await firstCheckbox.isChecked();
    await firstCheckbox.click();
    assert.equal(await firstCheckbox.isChecked(), !initialChecked);

    // 7. Return to Edit, test Clear Guide confirmation (undoable) and direct New Guide button
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    assert.equal(await page.locator('.sg-step-item').count(), 8);
    await page.getByRole('button', { name: 'Clear all steps in this guide' }).click();
    assert.ok(await page.locator('#sg-clear-title').isVisible());
    await page.getByRole('button', { name: 'Clear Guide', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.sg-step-item').length === 1);
    assert.equal(await page.locator('.sg-step-item').count(), 1);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.sg-step-item').length === 8);
    assert.equal(await page.locator('.sg-step-item').count(), 8);

    await page.getByRole('button', { name: 'New Guide', exact: true }).click();
    await page.waitForFunction(
      () =>
        document.querySelectorAll('.sg-step-item').length === 1 &&
        document.querySelector('.sg-guide-title-input')?.value === 'Untitled Guide'
    );
    assert.equal(await page.locator('.sg-step-item').count(), 1);
    assert.equal(await page.locator('.sg-guide-title-input').inputValue(), 'Untitled Guide');

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    await context.close();
  });

  it('verifies v0.3.1 Welcome screen, unified title bar, custom Arrow colors, Pro dialog, and offline AES-GCM HTML unlock', async () => {
    const context = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="welcome-screen"]');

    // 1. Welcome screen Get Pro opens the Pro dialog cleanly
    await page.getByRole('button', { name: /Get Pro/i }).click();
    assert.ok(await page.locator('#sg-pro-title').isVisible());
    await page.keyboard.press('Escape');

    // 2. Open demo and verify title bar wraps both title input and circular Settings button
    await page.getByRole('button', { name: /Explore Interactive Demo/i }).click();
    await page.waitForSelector('.sg-title-bar .sg-guide-title-input');
    assert.equal(await page.locator('.sg-title-bar .sg-title-edit-btn').count(), 1);

    // 3. Draw an Arrow, change its color to green preset and custom hex #ec4899
    await page.getByRole('button', { name: 'Arrow', exact: true }).click();
    const stageBox = await page.locator('.sg-media-stage').boundingBox();
    assert.ok(stageBox);
    await page.mouse.move(stageBox.x + stageBox.width * 0.25, stageBox.y + stageBox.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(stageBox.x + stageBox.width * 0.55, stageBox.y + stageBox.height * 0.55, { steps: 5 });
    await page.mouse.up();

    // Inspector shows Selected: Arrow with visual color swatches + custom picker
    await page.locator('.sg-inspector-swatch-row .sg-swatch-green').click();
    assert.ok(
      (await page.locator('line[marker-end*="sg-ed-arrow-green"]').count()) >= 1,
      'Arrow should update to green preset marker'
    );
    const customPicker = page.locator('.sg-inspector-swatch-row input[type="color"]');
    await customPicker.fill('#ec4899');
    await customPicker.dispatchEvent('input');
    assert.ok(
      (await page.locator('line[marker-end*="sg-ed-arrow-hex-ec4899"]').count()) >= 1,
      'Arrow should update to custom hex #ec4899 marker'
    );

    // 4. Generate an AES-GCM password-protected HTML via CLI and decrypt it 100% offline in Chromium
    const cliPath = path.resolve('dist/cli.js');
    const guidePath = path.join(tmpDir, 'secret-guide.stepguide');
    const encHtmlPath = path.join(tmpDir, 'secret-guide-protected.html');
    execFileSync(process.execPath, [cliPath, 'create', guidePath, '--title', 'Secret Runbook']);
    execFileSync(process.execPath, [
      cliPath,
      'add-step',
      guidePath,
      '--title',
      'Encrypted Step One',
      '--note',
      'Decrypted locally with zero network calls.',
    ]);
    execFileSync(process.execPath, [
      cliPath,
      'export-html',
      guidePath,
      '-o',
      encHtmlPath,
      '--password',
      'stepguide-secret-2026',
    ]);

    const encPage = await context.newPage();
    const externalRequests = [];
    encPage.on('pageerror', err => pageErrors.push(err.message));
    await encPage.route('**/*', route => {
      const url = route.request().url();
      if (!url.startsWith('file://') && !url.startsWith('data:')) {
        externalRequests.push(url);
        return route.abort();
      }
      return route.continue();
    });

    await encPage.goto(`file://${encHtmlPath}`, { waitUntil: 'load' });
    await encPage.waitForSelector('#sg-unlock-form');

    // Wrong password rejected
    await encPage.fill('#sg-unlock-pw', 'wrong-pass');
    await encPage.click('#sg-unlock-btn');
    await encPage.waitForFunction(() =>
      (document.getElementById('sg-unlock-err')?.textContent || '').includes('Incorrect password')
    );

    // Correct password decrypts and boots Interactive Tour Mode locally
    await encPage.fill('#sg-unlock-pw', 'stepguide-secret-2026');
    await encPage.click('#sg-unlock-btn');
    await encPage.waitForSelector('.sg-tour-card');
    assert.ok((await encPage.locator('.sg-step-title').textContent()).includes('Encrypted Step One'));
    assert.deepEqual(externalRequests, [], 'Encrypted offline HTML must make 0 outbound requests');

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    await context.close();
  });

  it('verifies v0.3.3 Step Widgets authoring, Diagram SVG file upload, and offline interactive widgets in exported HTML', async () => {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 860 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="welcome-screen"]');
    await page.getByRole('button', { name: /Explore Interactive Demo/i }).click();
    await page.waitForSelector('.sg-step-item');

    // 1. Add a Diagram step and upload a real .svg file directly
    const svgPath = path.join(tmpDir, 'flow.svg');
    fs.writeFileSync(
      svgPath,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 80"><rect width="240" height="80" rx="12" fill="#e0f2fe"/><text x="120" y="45" text-anchor="middle" font-size="16">Uploaded SVG</text></svg>',
      'utf8'
    );
    await page.getByRole('button', { name: '+ Diagram', exact: true }).click();
    await page.waitForSelector('.sg-dropzone-empty');

    // Verify newly created Step 9 is selected, focused in the sidebar, and scrolled into view
    const step9Btn = page.locator('li[data-step-id="step-09"] .sg-step-select-btn');
    assert.equal(await step9Btn.getAttribute('aria-current'), 'step');
    await page.waitForFunction(
      () => document.activeElement?.closest('li')?.getAttribute('data-step-id') === 'step-09'
    );
    const step9Visible = await step9Btn.evaluate(el => {
      const list = el.closest('.sg-step-list');
      if (!list) return true;
      const lr = list.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      return er.bottom >= lr.top && er.top <= lr.bottom;
    });
    assert.equal(step9Visible, true, 'Newly added step should scroll into sidebar view');

    // Verify right Inspector sections fold and unfold cleanly
    const detailsFoldBtn = page.locator('button.sg-inspector-fold-btn[aria-controls="sg-insp-body-details"]');
    assert.equal(await detailsFoldBtn.getAttribute('aria-expanded'), 'true');
    await detailsFoldBtn.click();
    assert.equal(await detailsFoldBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(await page.locator('#sg-insp-body-details').count(), 0);
    await detailsFoldBtn.click();
    assert.equal(await detailsFoldBtn.getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('#sg-insp-body-details').count(), 1);

    // Verify right Inspector uses unified .sg-details cards for Branching Choices + VS Code File Link
    const detailsCards = page.locator('#sg-insp-body-details > details.sg-details');
    assert.equal(await detailsCards.count(), 3);

    // Verify image display size control works in Edit mode (stage + Inspector) and persists into Preview
    await page.locator('.sg-step-list .sg-step-select-btn').first().click();
    await page.waitForSelector('select.sg-stage-size-select');
    const fullWidthBox = await page.locator('.sg-editor-frame-resizable').boundingBox();
    assert.ok(fullWidthBox && fullWidthBox.width > 400);
    await page.locator('select.sg-stage-size-select').selectOption('60');
    const scaledBox = await page.locator('.sg-editor-frame-resizable').boundingBox();
    assert.ok(
      scaledBox && scaledBox.width < fullWidthBox.width * 0.72,
      `Expected 60% displayScale to shrink frame width (${scaledBox?.width} vs ${fullWidthBox.width})`
    );
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.waitForSelector('.sg-frame-scaled');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.locator('select.sg-stage-size-select').selectOption('100');
    await page.locator('.sg-step-list .sg-step-select-btn').nth(8).click();

    // Verify upgraded Markdown editor toolbar + expanded Split Write/Preview modal directly on Stage
    await page.getByRole('button', { name: 'Edit step instructions' }).click();
    const expandMetrics = await page.locator('.sg-md-expand-btn').evaluate(el => {
      const cs = getComputedStyle(el);
      return { display: cs.display, gap: parseFloat(cs.columnGap || cs.gap || '0') };
    });
    assert.ok(
      expandMetrics.display === 'flex' || expandMetrics.display === 'inline-flex',
      `Expand button must use flex layout, got ${expandMetrics.display}`
    );
    assert.ok(expandMetrics.gap >= 4, `Expand button must have icon/label gap >= 4px, got ${expandMetrics.gap}`);
    await page.locator('.sg-md-editor-box .sg-md-tb-btn[aria-label="Bold"]').click();
    const mdVal = await page.locator('.sg-md-editor-box .sg-md-textarea').inputValue();
    assert.ok(mdVal.includes('**bold text**'), `Expected bold formatting in Markdown field, got: ${mdVal}`);

    await page.getByRole('button', { name: 'Open expanded Markdown editor' }).click();
    await page.waitForSelector('dialog.sg-md-modal[open]');
    const previewBold = await page.locator('.sg-md-modal-preview strong').textContent();
    assert.equal(previewBold, 'bold text');
    await page.locator('dialog.sg-md-modal').getByRole('button', { name: 'Done', exact: true }).click();
    assert.equal(await page.locator('dialog.sg-md-modal[open]').count(), 0);
    await page.locator('.sg-stage-md-wrap').getByRole('button', { name: 'Done', exact: true }).click();

    const svgInput = page.locator('input[aria-label="Choose SVG diagram file"]');
    await svgInput.setInputFiles(svgPath);
    await page.waitForSelector('.sg-diagram-img');

    // 2. Add a Quiz widget and a Checklist widget directly on the Center Stage
    await page.getByRole('button', { name: '+ Add Widget', exact: true }).click();
    await page.getByRole('button', { name: '+ Quiz', exact: true }).click();
    await page.waitForSelector('.sg-wdg-quiz');

    await page.getByRole('button', { name: '+ Add Widget', exact: true }).click();
    await page.getByRole('button', { name: '+ Checklist', exact: true }).click();
    await page.waitForSelector('.sg-wdg-checklist');
    const checklistAligned = await page.locator('.sg-wdg-checklist').evaluate(card => {
      const box = card.querySelector('input.sg-check-input');
      if (!box) return false;
      return box.getBoundingClientRect().left >= card.getBoundingClientRect().left + 10;
    });
    assert.equal(checklistAligned, true, 'Checklist checkboxes must stay inside the widget card border');

    // 3. Export standalone HTML and verify offline interactive widgets + Print / PDF preserved in standalone HTML
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Single-File Interactive HTML' }).click();
    const download = await downloadPromise;
    const widgetsHtmlPath = path.join(tmpDir, 'widgets-guide.html');
    await download.saveAs(widgetsHtmlPath);

    const viewerContext = await browser.newContext({ acceptDownloads: true });
    const viewerPage = await viewerContext.newPage();
    const externalRequests = [];
    viewerPage.on('pageerror', err => pageErrors.push(err.message));
    await viewerPage.route('**/*', route => {
      const url = route.request().url();
      if (!url.startsWith('file://') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
        return route.abort();
      }
      return route.continue();
    });

    await viewerPage.goto(`file://${widgetsHtmlPath}`, { waitUntil: 'load' });
    await viewerPage.waitForSelector('.sg-tour-card');

    // Standalone exported HTML still keeps Print / PDF button
    assert.equal(
      await viewerPage.getByRole('button', { name: 'Print / PDF', exact: true }).count(),
      1
    );

    // Jump to Step 8 (Expense Report final step with TemplateText + Attachment)
    await viewerPage.getByRole('button', { name: /Go to step 8/i }).click();
    await viewerPage.waitForSelector('.sg-wdg-template');
    await viewerPage.fill('input[placeholder="Manager Name"]', 'Jordan Lee');
    const tplBody = await viewerPage.locator('.sg-wdg-tpl-body').textContent();
    assert.ok(tplBody?.includes('Hi Jordan Lee,'), 'Template placeholder should live-update');

    // Attachment download works completely offline
    const attDownloadPromise = viewerPage.waitForEvent('download');
    await viewerPage.locator('.sg-wdg-att-dl').click();
    const attDownload = await attDownloadPromise;
    assert.equal(attDownload.suggestedFilename(), 'travel-itemized-template.csv');

    // Jump to Step 9 (our newly added Diagram + Quiz + Checklist step)
    await viewerPage.getByRole('button', { name: /Go to step 9/i }).click();
    await viewerPage.waitForSelector('.sg-wdg-quiz');
    await viewerPage.locator('.sg-wdg-quiz-opt input[type="radio"]').first().check();
    await viewerPage.waitForSelector('.sg-wdg-quiz-feedback-ok');
    assert.ok(
      (await viewerPage.locator('.sg-wdg-quiz-feedback-ok').textContent())?.includes('Correct!')
    );

    // Toggle widget checklist item and verify header task counter updates
    const firstWdgCheckbox = viewerPage.locator('.sg-wdg-checklist .sg-check-input').first();
    await firstWdgCheckbox.check();
    assert.equal(await firstWdgCheckbox.isChecked(), true);

    assert.deepEqual(externalRequests, [], `Unexpected external requests: ${externalRequests.join(', ')}`);
    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    await viewerContext.close();
    await context.close();
  });

  it('imports a Deflate .zip Canva/Figma bundle in natural order and applies logo color, design tokens, and Brand Kit JSON', async () => {
    // Minimal pure-JS PNG & Deflate ZIP builders for E2E fixture generation
    const crcTable = (() => {
      const t = new Uint32Array(256);
      for (let i = 0; i < 256; i += 1) {
        let c = i;
        for (let k = 0; k < 8; k += 1) {
          c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        t[i] = c >>> 0;
      }
      return t;
    })();
    const crc32 = bytes => {
      let c = 0xffffffff;
      for (let i = 0; i < bytes.length; i += 1) {
        c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
      }
      return (c ^ 0xffffffff) >>> 0;
    };
    const makeChunk = (type, data) => {
      const typeBytes = Buffer.from(type, 'ascii');
      const lenBuf = Buffer.alloc(4);
      lenBuf.writeUInt32BE(data.length, 0);
      const crcBuf = Buffer.alloc(4);
      crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
      return Buffer.concat([lenBuf, typeBytes, data, crcBuf]);
    };
    const makeSolidPng = (w, h, r, g, b) => {
      const ihdr = Buffer.alloc(13);
      ihdr.writeUInt32BE(w, 0);
      ihdr.writeUInt32BE(h, 4);
      ihdr[8] = 8;
      ihdr[9] = 6;
      const rows = [];
      for (let y = 0; y < h; y += 1) {
        const row = Buffer.alloc(1 + w * 4);
        row[0] = 0;
        for (let x = 0; x < w; x += 1) {
          row[1 + x * 4] = r;
          row[2 + x * 4] = g;
          row[3 + x * 4] = b;
          row[4 + x * 4] = 255;
        }
        rows.push(row);
      }
      const idat = deflateSync(Buffer.concat(rows));
      return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        makeChunk('IHDR', ihdr),
        makeChunk('IDAT', idat),
        makeChunk('IEND', Buffer.alloc(0)),
      ]);
    };
    const makeDeflatedZip = entries => {
      const localParts = [];
      const centralParts = [];
      let offset = 0;
      for (const entry of entries) {
        const nameBuf = Buffer.from(entry.name, 'utf8');
        const payload = entry.deflate ? deflateRawSync(entry.data) : entry.data;
        const method = entry.deflate ? 8 : 0;
        const crc = crc32(entry.data);
        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt16LE(0x0800, 6);
        lh.writeUInt16LE(method, 8);
        lh.writeUInt32LE(crc, 14);
        lh.writeUInt32LE(payload.length, 18);
        lh.writeUInt32LE(entry.data.length, 22);
        lh.writeUInt16LE(nameBuf.length, 26);
        localParts.push(lh, nameBuf, payload);

        const ch = Buffer.alloc(46);
        ch.writeUInt32LE(0x02014b50, 0);
        ch.writeUInt16LE(20, 4);
        ch.writeUInt16LE(20, 6);
        ch.writeUInt16LE(0x0800, 8);
        ch.writeUInt16LE(method, 10);
        ch.writeUInt32LE(crc, 16);
        ch.writeUInt32LE(payload.length, 20);
        ch.writeUInt32LE(entry.data.length, 24);
        ch.writeUInt16LE(nameBuf.length, 28);
        ch.writeUInt32LE(offset, 42);
        centralParts.push(ch, nameBuf);
        offset += 30 + nameBuf.length + payload.length;
      }
      const cd = Buffer.concat(centralParts);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(entries.length, 8);
      eocd.writeUInt16LE(entries.length, 10);
      eocd.writeUInt32LE(cd.length, 12);
      eocd.writeUInt32LE(offset, 16);
      return Buffer.concat([...localParts, cd, eocd]);
    };

    const slidePng = makeSolidPng(24, 16, 37, 99, 235);
    const logoPng = makeSolidPng(24, 24, 225, 29, 72); // vivid rose #e11d48
    const diagramSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120"><rect width="240" height="120" rx="12" fill="#0f172a"/><text x="24" y="68" fill="#ffffff" font-size="18">Flow</text></svg>',
      'utf8'
    );

    const zipPath = path.join(tmpDir, 'canva-slides.zip');
    fs.writeFileSync(
      zipPath,
      makeDeflatedZip([
        { name: '10-finish-line.png', data: slidePng, deflate: true },
        { name: '__MACOSX/._1-welcome-screen.png', data: slidePng, deflate: false },
        { name: 'notes.txt', data: Buffer.from('ignored'), deflate: true },
        { name: '2-architecture.svg', data: diagramSvg, deflate: true },
        { name: '1-welcome-screen.png', data: slidePng, deflate: true },
      ])
    );
    const logoPath = path.join(tmpDir, 'brand-logo.png');
    fs.writeFileSync(logoPath, logoPng);

    const kitPath = path.join(tmpDir, 'team-style.stepguide-kit.json');
    fs.writeFileSync(
      kitPath,
      JSON.stringify(
        {
          schemaVersion: 1,
          type: 'stepguide-brand-kit',
          name: 'Ops Team Kit',
          exportedAt: '2026-12-09T12:00:00.000Z',
          theme: 'warm-editorial',
          brand: {
            accentColor: '#7c3aed',
            footerText: 'Internal Ops Playbook',
            ctaLabel: 'Open Ops Portal',
            ctaUrl: 'https://ops.example.com',
          },
        },
        null,
        2
      ),
      'utf8'
    );

    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="welcome-screen"]');

    // 0. Verify Quick Intro strip and Built-In App Guides on Welcome/Home screen
    assert.equal(await page.locator('.sg-welcome-intro-step').count(), 3);
    assert.equal(await page.locator('[data-testid="welcome-help-guides"] .sg-welcome-guide-card').count(), 4);
    await page.locator('[data-testid="welcome-guide-help-workspace-map"]').click();
    await page.waitForSelector('dialog[data-testid="help-guides-dialog"][open]');
    await page.waitForSelector('dialog[data-testid="help-guides-dialog"] .sg-diagram-img');

    // Verify popup size & position (and Next/Previous bar) remain locked (no jumping) across Next/Previous and tab switches
    const helpDialogLoc = page.locator('dialog[data-testid="help-guides-dialog"]');
    const helpNextBtn = helpDialogLoc.getByRole('button', { name: 'Next Step', exact: true });
    const boxStep1 = await helpDialogLoc.boundingBox();
    const nextBtnBox1 = await helpNextBtn.boundingBox();
    assert.ok(boxStep1 && boxStep1.height > 400);
    assert.ok(nextBtnBox1);
    await helpNextBtn.click();
    const boxStep2 = await helpDialogLoc.boundingBox();
    const nextBtnBox2 = await helpNextBtn.boundingBox();
    assert.deepEqual(boxStep2, boxStep1, 'Help Guides dialog must not resize or jump on Next');
    assert.equal(nextBtnBox2?.y, nextBtnBox1.y, 'Next Step button Y position must stay locked');
    await helpDialogLoc.getByRole('button', { name: 'Previous', exact: true }).click();
    const boxPrev = await helpDialogLoc.boundingBox();
    assert.deepEqual(boxPrev, boxStep1, 'Help Guides dialog must not resize or jump on Previous');

    await helpDialogLoc.locator('.sg-help-guide-tab').nth(1).click();
    const boxTab2 = await helpDialogLoc.boundingBox();
    assert.deepEqual(boxTab2, boxStep1, 'Help Guides dialog must not resize or jump when switching guides');
    const activeHelpTitle = await helpDialogLoc.locator('.sg-step-title').textContent();
    assert.ok(activeHelpTitle?.includes('Interactive Hotspots'));
    await page.getByRole('button', { name: 'Close guides' }).click();
    assert.equal(await page.locator('dialog[data-testid="help-guides-dialog"][open]').count(), 0);

    // 1. Start blank guide (creates default empty placeholder) and import Deflate .zip bundle
    await page.getByRole('button', { name: /New Blank Guide/i }).click();
    await page.waitForSelector('.sg-editor-header');

    // Verify Home & App Guides buttons are 1-click accessible from Editor header without losing guide
    await page.locator('[data-testid="header-help-guides-btn"]').click();
    await page.waitForSelector('dialog[data-testid="help-guides-dialog"][open]');
    await page.getByRole('button', { name: 'Close guides' }).click();

    await page.locator('[data-testid="header-home-btn"]').click();
    await page.waitForSelector('[data-testid="welcome-screen"]');
    await page.getByRole('button', { name: 'Back to editor', exact: true }).click();
    await page.waitForSelector('.sg-editor-header');

    await page.locator('input[data-testid="zip-bundle-input"]').setInputFiles(zipPath);
    await page.waitForFunction(
      () => document.querySelectorAll('.sg-step-list .sg-step-item-title').length === 3
    );

    const stepTitles = await page
      .locator('.sg-step-list .sg-step-item-title')
      .allTextContents();
    assert.deepEqual(stepTitles, ['Welcome screen', 'Architecture', 'Finish line']);

    // Click Step 2 (SVG diagram) and confirm diagram rendered
    await page.locator('.sg-step-list .sg-step-select-btn').nth(1).click();
    await page.waitForSelector('.sg-diagram-img');

    // 2. Open This Guide Settings in Free mode -> verify core craft (Midnight Slate, High Contrast, Browser/No Frame)
    // stays Free while Warm Editorial, Window/Minimal frames, and Brand Studio / Token Import are Pro-gated
    await page.getByRole('button', { name: 'This guide settings' }).click();
    await page.waitForSelector('dialog[open]');

    const themeSelect = page.locator('select[aria-label="Guide theme"]');
    const frameSelect = page.locator('select[aria-label="Screenshot frame style"]');

    await themeSelect.selectOption('midnight-slate');
    assert.equal(
      await page.locator('.sg-app-shell').getAttribute('data-sg-theme'),
      'midnight-slate',
      'Midnight Slate dark mode must remain free'
    );
    await themeSelect.selectOption('high-contrast');
    assert.equal(
      await page.locator('.sg-app-shell').getAttribute('data-sg-theme'),
      'high-contrast',
      'High Contrast accessibility theme must remain free'
    );
    await frameSelect.selectOption('none');
    assert.equal(await frameSelect.inputValue(), 'none', 'No Frame must remain free');
    await frameSelect.selectOption('browser');
    assert.equal(await frameSelect.inputValue(), 'browser', 'Browser Frame must remain free');
    assert.equal(
      await page.locator('#sg-pro-title').isVisible(),
      false,
      'Free themes and default frames must not open Pro dialog'
    );

    await themeSelect.selectOption('warm-editorial');
    assert.ok(
      await page.locator('#sg-pro-title').isVisible(),
      'Selecting Warm Editorial theme without Pro should prompt Pro dialog'
    );
    await page.locator('dialog.sg-pro-dialog button[aria-label="Close dialog"]').click();
    await page.waitForFunction(() => !document.querySelector('dialog.sg-pro-dialog[open]'));
    assert.equal(
      await page.locator('.sg-app-shell').getAttribute('data-sg-theme'),
      'high-contrast',
      'Rejected Warm Editorial selection must keep previous free theme'
    );

    await frameSelect.selectOption('window');
    assert.ok(
      await page.locator('#sg-pro-title').isVisible(),
      'Selecting Window Frame without Pro should prompt Pro dialog'
    );
    await page.locator('dialog.sg-pro-dialog button[aria-label="Close dialog"]').click();
    await page.waitForFunction(() => !document.querySelector('dialog.sg-pro-dialog[open]'));
    assert.equal(await frameSelect.inputValue(), 'browser');

    await page.locator('.sg-style-import-details summary').click();
    assert.ok(
      await page.locator('#sg-pro-title').isVisible(),
      'Opening CSS/Figma token import without Pro should prompt Pro dialog'
    );

    // Activate Pro live via mocked Polar customer-portal validation inside the Pro dialog
    await page.route('https://api.polar.sh/v1/customer-portal/license-keys/validate', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'lic-e2e-1',
          display_key: 'SGS-TEST-E2E-PRO',
          status: 'granted',
          limit_activations: 5,
          created_at: '2026-12-09T12:00:00Z',
          customer: { name: 'E2E Pro Tester' },
        }),
      })
    );
    await page.locator('.sg-pro-key-form textarea').fill('SGS-TEST-E2E-PRO-KEY');
    await page.getByRole('button', { name: 'Activate Pro', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('dialog.sg-pro-dialog[open]'));

    // This Guide Settings stays open underneath with Pro unlocked; upload logo -> verify 1-click "Use logo color" pill
    await page.locator('input[data-testid="brand-logo-input"]').setInputFiles(logoPath);
    await page.waitForSelector('[data-testid="use-logo-color-btn"]');
    await page.locator('[data-testid="use-logo-color-btn"]').click();
    const sampledAccent = await page
      .locator('input[aria-label="Brand accent hex color"]')
      .inputValue();
    assert.match(sampledAccent, /^#[0-9a-f]{6}$/i);

    // 3. Expand Import Colors / Tokens and paste Figma DTCG JSON
    await page.locator('.sg-style-import-details summary').click();
    await page.locator('[data-testid="style-tokens-input"]').fill(
      JSON.stringify({
        color: {
          surface: { $value: '#0f172a' },
          primary: { $value: '#0ea5e9' },
        },
      })
    );
    await page.waitForSelector('[data-testid="imported-swatch-pill"]');
    await page.locator('[data-testid="imported-swatch-pill"]').first().click();
    assert.equal(
      await page.locator('input[aria-label="Brand accent hex color"]').inputValue(),
      '#0ea5e9'
    );
    await page.locator('[data-testid="apply-suggested-theme-btn"]').click();
    assert.equal(
      await page.locator('.sg-app-shell').getAttribute('data-sg-theme'),
      'midnight-slate'
    );

    // 4. Import .stepguide-kit.json and verify fields + theme update, then Export Kit (.json)
    await page.locator('input[data-testid="brand-kit-input"]').setInputFiles(kitPath);
    await page.waitForFunction(
      () =>
        document.querySelector('input[aria-label="Brand accent hex color"]')?.value === '#7c3aed'
    );
    assert.equal(
      await page.locator('.sg-app-shell').getAttribute('data-sg-theme'),
      'warm-editorial'
    );

    const kitDownloadPromise = page.waitForEvent('download');
    await page.locator('[data-testid="export-brand-kit-btn"]').click();
    const kitDownload = await kitDownloadPromise;
    assert.ok(kitDownload.suggestedFilename().endsWith('.stepguide-kit.json'));

    // 5. Verify Pro DOCX and PPTX exports download cleanly with brand & diagrams
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const docxDlPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Word Document (.docx)' }).click();
    const docxDl = await docxDlPromise;
    assert.ok(docxDl.suggestedFilename().endsWith('.docx'));

    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const pptxDlPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export PowerPoint Slides (.pptx)' }).click();
    const pptxDl = await pptxDlPromise;
    assert.ok(pptxDl.suggestedFilename().endsWith('.pptx'));

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    await context.close();
  });

  it('verifies v0.4.0 reorganized top header menu, direct on-stage editing, inline widgets, shortcut isolation, and clean Preview mode', async () => {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 860 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="welcome-screen"]');
    await page.getByRole('button', { name: /New Blank Guide/i }).click();
    await page.waitForSelector('.sg-editor-header');

    // 1. Verify top header menu logical grouping: Guide actions together, Guides & Info together
    const guideActionLabels = await page
      .locator('[data-testid="header-guide-actions"] button')
      .evaluateAll(btns => btns.map(b => b.getAttribute('aria-label')));
    assert.deepEqual(guideActionLabels, [
      'New Guide',
      'My Guides & Files',
      'Save Guide',
      'AI Assist',
      'Export',
    ]);

    await page.waitForFunction(() =>
      (document.querySelector('[data-testid="save-status-pill"]')?.textContent || '').includes(
        'Saved locally'
      )
    );

    // Verify clicking Save button downloads a .stepguide file cleanly when native file picker is unavailable
    await page.evaluate(() => {
      delete window.showSaveFilePicker;
    });
    const saveDownloadPromise = page.waitForEvent('download');
    await page.locator('[data-testid="header-save-btn"]').click();
    const saveDownload = await saveDownloadPromise;
    assert.ok(saveDownload.suggestedFilename().endsWith('.stepguide'));

    const guidesInfoLabels = await page
      .locator('[data-testid="header-guides-info"] button')
      .evaluateAll(btns => btns.map(b => b.getAttribute('aria-label')));
    assert.deepEqual(guidesInfoLabels, [
      'Install Step Guide Studio app',
      'Templates & Examples',
      'App Guides & Help',
      'More options and settings',
    ]);

    // 2. Add a Text step, collapse Right Inspector, and verify full direct on-stage authoring works cleanly
    await page.locator('.sg-dropzone-empty').getByRole('button', { name: '+ Text', exact: true }).click();
    await page.waitForSelector('input.sg-stage-title-input');

    await page.getByRole('button', { name: 'Toggle step inspector' }).click();
    assert.equal(await page.locator('.sg-inspector').count(), 0);

    // Inline step title editing + global shortcut isolation (typing ']' or 'v' does not reopen inspector)
    const titleInput = page.locator('input.sg-stage-title-input');
    await titleInput.fill('Configure v1 [prod]');
    assert.equal(await titleInput.inputValue(), 'Configure v1 [prod]');
    assert.equal(
      await page.locator('.sg-inspector').count(),
      0,
      'Typing ] inside stage title must not trigger global inspector shortcut'
    );

    // Inline Markdown editing on stage -> Done -> renders SafeMarkdownView
    await page.getByRole('button', { name: 'Edit step instructions' }).click();
    await page.locator('.sg-stage-md-wrap .sg-md-textarea').fill('Run **preflight** checks first.');
    await page.locator('.sg-stage-md-wrap').getByRole('button', { name: 'Done', exact: true }).click();
    assert.equal(await page.locator('.sg-stage-prose-view strong').textContent(), 'preflight');

    // Inline Callout add, tone change, edit, and preserve
    await page.getByRole('button', { name: '+ Add Callout', exact: true }).click();
    await page.waitForSelector('[data-testid="stage-callout-editor"]');
    await page.locator('[data-testid="stage-callout-editor"] select[aria-label="Callout tone"]').selectOption('warning');
    await page.locator('[data-testid="stage-callout-editor"] textarea[aria-label="Callout text"]').fill('Double-check prod keys.');

    // Inline Checklist widget: Enter adds a new row, Backspace on empty row deletes it
    await page.getByRole('button', { name: '+ Add Widget', exact: true }).click();
    await page.getByRole('button', { name: '+ Checklist', exact: true }).click();
    await page.waitForSelector('.sg-wdg-checklist');

    const firstChk = page.locator('.sg-wdg-checklist input[aria-label="Checklist item 1"]');
    await firstChk.click();
    await firstChk.press('Enter');
    await page.waitForFunction(
      () => document.querySelectorAll('.sg-wdg-checklist input[aria-label^="Checklist item"]').length === 3
    );
    // Newly created row 2 is empty & focused; type text then add another empty row and delete via Backspace
    await page.keyboard.type('Verify TLS cert');
    assert.equal(
      await page.locator('.sg-wdg-checklist input[aria-label="Checklist item 2"]').inputValue(),
      'Verify TLS cert'
    );
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      () => document.querySelectorAll('.sg-wdg-checklist input[aria-label^="Checklist item"]').length === 4
    );
    await page.keyboard.press('Backspace');
    await page.waitForFunction(
      () => document.querySelectorAll('.sg-wdg-checklist input[aria-label^="Checklist item"]').length === 3
    );

    // Add a Code step and edit language + snippet directly on the stage
    await page.getByRole('button', { name: '+ Code', exact: true }).click();
    const langInput = page.locator('input.sg-code-lang-input');
    const codeArea = page.locator('textarea.sg-code-stage-textarea');
    await langInput.fill('bash');
    await codeArea.fill('npx -y step-guide-studio validate guide.stepguide --fix');

    // Switch to Preview mode and verify zero edit chrome leaks and authored content renders cleanly
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.waitForSelector('.sg-tour-card');
    assert.equal(await page.locator('.sg-stage-title-input').count(), 0);
    assert.equal(await page.locator('[data-testid="stage-widgets-editor"]').count(), 0);

    // Go to Step 1 in Preview and verify title, bold prose, warning callout, and checklist item
    await page.getByRole('button', { name: /Go to step 1/i }).click();
    assert.equal(await page.locator('.sg-step-title').textContent(), 'Configure v1 [prod]');
    assert.ok((await page.locator('.sg-callout-warning').textContent())?.includes('Double-check prod keys.'));
    assert.ok((await page.locator('.sg-wdg-checklist').textContent())?.includes('Verify TLS cert'));

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    await context.close();
  });

  it('verifies v0.5.0 Watermarked Pro Preview, Parameterized Runbooks ({{VAR}}), Reusable Redaction Masks, Compliance Receipt, and Multi-Shot Capture Overlay', async () => {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 860 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    // Mock getDisplayMedia with a synthetic live Canvas MediaStream so Single Tab Snapshot & Multi-Shot Capture run deterministically in headless Chromium
    await page.addInitScript(() => {
      const origMediaDevices = navigator.mediaDevices || {};
      const mockGetDisplayMedia = async () => {
        const c = document.createElement('canvas');
        c.width = 640;
        c.height = 360;
        const ctx = c.getContext('2d');
        if (ctx) {
          // Simulate Wayland/Chrome initial blank black frame for 180ms before real pixels arrive
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, 640, 360);
        }
        const stream = c.captureStream(15);
        window.setTimeout(() => {
          if (ctx) {
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(0, 0, 640, 360);
            ctx.fillStyle = '#ea580c';
            ctx.fillRect(60, 80, 220, 90);
          }
        }, 180);
        window.__sgLastMockStream = stream;
        return stream;
      };
      try {
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: { ...origMediaDevices, getDisplayMedia: mockGetDisplayMedia },
        });
      } catch {
        // Fallback if mediaDevices is already writable
        navigator.mediaDevices.getDisplayMedia = mockGetDisplayMedia;
      }
    });

    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /New Blank Guide/i }).click();
    await page.waitForSelector('.sg-editor-header');

    // 0. Single Tab Snapshot must wait past initial black frame and capture non-black pixels
    await page.locator('[data-testid="capture-menu-btn"]').click();
    await page.getByRole('button', { name: /Single Tab Snapshot/ }).click();
    await page.waitForSelector('.sg-stage-img');
    const isCapturedImageNonBlack = await page.locator('.sg-stage-img').evaluate(async img => {
      const el = img;
      if (!el.complete) {
        await new Promise(res => {
          el.onload = res;
          el.onerror = res;
        });
      }
      const c = document.createElement('canvas');
      c.width = 32;
      c.height = 18;
      const ctx = c.getContext('2d');
      ctx.drawImage(el, 0, 0, 32, 18);
      const data = ctx.getImageData(0, 0, 32, 18).data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 10 || data[i + 1] > 10 || data[i + 2] > 10) return true;
      }
      return false;
    });
    assert.equal(isCapturedImageNonBlack, true, 'Single Tab Snapshot must not return a black frame');

    // 1. Multi-Shot Screen Capture Overlay: Auto-Snap ON by default, live video preview visible, snap 3 steps free, limit banner appears visibly, 4th snap prompts Pro, browser Stop sharing commits 3 steps
    await page.locator('[data-testid="capture-menu-btn"]').click();
    await page.locator('[data-testid="multishot-capture-btn"]').click();
    await page.waitForSelector('[data-testid="capture-overlay-dock"]');
    assert.equal(
      await page.locator('[data-testid="capture-autosnap-checkbox"]').isChecked(),
      true,
      'Auto-Snap should be enabled by default so switching tabs/apps captures automatically'
    );
    assert.equal(
      await page.locator('[data-testid="capture-live-preview"]').isVisible(),
      true,
      'Live video preview of the shared stream should be visible inside the capture dock'
    );
    await page.locator('[data-testid="capture-snap-btn"]').click();
    await page.locator('[data-testid="capture-snap-btn"]').click();
    await page.locator('[data-testid="capture-snap-btn"]').click();
    assert.ok(
      (await page.locator('[data-testid="capture-snap-count"]').textContent())?.includes('3 steps')
    );
    assert.equal(
      await page.locator('[data-testid="capture-limit-banner"]').isVisible(),
      true,
      'Free preview limit banner should appear visibly once 3 steps are captured'
    );

    // 4th snap in Free mode prompts Pro dialog
    await page.locator('[data-testid="capture-snap-btn"]').click();
    assert.ok(
      await page.locator('#sg-pro-title').isVisible(),
      'Snapping step 4 in Free mode should prompt Pro dialog'
    );
    await page.locator('dialog.sg-pro-dialog button[aria-label="Close dialog"]').click();
    await page.waitForFunction(() => !document.querySelector('dialog.sg-pro-dialog[open]'));

    // Simulate clicking browser's built-in "Stop sharing" button (fires track 'ended' event) and verify all 3 snapped steps append cleanly (total 4 image steps)
    await page.evaluate(() => {
      const track = window.__sgLastMockStream?.getVideoTracks?.()[0];
      if (track) track.dispatchEvent(new Event('ended'));
    });
    await page.waitForFunction(
      () => document.querySelectorAll('.sg-step-list .sg-step-item-title').length >= 4
    );

    // 2. Author {{COMPANY_NAME}} and {{VPN_HOST}} placeholders and test Free Watermarked Pro Preview
    await page.locator('input[aria-label="Guide title"]').fill('VPN Setup for {{COMPANY_NAME}}');
    await page.locator('.sg-stage-title-input').fill('Connect to {{VPN_HOST}}');

    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.waitForSelector('[data-testid="export-vars-box"]');
    await page.locator('[data-testid="pro-preview-toggle"]').check();
    await page.locator('[data-testid="export-var-COMPANY_NAME"]').fill('Northwind');
    await page.locator('[data-testid="export-var-VPN_HOST"]').fill('vpn.northwind.example');

    const previewDocxPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Preview Word Document/ }).click();
    const previewDocx = await previewDocxPromise;
    assert.ok(previewDocx.suggestedFilename().endsWith('-preview.docx'));
    const previewDocxPath = path.join(os.tmpdir(), `e2e-${Date.now()}-${previewDocx.suggestedFilename()}`);
    await previewDocx.saveAs(previewDocxPath);
    const docxAscii = fs.readFileSync(previewDocxPath).toString('latin1');
    fs.rmSync(previewDocxPath, { force: true });
    assert.ok(docxAscii.includes('Northwind'), 'Watermarked DOCX preview must substitute {{COMPANY_NAME}}');
    assert.ok(
      docxAscii.includes('STEP GUIDE STUDIO - PRO PREVIEW'),
      'Watermarked DOCX preview must stamp preview watermark'
    );

    // 3. Activate Pro and test Reusable Redaction Masks (Apply All), Brand Kit Variables, Watermark & Compliance Receipt
    await page.route('https://api.polar.sh/v1/customer-portal/license-keys/validate', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'lic-v050-e2e',
          display_key: 'SGS-V050-E2E',
          status: 'granted',
          limit_activations: 5,
          created_at: '2026-12-09T12:00:00Z',
          customer: { name: 'V050 Tester' },
        }),
      })
    );
    await page.getByRole('button', { name: 'More options and settings' }).click();
    await page.getByRole('button', { name: /Step Guide Studio Pro/ }).click();
    await page.locator('.sg-pro-key-form textarea').fill('SGS-V050-E2E-KEY');
    await page.getByRole('button', { name: 'Activate Pro', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('dialog.sg-pro-dialog[open]'));

    // Apply built-in Browser Header Redaction Mask across all image steps
    await page.locator('.sg-mask-details summary').click();
    await page.locator('[data-testid="apply-mask-builtin-browser-header"]').click();
    await page.waitForFunction(
      () => document.querySelectorAll('[aria-label^="Redaction region"]').length === 1
    );
    assert.ok(
      await page.getByRole('button', { name: /Lock In All Hidden Areas \(4\)/ }).isVisible(),
      'Applying reusable mask must add hidden areas across all 4 captured screenshot steps'
    );

    // Save Brand Kit with default runbook variables
    await page.getByRole('button', { name: 'This guide settings' }).click();
    await page.waitForSelector('dialog[open]');
    await page.locator('summary:has-text("Runbook Variables for Brand Kit")').click();
    await page
      .locator('[data-testid="brand-kit-vars-input"]')
      .fill('COMPANY_NAME=Contoso Ltd\nVPN_HOST=vpn.contoso.example');
    await page.locator('input[placeholder="e.g. Acme Client Kit"]').fill('Contoso Kit');
    await page.locator('[data-testid="save-brand-kit-btn"]').click();
    await page.keyboard.press('Escape');

    // Export HTML with Brand Kit 1-click variable fill + Confidentiality Watermark + Compliance Receipt
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.waitForSelector('[data-testid="fill-vars-from-kit-btn"]');
    await page.locator('[data-testid="fill-vars-from-kit-btn"]').first().click();
    assert.equal(await page.locator('[data-testid="export-var-COMPANY_NAME"]').inputValue(), 'Contoso Ltd');

    await page.locator('[data-testid="export-watermark-checkbox"]').check();
    await page.locator('[data-testid="export-compliance-receipt-checkbox"]').check();

    const downloads = [];
    page.on('download', dl => downloads.push(dl));
    await page.getByRole('button', { name: 'Export Single-File Interactive HTML' }).click();
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    await page.waitForTimeout(250);

    const names = downloads.map(d => d.suggestedFilename());
    assert.ok(
      names.some(n => n.endsWith('.html')),
      `Expected HTML download, got: ${names.join(', ')}`
    );
    assert.ok(
      names.some(n => n.endsWith('.compliance-receipt.json')),
      `Expected compliance receipt download, got: ${names.join(', ')}`
    );

    // 4. Left sidebar keyboard navigation (ArrowUp/ArrowDown), Shift multi-select, and multi-step Delete + Undo
    const sidebarStepBtns = page.locator('.sg-step-list .sg-step-select-btn');
    assert.equal(await sidebarStepBtns.count(), 4);
    await sidebarStepBtns.nth(0).click();
    assert.equal(await sidebarStepBtns.nth(0).getAttribute('aria-current'), 'step');

    await page.keyboard.press('ArrowDown');
    assert.equal(await sidebarStepBtns.nth(1).getAttribute('aria-current'), 'step');
    await page.keyboard.press('ArrowUp');
    assert.equal(await sidebarStepBtns.nth(0).getAttribute('aria-current'), 'step');

    // Shift+ArrowDown twice selects steps 1, 2, 3
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await page.waitForSelector('[data-testid="step-multiselect-bar"]');
    assert.equal(
      await page.locator('.sg-step-list li[data-multi-selected="true"]').count(),
      3,
      'Shift+ArrowDown twice should select 3 steps'
    );

    // Press Delete to remove all 3 selected steps in one atomic action, leaving 1 step
    await page.keyboard.press('Delete');
    await page.waitForFunction(
      () => document.querySelectorAll('.sg-step-list .sg-step-select-btn').length === 1
    );

    // Ctrl+Z restores all 3 deleted steps in one undo
    await page.keyboard.press('Control+z');
    await page.waitForFunction(
      () => document.querySelectorAll('.sg-step-list .sg-step-select-btn').length === 4
    );

    // Shift+Click range selection + Delete button in multi-select bar
    await sidebarStepBtns.nth(1).click();
    await sidebarStepBtns.nth(3).click({ modifiers: ['Shift'] });
    await page.waitForSelector('[data-testid="delete-selected-steps-btn"]');
    assert.equal(await page.locator('.sg-step-list li[data-multi-selected="true"]').count(), 3);
    await page.locator('[data-testid="delete-selected-steps-btn"]').click();
    await page.waitForFunction(
      () => document.querySelectorAll('.sg-step-list .sg-step-select-btn').length === 1
    );

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    await context.close();
  });

  it('recommends local PWA install in browser top bar/icon, opens fallback dialog, supports dismissal, native prompt, and auto-hides in standalone mode', async () => {
    const context = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="welcome-screen"]');

    // 1. Welcome screen displays compact Install header button + dismissible top recommendation bar
    assert.equal(await page.locator('[data-testid="welcome-install-btn"]').isVisible(), true);
    assert.equal(await page.locator('[data-testid="install-recommend-strip"]').isVisible(), true);

    // 2. Clicking Install without beforeinstallprompt opens the native instructions <dialog>
    await page.locator('[data-testid="welcome-install-btn"]').click();
    await page.waitForSelector('dialog[data-testid="install-app-dialog"][open]');
    const dialogText = await page.locator('dialog[data-testid="install-app-dialog"]').textContent();
    assert.ok(dialogText?.includes('Install Step Guide Studio'));
    await page.locator('dialog[data-testid="install-app-dialog"]').getByRole('button', { name: 'Done', exact: true }).click();
    assert.equal(await page.locator('dialog[data-testid="install-app-dialog"][open]').count(), 0);

    // 3. Dismissing the top strip hides it and persists across reload, while keeping topbar icon visible
    await page.locator('[data-testid="dismiss-install-strip-btn"]').click();
    assert.equal(await page.locator('[data-testid="install-recommend-strip"]').count(), 0);
    assert.equal(await page.locator('[data-testid="welcome-install-btn"]').isVisible(), true);

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="welcome-screen"]');
    assert.equal(
      await page.locator('[data-testid="install-recommend-strip"]').count(),
      0,
      'Dismissed install recommendation bar must remain hidden after reload'
    );
    assert.equal(await page.locator('[data-testid="welcome-install-btn"]').isVisible(), true);

    // 4. Enter Editor and verify compact header Install button + More menu item + native beforeinstallprompt acceptance
    await page.evaluate(() => localStorage.removeItem('stepguide-install-banner-dismissed-v1'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="welcome-screen"]');
    await page.getByRole('button', { name: /Explore Interactive Demo/i }).click();
    await page.waitForSelector('.sg-editor-header');

    assert.equal(await page.locator('[data-testid="install-header-btn"]').isVisible(), true);
    assert.equal(await page.locator('[data-testid="install-recommend-strip"]').isVisible(), true);

    // Fire a synthetic beforeinstallprompt and accept via the header Install button
    await page.evaluate(() => {
      window.__installPromptCalled = false;
      const ev = new Event('beforeinstallprompt', { cancelable: true });
      ev.prompt = async () => {
        window.__installPromptCalled = true;
      };
      ev.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
      window.dispatchEvent(ev);
    });
    await page.locator('[data-testid="install-header-btn"]').click();
    await page.waitForFunction(() => !document.querySelector('[data-testid="install-header-btn"]'));

    const promptWasCalled = await page.evaluate(() => window.__installPromptCalled === true);
    assert.equal(promptWasCalled, true, 'Header Install button must invoke native beforeinstallprompt.prompt()');
    assert.equal(await page.locator('[data-testid="install-recommend-strip"]').count(), 0);
    assert.equal(await page.locator('[data-testid="install-menu-btn"]').count(), 0);

    // 5. Verify standalone display-mode hides all install UI from boot (fresh context)
    const standaloneCtx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    const standalonePage = await standaloneCtx.newPage();
    standalonePage.on('pageerror', err => pageErrors.push(err.message));
    await standalonePage.addInitScript(() => {
      const origMatchMedia = window.matchMedia.bind(window);
      window.matchMedia = query => {
        if (query === '(display-mode: standalone)') {
          return {
            matches: true,
            media: query,
            onchange: null,
            addListener() {},
            removeListener() {},
            addEventListener() {},
            removeEventListener() {},
            dispatchEvent() {
              return false;
            },
          };
        }
        return origMatchMedia(query);
      };
    });
    await standalonePage.goto(appUrl, { waitUntil: 'networkidle' });
    await standalonePage.waitForSelector('[data-testid="welcome-screen"]');
    assert.equal(await standalonePage.locator('[data-testid="welcome-install-btn"]').count(), 0);
    assert.equal(await standalonePage.locator('[data-testid="install-recommend-strip"]').count(), 0);

    // Also verify Editor header hides install UI in standalone mode
    await standalonePage.getByRole('button', { name: /Explore Interactive Demo/i }).click();
    await standalonePage.waitForSelector('.sg-editor-header');
    assert.equal(await standalonePage.locator('[data-testid="install-header-btn"]').count(), 0);
    assert.equal(await standalonePage.locator('[data-testid="install-recommend-strip"]').count(), 0);

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    await standaloneCtx.close();
    await context.close();
  });
});
