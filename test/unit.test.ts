import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  COORD_MAX,
  type RedactionAnnotation,
  type StepGuideV1,
  createEmptyGuide,
  fromPermille,
  nextAnnotationId,
  nextStepId,
  serializeStepGuide,
  toPermille,
} from '../src/core/schema.js';
import { STARTER_DEMOS } from '../src/core/demos.js';
import {
  createCompactDigest,
  sanitizeSvgMarkup,
  validateStepGuide,
} from '../src/core/validate.js';
import {
  isSafeHref,
  parseSafeMarkdown,
  stripMarkdownToPlainText,
} from '../src/core/safeMarkdown.js';
import { getThemeCssVars, serializeThemeCssBlock } from '../src/core/themes.js';
import {
  applyRedactionsToRgba,
  permilleRectToPixels,
  stripRedactionAnnotations,
} from '../src/media/redactPixels.js';
import {
  UnbakedRedactionError,
  escapeJsonForScriptTag,
  exportGuideToInteractiveHtml,
} from '../src/export/htmlExporter.js';
import { exportGuideToMarkdown } from '../src/export/markdownExporter.js';
import {
  draftGuideFromOutline,
  extractJsonObject,
  polishStepCopy,
  rewriteGuideForAudience,
} from '../src/ai/guideAssist.js';
import { createDefaultAiConfig } from '../src/ai/providers.js';

describe('Schema v1 determinism and coordinate normalization', () => {
  it('converts pixel coordinates to integer permille 0..10000 and back cleanly', () => {
    assert.equal(toPermille(0, 1280), 0);
    assert.equal(toPermille(640, 1280), 5000);
    assert.equal(toPermille(1280, 1280), COORD_MAX);
    assert.equal(toPermille(-25, 1280), 0);
    assert.equal(toPermille(2000, 1280), COORD_MAX);
    assert.equal(fromPermille(5000, 1600), 800);
  });

  it('produces identical canonical JSON regardless of annotation insertion order or float coords', () => {
    const fixedNow = '2026-12-03T12:00:00.000Z';
    const guideA = createEmptyGuide({
      title: 'Configure 2FA in Admin Panel',
      theme: 'warm-editorial',
      now: fixedNow,
    });
    guideA.steps.push({
      id: nextStepId(guideA.steps),
      kind: 'image',
      title: 'Click Security Settings',
      media: {
        src: './assets/step-01.webp',
        mimeType: 'image/webp',
        width: 1280,
        height: 720,
        alt: 'Admin dashboard',
      },
      annotations: [
        {
          id: 'ann-02',
          type: 'redaction',
          x: 1200.4,
          y: 500.6,
          w: 2400.2,
          h: 400.8,
          mode: 'pixelate',
          strength: 6,
        },
        {
          id: 'ann-01',
          type: 'hotspot',
          x: 4200.3,
          y: 3100.7,
          label: 'Open Security',
          advanceOnClick: true,
        },
      ],
    });

    const guideB: StepGuideV1 = structuredClone(guideA);
    guideB.steps[0]!.annotations.reverse();

    const jsonA = serializeStepGuide(guideA);
    const jsonB = serializeStepGuide(guideB);

    assert.equal(jsonA, jsonB);
    assert.ok(jsonA.endsWith('\n'));
    const parsed = JSON.parse(jsonA) as StepGuideV1;
    assert.equal(parsed.steps[0]!.annotations[0]!.id, 'ann-01');
    assert.equal(parsed.steps[0]!.annotations[1]!.id, 'ann-02');
    assert.equal(parsed.steps[0]!.annotations[0]!.type, 'hotspot');
    if (parsed.steps[0]!.annotations[0]!.type === 'hotspot') {
      assert.equal(parsed.steps[0]!.annotations[0]!.x, 4200);
      assert.equal(parsed.steps[0]!.annotations[0]!.y, 3101);
    }
  });

  it('generates collision-free sequential step and annotation IDs', () => {
    assert.equal(nextStepId([]), 'step-01');
    assert.equal(nextStepId([{ id: 'step-01' }, { id: 'step-02' }]), 'step-03');
    assert.equal(nextAnnotationId([{ id: 'hs-01' }], 'hs'), 'hs-02');
  });
});

