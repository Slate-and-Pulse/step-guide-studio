import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = path.resolve('.');
const WEB_DIR = path.join(ROOT, 'dist', 'web');
const OUT_DIR = path.join(ROOT, 'assets', 'demos');

const FPS = 10;
const OUTPUT_WIDTH = 860;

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
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function injectDemoOverlay(page) {
  await page.addStyleTag({
    content: `
      #sg-demo-cursor,
      #sg-demo-ripple,
      #sg-demo-caption {
        margin: 0;
        overflow: visible;
      }
      #sg-demo-cursor {
        position: fixed;
        inset: auto;
        top: -60px;
        left: -60px;
        width: 22px;
        height: 22px;
        padding: 0;
        border-radius: 50%;
        background: rgba(249, 115, 22, 0.94);
        border: 3px solid #ffffff;
        box-shadow: 0 3px 12px rgba(15, 23, 42, 0.45);
        pointer-events: none;
        z-index: 2147483647;
        transform: translate(-50%, -50%) scale(1);
        opacity: 0;
      }
      #sg-demo-cursor.visible {
        opacity: 1;
      }
      #sg-demo-cursor.down {
        transform: translate(-50%, -50%) scale(0.76);
        background: rgba(234, 88, 12, 0.98);
      }
      #sg-demo-ripple {
        position: fixed;
        inset: auto;
        top: -60px;
        left: -60px;
        width: 24px;
        height: 24px;
        padding: 0;
        border-radius: 50%;
        border: 3px solid rgba(249, 115, 22, 0.9);
        background: rgba(249, 115, 22, 0.16);
        pointer-events: none;
        z-index: 2147483646;
        transform: translate(-50%, -50%) scale(0.7);
        opacity: 0;
      }
      #sg-demo-caption {
        position: fixed;
        inset: auto;
        bottom: 14px;
        left: 50%;
        transform: translateX(-50%);
        display: inline-flex;
        align-items: center;
        gap: 9px;
        padding: 7px 14px 7px 9px;
        border-radius: 999px;
        background: rgba(15, 23, 42, 0.92);
        color: #f8fafc;
        border: 1px solid rgba(251, 146, 60, 0.45);
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.34);
        font: 600 13px/1.25 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        letter-spacing: 0.01em;
        white-space: nowrap;
        pointer-events: none;
        z-index: 2147483645;
        opacity: 0;
      }
      #sg-demo-caption.visible {
        opacity: 1;
      }
      #sg-demo-caption .sg-cap-step {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 2px 8px;
        border-radius: 999px;
        background: linear-gradient(135deg, #fb923c, #ea580c);
        color: #ffffff;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.03em;
      }
    `,
  });

  await page.evaluate(() => {
    const promote = el => {
      el.setAttribute('popover', 'manual');
      try {
        el.showPopover();
      } catch {
        // Ignore if popover API unavailable
      }
    };
    if (!document.getElementById('sg-demo-caption')) {
      const cap = document.createElement('div');
      cap.id = 'sg-demo-caption';
      const badge = document.createElement('span');
      badge.className = 'sg-cap-step';
      const text = document.createElement('span');
      text.className = 'sg-cap-text';
      cap.appendChild(badge);
      cap.appendChild(text);
      document.body.appendChild(cap);
      promote(cap);
    }
    if (!document.getElementById('sg-demo-ripple')) {
      const ripple = document.createElement('div');
      ripple.id = 'sg-demo-ripple';
      document.body.appendChild(ripple);
      promote(ripple);
    }
    if (!document.getElementById('sg-demo-cursor')) {
      const dot = document.createElement('div');
      dot.id = 'sg-demo-cursor';
      document.body.appendChild(dot);
      promote(dot);
    }
  });
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

class FrameRecorder {
  constructor(page, dir, clip = null) {
    this.page = page;
    this.dir = dir;
    this.clip = clip;
    this.index = 0;
    this.lastFramePath = null;
    this.cx = -60;
    this.cy = -60;
    fs.mkdirSync(dir, { recursive: true });
  }

  nextPath() {
    this.index += 1;
    return path.join(this.dir, `frame_${String(this.index).padStart(4, '0')}.png`);
  }

  async bringOverlayToTop() {
    await this.page.evaluate(() => {
      for (const id of ['sg-demo-caption', 'sg-demo-ripple', 'sg-demo-cursor']) {
        const el = document.getElementById(id);
        if (!el || typeof el.showPopover !== 'function') continue;
        try {
          if (el.matches(':popover-open')) el.hidePopover();
          el.showPopover();
        } catch {
          // Ignore
        }
      }
    });
  }

  async snap() {
    await this.bringOverlayToTop();
    const outPath = this.nextPath();
    await this.page.screenshot({
      path: outPath,
      ...(this.clip ? { clip: this.clip } : {}),
    });
    this.lastFramePath = outPath;
    return outPath;
  }

  async hold(frames) {
    if (!this.lastFramePath) {
      await this.snap();
      frames -= 1;
    }
    for (let i = 0; i < frames; i++) {
      const dst = this.nextPath();
      fs.copyFileSync(this.lastFramePath, dst);
    }
  }

  async setCaption(stepLabel, text, position = 'bottom') {
    await this.page.evaluate(
      ({ s, t, pos }) => {
        const cap = document.getElementById('sg-demo-caption');
        if (!cap) return;
        const badge = cap.querySelector('.sg-cap-step');
        const span = cap.querySelector('.sg-cap-text');
        if (!t) {
          cap.classList.remove('visible');
          return;
        }
        if (badge) badge.textContent = s;
        if (span) span.textContent = t;
        cap.style.bottom = pos === 'bottom' ? '14px' : 'auto';
        cap.style.top = pos === 'top' ? '12px' : 'auto';
        cap.classList.add('visible');
      },
      { s: stepLabel, t: text, pos: position }
    );
  }

  async setCursor(x, y, down = false, visible = true) {
    this.cx = x;
    this.cy = y;
    await this.page.evaluate(
      ({ px, py, isDown, isVis }) => {
        const dot = document.getElementById('sg-demo-cursor');
        if (!dot) return;
        dot.style.left = `${px}px`;
        dot.style.top = `${py}px`;
        dot.classList.toggle('down', isDown);
        dot.classList.toggle('visible', isVis);
      },
      { px: x, py: y, isDown: down, isVis: visible }
    );
  }

  async hideCursor() {
    await this.setCursor(this.cx, this.cy, false, false);
  }

  async setRipple(x, y, scale, opacity) {
    await this.page.evaluate(
      ({ px, py, sc, op }) => {
        const el = document.getElementById('sg-demo-ripple');
        if (!el) return;
        el.style.left = `${px}px`;
        el.style.top = `${py}px`;
        el.style.transform = `translate(-50%, -50%) scale(${sc})`;
        el.style.opacity = String(op);
      },
      { px: x, py: y, sc: scale, op: opacity }
    );
  }

  async moveTo(x, y, steps = 10) {
    const startX = this.cx < 0 ? x - 110 : this.cx;
    const startY = this.cy < 0 ? y + 70 : this.cy;
    for (let i = 1; i <= steps; i++) {
      const e = easeInOutCubic(i / steps);
      const nx = startX + (x - startX) * e;
      const ny = startY + (y - startY) * e;
      await this.page.mouse.move(nx, ny);
      await this.setCursor(nx, ny, false, true);
      await this.snap();
    }
  }

  async clickLocator(locator, { moveSteps = 10, holdBefore = 3, holdAfter = 14 } = {}) {
    await locator.scrollIntoViewIfNeeded();
    await this.page.waitForTimeout(80);
    const box = await locator.boundingBox();
    if (!box) throw new Error('Target element not visible for click');
    const tx = box.x + box.width / 2;
    const ty = box.y + box.height / 2;

    await this.moveTo(tx, ty, moveSteps);
    if (holdBefore > 0) await this.hold(holdBefore);

    // Press down + visible orange click ripple
    await this.setCursor(tx, ty, true, true);
    await this.setRipple(tx, ty, 0.95, 0.95);
    await this.snap();

    await this.page.mouse.click(tx, ty);
    await this.page.waitForTimeout(90);

    await this.setCursor(tx, ty, false, true);
    await this.setRipple(tx, ty, 1.75, 0.55);
    await this.snap();

    await this.setRipple(tx, ty, 2.35, 0);
    await this.snap();

    if (holdAfter > 0) await this.hold(holdAfter);
    return { x: tx, y: ty };
  }

  async drag(x1, y1, x2, y2, { moveSteps = 9, dragSteps = 13, holdAfter = 15 } = {}) {
    await this.moveTo(x1, y1, moveSteps);
    await this.hold(2);

    await this.setCursor(x1, y1, true, true);
    await this.setRipple(x1, y1, 1.1, 0.85);
    await this.page.mouse.down();
    await this.snap();
    await this.setRipple(x1, y1, 1.9, 0);

    for (let i = 1; i <= dragSteps; i++) {
      const e = easeInOutCubic(i / dragSteps);
      const nx = x1 + (x2 - x1) * e;
      const ny = y1 + (y2 - y1) * e;
      await this.page.mouse.move(nx, ny);
      await this.setCursor(nx, ny, true, true);
      await this.snap();
    }

    await this.hold(2);
    await this.page.mouse.up();
    await this.page.waitForTimeout(80);
    await this.setCursor(x2, y2, false, true);
    await this.snap();

    if (holdAfter > 0) await this.hold(holdAfter);
  }
}

function encodeGif(framesDir, gifPath, width = OUTPUT_WIDTH) {
  const palettePath = path.join(framesDir, 'palette.png');
  const inputPattern = path.join(framesDir, 'frame_%04d.png');
  const scaleFilter = `scale=${width}:-1:flags=lanczos`;

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-framerate',
      String(FPS),
      '-i',
      inputPattern,
      '-vf',
      `${scaleFilter},palettegen=max_colors=128:stats_mode=diff`,
      palettePath,
    ],
    { stdio: 'pipe' }
  );

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-framerate',
      String(FPS),
      '-i',
      inputPattern,
      '-i',
      palettePath,
      '-lavfi',
      `${scaleFilter}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`,
      '-loop',
      '0',
      gifPath,
    ],
    { stdio: 'pipe' }
  );

  const kb = Math.round(fs.statSync(gifPath).size / 1024);
  const frameCount = fs.readdirSync(framesDir).filter(f => f.startsWith('frame_')).length;
  console.log(
    `Recorded ${path.relative(ROOT, gifPath)} (${kb} KB, ${frameCount} frames, ${(frameCount / FPS).toFixed(1)}s)`
  );
}