describe('Validator, SVG sanitizer, and compact agent digest', () => {
  it('flags invalid root and repairs fixable issues when fix:true', () => {
    const invalidRoot = validateStepGuide('not-an-object');
    assert.equal(invalidRoot.valid, false);
    assert.equal(invalidRoot.issues[0]?.code, 'INVALID_ROOT');

    const noisy = {
      schemaVersion: 1,
      id: 'demo',
      title: 'Agent Walkthrough',
      createdAt: '2026-12-03T12:00:00.000Z',
      updatedAt: '2026-12-03T12:00:00.000Z',
      theme: 'unknown-theme',
      frameStyle: 'browser',
      defaultViewMode: 'tour',
      steps: [
        {
          id: 'step-01',
          kind: 'diagram',
          title: 'Architecture Flow',
          diagramSvg:
            '<svg viewBox="0 0 100 50"><script>alert(1)</script><rect width="100" height="50" onclick="evil()" /></svg>',
          annotations: [],
        },
        {
          id: 'step-01',
          kind: 'image',
          title: 'Duplicate Step ID',
          media: {
            src: 'data:image/webp;base64,' + 'A'.repeat(2000),
            mimeType: 'image/webp',
            width: 1280,
            height: 720,
            alt: 'Shot',
          },
          annotations: [
            {
              id: 'r1',
              type: 'redaction',
              x: 100,
              y: 100,
              w: 1500,
              h: 500,
              mode: 'pixelate',
            },
          ],
        },
      ],
    };

    const strictRes = validateStepGuide(noisy, { fix: false });
    assert.equal(strictRes.valid, false);
    assert.ok(strictRes.issues.some(i => i.code === 'UNSAFE_SVG_CONTENT'));
    assert.ok(strictRes.issues.some(i => i.code === 'DUPLICATE_STEP_ID'));

    const fixedRes = validateStepGuide(noisy, { fix: true });
    assert.equal(fixedRes.valid, true);
    assert.ok(fixedRes.guide);
    assert.equal(fixedRes.guide.theme, 'paper-light');
    assert.equal(fixedRes.guide.steps[1]!.id, 'step-01-2');
    assert.ok(!fixedRes.guide.steps[0]!.diagramSvg!.includes('<script'));
    assert.ok(!fixedRes.guide.steps[0]!.diagramSvg!.includes('onclick'));

    const digest = createCompactDigest(fixedRes.guide);
    const digestJson = JSON.stringify(digest);
    assert.equal(digest.stepCount, 2);
    assert.deepEqual(digest.unbakedRedactionStepIds, ['step-01-2']);
    assert.ok(!digestJson.includes('AAAA'), 'Compact digest must strip raw base64 blobs');
    assert.equal(digest.steps[1]!.media?.storage, 'inline-data-uri');
  });

  it('strips dangerous SVG tags, attributes, and external URLs', () => {
    const raw = `<svg><foreignObject><div>hi</div></foreignObject><a href="javascript:alert(1)"><rect style="fill:url(https://evil.test/x.svg)" onload="bad()" width="10" height="10"/></a></svg>`;
    const { svg, modified } = sanitizeSvgMarkup(raw);
    assert.equal(modified, true);
    assert.ok(!svg.includes('foreignObject'));
    assert.ok(!svg.includes('javascript:'));
    assert.ok(!svg.includes('onload'));
    assert.ok(!svg.includes('https://evil.test'));
  });
});

describe('CSP-safe Markdown parser and themes', () => {
  it('parses headings, checklists, code blocks, and strips unsafe link protocols', () => {
    const md = [
      '# Deploy Checklist',
      '',
      'Run **npm test** and check [Docs](https://example.com) or [Bad](javascript:alert(1)).',
      '',
      '- [x] Bake PII redactions',
      '- [ ] Export single-file HTML',
      '',
      '```bash',
      'stepguide export-html demo.stepguide -o demo.html',
      '```',
    ].join('\n');

    const blocks = parseSafeMarkdown(md);
    assert.equal(blocks[0]?.type, 'heading');
    assert.equal(blocks[1]?.type, 'paragraph');
    if (blocks[1]?.type === 'paragraph') {
      const links = blocks[1].children.filter(c => c.type === 'link');
      assert.equal(links.length, 1);
      assert.equal(links[0]?.type === 'link' ? links[0].href : '', 'https://example.com');
    }
    assert.equal(blocks[2]?.type, 'list');
    if (blocks[2]?.type === 'list') {
      assert.equal(blocks[2].items[0]?.checked, true);
      assert.equal(blocks[2].items[1]?.checked, false);
    }
    assert.equal(blocks[3]?.type, 'codeBlock');
    assert.equal(isSafeHref('javascript:alert(1)'), false);
    assert.equal(isSafeHref('https://example.com'), true);
    assert.ok(stripMarkdownToPlainText(md).includes('Deploy Checklist'));
  });

  it('validates accent hex overrides when generating theme CSS vars', () => {
    const safeVars = getThemeCssVars('midnight-slate', '#10b981');
    assert.equal(safeVars['--sg-accent'], '#10b981');
    const rejectedVars = getThemeCssVars('midnight-slate', 'red; background:url(x)');
    assert.equal(rejectedVars['--sg-accent'], '#60a5fa');
    const cssBlock = serializeThemeCssBlock('warm-editorial');
    assert.ok(cssBlock.includes('color-scheme: light;'));
    assert.ok(cssBlock.includes('--sg-bg: #f8f4ec;'));
  });
});