async function openEditorPage(browser, baseUrl, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(`${baseUrl}/app/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sg-step-item');
  await injectDemoOverlay(page);
  await page.waitForTimeout(250);
  return { context, page };
}

/**
 * GIF 1: Visual Annotations, Zoom Loupe & Destructive PII Redaction
 * 3 slow, clear beats in a crisp 1140x700 3-pane workspace.
 */
async function recordAnnotateAndRedact(browser, baseUrl, tmpDir) {
  const { context, page } = await openEditorPage(browser, baseUrl, { width: 1240, height: 720 });
  const rec = new FrameRecorder(page, path.join(tmpDir, 'annotate'));

  const stageBox = await page.locator('.sg-media-stage').boundingBox();
  if (!stageBox) throw new Error('Stage not visible');

  // Beat 1: Zoom Loupe directly over the "81%" 2FA Coverage metric
  await rec.setCaption('1 / 3', 'Magnify dense UI with a resizable Zoom Loupe');
  await rec.snap();
  await rec.hold(11);

  await rec.clickLocator(page.getByRole('button', { name: 'Zoom', exact: true }), {
    moveSteps: 9,
    holdBefore: 2,
    holdAfter: 5,
  });

  await rec.drag(
    stageBox.x + stageBox.width * 0.46,
    stageBox.y + stageBox.height * 0.21,
    stageBox.x + stageBox.width * 0.64,
    stageBox.y + stageBox.height * 0.42,
    { moveSteps: 9, dragSteps: 13, holdAfter: 16 }
  );

  // Beat 2: Redact PII
  await rec.setCaption('2 / 3', 'Draw a Redact PII box over sensitive data');
  await rec.snap();
  await rec.hold(6);

  await rec.clickLocator(page.getByRole('button', { name: 'Redact PII', exact: true }), {
    moveSteps: 9,
    holdBefore: 2,
    holdAfter: 5,
  });

  await rec.drag(
    stageBox.x + stageBox.width * 0.24,
    stageBox.y + stageBox.height * 0.71,
    stageBox.x + stageBox.width * 0.64,
    stageBox.y + stageBox.height * 0.79,
    { moveSteps: 9, dragSteps: 12, holdAfter: 14 }
  );

  // Beat 3: Bake Redactions Permanently into Pixels
  await rec.setCaption('3 / 3', 'Bake PII redactions permanently into image pixels');
  const bakeBtn = page.getByRole('button', { name: /Bake .* Permanently/i });
  await bakeBtn.scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  await rec.snap();
  await rec.hold(6);

  await rec.clickLocator(bakeBtn, { moveSteps: 10, holdBefore: 4, holdAfter: 20 });
  await rec.hideCursor();
  await rec.snap();
  await rec.hold(8);

  await context.close();
  encodeGif(rec.dir, path.join(OUT_DIR, 'annotate-and-redact.gif'));
}

/**
 * GIF 2: Interactive Click-Through Tour, Sticky Top Bar & Runbook Checklists
 * Focused, tightly cropped Preview Viewer (920px wide, no Editor toolbar clutter)
 * so hotspots, sticky navigation, and checkboxes fill the frame clearly.
 */
async function recordInteractiveTourAndChecklists(browser, baseUrl, tmpDir) {
  const viewport = { width: 990, height: 690 };
  const { context, page } = await openEditorPage(browser, baseUrl, viewport);

  // Switch directly into Preview before recording starts so the GIF is 100% focused on the Viewer experience
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.waitForSelector('.sg-viewer-shell');
  await page.waitForTimeout(250);

  // Clip cleanly to the Preview Viewer area (removes Editor header bar so the Viewer fills the entire GIF)
  const viewerBox = await page.locator('.sg-viewer-shell').boundingBox();
  if (!viewerBox) throw new Error('Viewer shell not visible');
  const clip = {
    x: 0,
    y: Math.max(0, Math.round(viewerBox.y)),
    width: viewport.width,
    height: viewport.height - Math.max(0, Math.round(viewerBox.y)),
  };

  // Disable infinite hotspot pulse jitter during static holds? Keep subtle pulse smooth!
  const rec = new FrameRecorder(page, path.join(tmpDir, 'tour'), clip);

  // Beat 1: Click pulsing Hotspot 1 on Step 1
  await rec.setCaption('1 / 4', 'Click pulsing hotspot (or sticky Next Step) to advance');
  await rec.snap();
  await rec.hold(13);

  await rec.clickLocator(page.locator('.sg-hotspot-btn').first(), {
    moveSteps: 11,
    holdBefore: 4,
    holdAfter: 2,
  });
  await page.waitForFunction(() =>
    document.querySelector('.sg-progress-text')?.textContent?.includes('Step 2 of 3')
  );
  await page.waitForTimeout(120);
  await rec.snap();
  await rec.hold(15);

  // Beat 2: Click pulsing Hotspot 2 on Step 2 (redacted policy screen) -> Step 3
  await rec.setCaption('2 / 4', 'Step through annotated screens with redacted secrets');
  await rec.snap();
  await rec.hold(5);

  await rec.clickLocator(page.locator('.sg-hotspot-btn').first(), {
    moveSteps: 11,
    holdBefore: 4,
    holdAfter: 2,
  });
  await page.waitForFunction(() =>
    document.querySelector('.sg-progress-text')?.textContent?.includes('Step 3 of 3')
  );
  await page.waitForTimeout(120);
  await rec.snap();
  await rec.hold(14);

  // Beat 3: Check off the remaining interactive runbook task (2/3 checked -> 3/3 checked!)
  await rec.setCaption('3 / 4', 'Check off interactive runbook tasks (2/3 -> 3/3 checked)');
  await rec.snap();
  await rec.hold(8);

  const thirdCheck = page.locator('.sg-check-input').nth(2);
  const checkPos = await rec.clickLocator(thirdCheck, {
    moveSteps: 11,
    holdBefore: 5,
    holdAfter: 3,
  });
  // Gently park the cursor just aside so the newly checked green box is 100% unobstructed
  await rec.moveTo(checkPos.x + 56, checkPos.y + 22, 4);
  await rec.hold(16);

  // Beat 4: Click sticky top Finish button -> Walkthrough Complete
  await rec.setCaption('4 / 4', 'Finish via sticky top bar to view completion summary');
  await rec.snap();
  await rec.hold(6);

  await rec.clickLocator(page.getByRole('button', { name: 'Finish', exact: true }), {
    moveSteps: 11,
    holdBefore: 4,
    holdAfter: 20,
  });
  await rec.hideCursor();
  await rec.snap();
  await rec.hold(8);

  await context.close();
  encodeGif(rec.dir, path.join(OUT_DIR, 'interactive-tour-and-checklists.gif'));
}

/**
 * GIF 3: Themes (2x2 Palette), Workflow Templates & Offline Export
 * 3 focused, calm beats in a crisp 1140x700 workspace.
 */
async function recordThemesTemplatesAndExport(browser, baseUrl, tmpDir) {
  const { context, page } = await openEditorPage(browser, baseUrl, { width: 1240, height: 720 });
  const rec = new FrameRecorder(page, path.join(tmpDir, 'themes'));

  // Beat 1: Open three-dots menu -> switch to Midnight Slate (adaptive Pulse Step logo)
  await rec.setCaption('1 / 3', 'Switch themes in the 2x2 palette menu (adaptive logo)');
  await rec.snap();
  await rec.hold(9);

  await rec.clickLocator(page.getByRole('button', { name: 'More options and settings' }), {
    moveSteps: 10,
    holdBefore: 2,
    holdAfter: 13,
  });

  await rec.clickLocator(page.getByRole('button', { name: /Midnight Slate/i }), {
    moveSteps: 9,
    holdBefore: 4,
    holdAfter: 17,
  });

  // Beat 2: Open Templates & Demos -> load PR / Feature Walkthrough template
  await rec.setCaption('2 / 3', 'Start fast from built-in Workflow Templates');
  await rec.snap();
  await rec.hold(5);

  await rec.clickLocator(page.getByRole('button', { name: 'Templates & Demos' }), {
    moveSteps: 10,
    holdBefore: 2,
    holdAfter: 13,
  });

  await rec.clickLocator(page.getByRole('button', { name: /PR \/ Feature Walkthrough/i }), {
    moveSteps: 10,
    holdBefore: 4,
    holdAfter: 18,
  });

  // Beat 3: Open Export dialog showing 100% offline HTML / Markdown / JSON options
  await rec.setCaption('3 / 3', 'Export single-file offline HTML, Markdown, or .stepguide', 'top');
  await rec.snap();
  await rec.hold(5);

  await rec.clickLocator(page.getByRole('button', { name: 'Export', exact: true }), {
    moveSteps: 10,
    holdBefore: 3,
    holdAfter: 22,
  });
  await rec.hideCursor();
  await rec.snap();
  await rec.hold(8);

  await context.close();
  encodeGif(rec.dir, path.join(OUT_DIR, 'themes-templates-and-export.gif'));
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-gifs-'));
  const { server, url } = await startStaticServer(WEB_DIR);
  const browser = await chromium.launch({ headless: true });

  try {
    await recordAnnotateAndRedact(browser, url, tmpDir);
    await recordInteractiveTourAndChecklists(browser, url, tmpDir);
    await recordThemesTemplatesAndExport(browser, url, tmpDir);
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