describe('Destructive pixel-baked redaction engine', () => {
  function createSecretTestImage(width: number, height: number): Uint8ClampedArray {
    const buf = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        // Outside secret region: clean blue-gray background (40, 80, 120)
        // Inside secret region (x: 40..160, y: 20..80): high-contrast 2px alternating black/white secret bars
        const inSecret = x >= 40 && x < 160 && y >= 20 && y < 80;
        if (inSecret) {
          const isWhite = Math.floor(x / 2) % 2 === 0;
          const v = isWhite ? 255 : 0;
          buf[idx] = v;
          buf[idx + 1] = v;
          buf[idx + 2] = v;
          buf[idx + 3] = 255;
        } else {
          buf[idx] = 40;
          buf[idx + 1] = 80;
          buf[idx + 2] = 120;
          buf[idx + 3] = 255;
        }
      }
    }
    return buf;
  }

  function countHorizontalHighContrastTransitions(
    buf: Uint8ClampedArray,
    width: number,
    x0: number,
    y0: number,
    w: number,
    h: number
  ): number {
    let transitions = 0;
    for (let y = y0; y < y0 + h; y += 1) {
      for (let x = x0 + 1; x < x0 + w; x += 1) {
        const left = buf[(y * width + (x - 1)) * 4] ?? 0;
        const curr = buf[(y * width + x) * 4] ?? 0;
        if (Math.abs(curr - left) > 100) {
          transitions += 1;
        }
      }
    }
    return transitions;
  }

  it('destructively destroys high-contrast secret pixels in pixelate, solid, and blur modes while leaving exterior pixels untouched', () => {
    const width = 200;
    const height = 100;
    const source = createSecretTestImage(width, height);

    // Baseline: secret region has thousands of sharp black/white transitions
    const originalTransitions = countHorizontalHighContrastTransitions(source, width, 40, 20, 120, 60);
    assert.ok(originalTransitions > 3000, `Expected >3000 transitions, got ${originalTransitions}`);

    for (const mode of ['pixelate', 'solid', 'blur'] as const) {
      const redaction: RedactionAnnotation = {
        id: `red-${mode}`,
        type: 'redaction',
        x: 2000, // x = 40
        y: 2000, // y = 20
        w: 6000, // w = 120 -> x = 160
        h: 6000, // h = 60 -> y = 80
        mode,
        strength: 7,
      };

      const pixelRect = permilleRectToPixels(redaction, width, height);
      assert.deepEqual(pixelRect, { x: 40, y: 20, w: 120, h: 60 });

      const { data: baked, appliedRects } = applyRedactionsToRgba(
        source,
        width,
        height,
        [redaction]
      );
      assert.equal(appliedRects.length, 1);

      // 1. Secret pattern transitions must be completely destroyed (0 high-contrast edges)
      const remainingTransitions = countHorizontalHighContrastTransitions(
        baked,
        width,
        40,
        20,
        120,
        60
      );
      assert.equal(
        remainingTransitions,
        0,
        `Mode "${mode}" left ${remainingTransitions} high-contrast secret transitions!`
      );

      // 2. Pixels outside the redaction rect must remain 100% byte-identical
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const inRect = x >= 40 && x < 160 && y >= 20 && y < 80;
          if (inRect) continue;
          const idx = (y * width + x) * 4;
          assert.equal(baked[idx], source[idx]);
          assert.equal(baked[idx + 1], source[idx + 1]);
          assert.equal(baked[idx + 2], source[idx + 2]);
          assert.equal(baked[idx + 3], source[idx + 3]);
        }
      }
    }
  });

  it('strips redaction metadata after baking while preserving hotspots and marking media baked', () => {
    const step = {
      id: 'step-01',
      kind: 'image' as const,
      title: 'Enter API Token',
      media: {
        src: 'data:image/webp;base64,ORIGINAL',
        mimeType: 'image/webp' as const,
        width: 1280,
        height: 720,
        alt: 'Token screen',
      },
      annotations: [
        { id: 'ann-01', type: 'hotspot' as const, x: 5000, y: 5000, advanceOnClick: true },
        {
          id: 'ann-02',
          type: 'redaction' as const,
          x: 1000,
          y: 1000,
          w: 2000,
          h: 500,
          mode: 'pixelate' as const,
        },
      ],
    };

    const bakedStep = stripRedactionAnnotations(step, 'data:image/webp;base64,BAKED');
    assert.equal(bakedStep.media?.src, 'data:image/webp;base64,BAKED');
    assert.equal(bakedStep.media?.redactionsBaked, true);
    assert.equal(bakedStep.annotations.length, 1);
    assert.equal(bakedStep.annotations[0]?.type, 'hotspot');
  });
});

describe('Starter demos, HTML exporter, and Markdown exporter', () => {
  it('validates all 3 built-in starter demos cleanly', () => {
    assert.equal(STARTER_DEMOS.length, 3);
    for (const demo of STARTER_DEMOS) {
      const result = validateStepGuide(demo, { fix: false });
      assert.equal(
        result.valid,
        true,
        `Starter demo "${demo.id}" failed validation: ${JSON.stringify(result.issues)}`
      );
      assert.ok(demo.steps.length >= 2);
    }
  });

  it('refuses HTML and Markdown export when unbaked redactions exist', () => {
    const demo2fa = STARTER_DEMOS[0]!;
    assert.throws(
      () =>
        exportGuideToInteractiveHtml(demo2fa, {
          viewerJs: 'console.log("viewer");',
          viewerCss: 'body{}',
        }),
      UnbakedRedactionError
    );
    assert.throws(() => exportGuideToMarkdown(demo2fa), UnbakedRedactionError);
  });

  it('exports CSP-safe single-file HTML with compiled viewer.js and escaped script payloads', () => {
    const viewerJsPath = path.resolve('dist/viewer.js');
    const viewerCssPath = path.resolve('dist/viewer.css');
    assert.ok(fs.existsSync(viewerJsPath), 'dist/viewer.js should be built');
    assert.ok(fs.existsSync(viewerCssPath), 'dist/viewer.css should be built');

    const viewerJs = fs.readFileSync(viewerJsPath, 'utf8');
    const viewerCss = fs.readFileSync(viewerCssPath, 'utf8');
    // Keep standalone viewer bundle lean (< 60 KB uncompressed)
    assert.ok(
      viewerJs.length < 60_000,
      `Expected compact viewer.js < 60KB, got ${viewerJs.length} bytes`
    );

    const bakedGuide: StepGuideV1 = structuredClone(STARTER_DEMOS[1]!);
    bakedGuide.steps[0]!.bodyMarkdown =
      'Testing breakout attempt: </script><script>alert("xss")</script>';

    const html = exportGuideToInteractiveHtml(bakedGuide, {
      viewerJs,
      viewerCss,
    });

    assert.ok(html.includes('Content-Security-Policy'));
    assert.ok(html.includes("default-src 'none'"));
    assert.ok(html.includes('id="stepguide-data"'));
    assert.ok(
      !html.includes('<script>alert("xss")</script>'),
      'Script tag breakout payload must be escaped'
    );
    assert.ok(html.includes('<\\/script>'));
    assert.equal(
      escapeJsonForScriptTag('{"x":"</script><!--"}'),
      '{"x":"<\\/script><\\!--"}'
    );
    assert.ok(!html.includes('"type":"redaction"'));
  });

  it('exports clean Markdown with extracted relative assets and hotspot click targets', () => {
    const checkoutDemo = STARTER_DEMOS[1]!;
    const result = exportGuideToMarkdown(checkoutDemo, {
      assetMode: 'relative',
      assetsDir: './guide-assets',
    });

    assert.ok(result.markdown.includes('# Reproduce & Fix Checkout 504 Timeout'));
    assert.ok(result.markdown.includes('**Click target:** Click Complete Order'));
    assert.ok(result.markdown.includes('```bash'));
    assert.ok(result.markdown.includes('!['));
    assert.ok(result.markdown.includes('./guide-assets/step-01.svg'));
    assert.ok(result.markdown.includes('./guide-assets/step-03.svg'));
    assert.equal(result.assets.length, 2);
  });
});

describe('Optional zero-backend AI Assist', () => {
  const demoConfig = createDefaultAiConfig('demo');

  it('extracts JSON objects cleanly from fenced or plain LLM responses', () => {
    const fenced = 'Here is your JSON:\n```json\n{"title":"Clean Title","count":3}\n```';
    const parsed = extractJsonObject<{ title: string; count: number }>(fenced);
    assert.deepEqual(parsed, { title: 'Clean Title', count: 3 });
  });

  it('polishes step copy deterministically offline in Demo mode', async () => {
    const step = structuredClone(STARTER_DEMOS[0]!.steps[0]!);
    step.title = 'step 1: click security settings.';
    step.bodyMarkdown = '';
    const polished = await polishStepCopy(step, 'Admin Guide', demoConfig);
    assert.equal(polished.title, 'Click security settings');
    assert.ok(polished.bodyMarkdown.includes('Click Security & 2FA'));
    assert.ok(polished.callout?.text.includes('redacted'));
  });

  it('rewrites guide for target audience while preserving screenshots, hotspots, and redactions', async () => {
    const original = structuredClone(STARTER_DEMOS[0]!);
    const rewritten = await rewriteGuideForAudience(original, 'customer-help', demoConfig);
    assert.ok(rewritten.title.startsWith('How to: '));
    assert.equal(rewritten.steps.length, original.steps.length);
    for (let i = 0; i < original.steps.length; i += 1) {
      assert.deepEqual(rewritten.steps[i]!.media, original.steps[i]!.media);
      assert.deepEqual(rewritten.steps[i]!.annotations, original.steps[i]!.annotations);
    }
  });

  it('drafts a valid mixed-media .stepguide from a raw outline', async () => {
    const outline = [
      'Deploy Staging Hotfix',
      '- Open Admin Dashboard and pause background queue',
      '- Run `npm run migrate:staging` in terminal',
      '- Confirm all healthchecks pass before resuming traffic',
    ].join('\n');

    const drafted = await draftGuideFromOutline(outline, demoConfig);
    const validated = validateStepGuide(drafted, { fix: false });
    assert.equal(validated.valid, true);
    assert.equal(drafted.title, 'Deploy Staging Hotfix');
    assert.equal(drafted.steps.length, 3);
    assert.equal(drafted.steps[0]!.kind, 'image');
    assert.equal(drafted.steps[1]!.kind, 'code');
    assert.equal(drafted.steps[1]!.codeBlock?.code, 'npm run migrate:staging');
    assert.equal(drafted.steps[2]!.kind, 'note');
  });
});

describe('Zero-dependency Agent CLI (dist/cli.js)', () => {
  it('creates a guide, adds mixed-media steps, inspects compactly, validates, and exports HTML & Markdown', () => {
    const cliPath = path.resolve('dist/cli.js');
    assert.ok(fs.existsSync(cliPath), 'dist/cli.js must be built');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-cli-'));
    try {
      const guideFile = path.join(tmpDir, 'agent-demo.stepguide');
      const svgAsset = path.join(tmpDir, 'screen.svg');
      const outHtml = path.join(tmpDir, 'agent-demo.html');
      const outMd = path.join(tmpDir, 'agent-demo.md');

      fs.writeFileSync(
        svgAsset,
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#1e293b"/></svg>',
        'utf8'
      );

      // 1. create
      execFileSync(process.execPath, [
        cliPath,
        'create',
        guideFile,
        '--title',
        'CLI Authored Guide',
        '--theme',
        'midnight-slate',
      ]);
      assert.ok(fs.existsSync(guideFile));

      // 2. add-step (image with hotspot + highlight)
      execFileSync(process.execPath, [
        cliPath,
        'add-step',
        guideFile,
        '--title',
        'Click Deploy Button',
        '--image',
        svgAsset,
        '--hotspot',
        '5000,4000:Click Deploy',
        '--highlight',
        '4200,3500,1600,1000:green',
        '--note',
        'Trigger a clean staging rollout.',
      ]);

      // 3. add-step (code step)
      execFileSync(process.execPath, [
        cliPath,
        'add-step',
        guideFile,
        '--kind',
        'code',
        '--title',
        'Verify Rollout Status',
        '--lang',
        'bash',
        '--code',
        'curl -sf https://staging.example.com/healthz',
      ]);

      // 4. inspect --compact
      const inspectOut = execFileSync(
        process.execPath,
        [cliPath, 'inspect', guideFile, '--compact'],
        { encoding: 'utf8' }
      );
      const digest = JSON.parse(inspectOut) as {
        title: string;
        stepCount: number;
        steps: Array<{ kind: string; hotspotCount: number }>;
      };
      assert.equal(digest.title, 'CLI Authored Guide');
      assert.equal(digest.stepCount, 2);
      assert.equal(digest.steps[0]?.hotspotCount, 1);
      assert.equal(digest.steps[1]?.kind, 'code');

      // 5. validate
      const validateOut = execFileSync(
        process.execPath,
        [cliPath, 'validate', guideFile],
        { encoding: 'utf8' }
      );
      assert.equal(JSON.parse(validateOut).valid, true);

      // 6. export-html (auto-inlining sidecar ./screen.svg)
      execFileSync(process.execPath, [cliPath, 'export-html', guideFile, '-o', outHtml]);
      const html = fs.readFileSync(outHtml, 'utf8');
      assert.ok(html.includes('CLI Authored Guide'));
      assert.ok(html.includes('data:image/svg+xml'));
      assert.ok(html.includes('Content-Security-Policy'));

      // 7. export-md
      execFileSync(process.execPath, [cliPath, 'export-md', guideFile, '-o', outMd]);
      const md = fs.readFileSync(outMd, 'utf8');
      assert.ok(md.includes('# CLI Authored Guide'));
      assert.ok(md.includes('**Click target:** Click Deploy'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
