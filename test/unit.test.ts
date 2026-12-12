import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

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
import { BUILT_IN_HELP_GUIDES } from '../src/core/helpGuides.js';
import {
  type BeforeInstallPromptEventLike,
  clearCapturedInstallPrompt,
  getCapturedInstallPrompt,
  getPwaInstalledState,
  initEarlyPwaCapture,
  isIosDevice,
  isRunningStandalone,
  loadInstallBannerDismissed,
  resetPwaInstallStateForTests,
  saveInstallBannerDismissed,
  subscribePwaInstallState,
} from '../src/core/pwaInstall.js';
import { WORKFLOW_TEMPLATES } from '../src/core/templates.js';
import {
  createCompactDigest,
  createFullDigest,
  lintStepGuide,
  sanitizeSvgMarkup,
  validateStepGuide,
} from '../src/core/validate.js';
import {
  isSafeHref,
  parseSafeMarkdown,
  stripMarkdownToPlainText,
} from '../src/core/safeMarkdown.js';
import {
  annotationMarkerId,
  getThemeCssVars,
  normalizeAnnotationColor,
  resolveAnnotationColor,
  serializeThemeCssBlock,
} from '../src/core/themes.js';
import {
  applyRedactionsToRgba,
  permilleRectToPixels,
  stripRedactionAnnotations,
} from '../src/media/redactPixels.js';
import {
  POLAR_ORGANIZATION_ID,
  PRO_CHECKOUT_URL,
  activateProLicenseKey,
  validatePolarLicenseKey,
  verifyProLicenseKey,
} from '../src/core/license.js';
import { tokenizeCode } from '../src/core/syntaxHighlight.js';
import { exportGuideToDocxBytes } from '../src/export/docxExporter.js';
import { exportGuideToPptxBytes } from '../src/export/pptxExporter.js';
import {
  type EncryptedGuideEnvelope,
  UnbakedRedactionError,
  decryptGuidePayload,
  escapeJsonForScriptTag,
  exportGuideToEncryptedHtml,
  exportGuideToInteractiveHtml,
} from '../src/export/htmlExporter.js';
import {
  buildComplianceReceipt,
  sha256Hex,
} from '../src/core/complianceReceipt.js';
import {
  BUILT_IN_REDACTION_MASKS,
  applyRedactionMaskToGuide,
} from '../src/core/redactionMasks.js';
import {
  applyRunbookVariables,
  extractRunbookVariables,
  parseKeyValueVariables,
} from '../src/core/runbookVars.js';
import {
  computeFrameDiffScore,
  selectSceneChangeIndices,
} from '../src/media/screenCaptureSession.js';
import { exportGuideToMarkdown } from '../src/export/markdownExporter.js';
import {
  draftGuideFromOutline,
  extractJsonObject,
  polishStepCopy,
  rewriteGuideForAudience,
} from '../src/ai/guideAssist.js';
import { createDefaultAiConfig } from '../src/ai/providers.js';
import {
  hydrateSidecarMedia,
  restoreSidecarMedia,
} from '../src/vscode/sidecarBridge.js';
import {
  applyLmEditOps,
  resolveWorkspaceFilePath,
} from '../src/vscode/lmOps.js';
import { isWebviewToExtensionMessage } from '../src/vscode/protocol.js';
import { decodePngToRgba, encodeRgbaToPng } from '../src/media/nodePngCodec.js';
import { bakeStepGuideRedactionsInNode } from '../src/media/nodeRedactionBaker.js';
import { extractDominantBrandColorFromRgba } from '../src/media/colorSampler.js';
import {
  compareNaturalPaths,
  filenameToStepTitle,
  readImageBundleFromZip,
  readZipArchive,
} from '../src/media/zipReader.js';
import { buildZipArchive, crc32 } from '../src/export/zipWriter.js';
import {
  parseStyleTokensInput,
  sanitizeBrandLogoSrc,
  serializeBrandKitFile,
  validateBrandKitImport,
} from '../src/core/styleImport.js';
import { handleMcpRequest } from '../src/mcp/mcpServer.js';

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

  it('injects xmlns on svg, warns on empty diagram steps, and builds full single-step digests without data URIs', () => {
    const injected = sanitizeSvgMarkup("<svg viewBox='0 0 10 10'><rect width='10' height='10'/></svg>");
    assert.ok(injected.svg.includes('xmlns="http://www.w3.org/2000/svg"'));

    const emptyDiagramGuide = createEmptyGuide({ title: 'Diagram Warning Check' });
    emptyDiagramGuide.steps.push({
      id: 'step-01',
      kind: 'diagram',
      title: 'Missing SVG',
      annotations: [],
    });
    const validation = validateStepGuide(emptyDiagramGuide, { fix: false });
    assert.ok(validation.issues.some(i => i.code === 'DIAGRAM_STEP_WITHOUT_SVG' && i.severity === 'warning'));

    const twoStepGuide = createEmptyGuide({ title: 'Full Digest Check' });
    twoStepGuide.steps.push(
      {
        id: 'step-01',
        kind: 'image',
        title: 'Inspect Target',
        bodyMarkdown: 'Full markdown instructions for **step one**.',
        callout: { tone: 'tip', text: 'Use keyboard shortcuts' },
        codeBlock: { language: 'bash', code: 'echo "hello"', caption: 'Check output' },
        media: {
          src: 'data:image/png;base64,' + 'B'.repeat(256),
          mimeType: 'image/png',
          width: 800,
          height: 600,
          alt: 'Screenshot',
        },
        annotations: [],
      },
      {
        id: 'step-02',
        kind: 'note',
        title: 'Summary',
        bodyMarkdown: 'Second step copy',
        annotations: [],
      }
    );

    const fullDigest = createFullDigest(twoStepGuide, 'step-01');
    assert.equal(fullDigest.stepCount, 2);
    assert.equal(fullDigest.steps.length, 1);
    assert.equal(fullDigest.steps[0]?.id, 'step-01');
    assert.equal(fullDigest.steps[0]?.bodyMarkdown, 'Full markdown instructions for **step one**.');
    assert.deepEqual(fullDigest.steps[0]?.callout, { tone: 'tip', text: 'Use keyboard shortcuts' });
    assert.deepEqual(fullDigest.steps[0]?.codeBlock, {
      language: 'bash',
      code: 'echo "hello"',
      caption: 'Check output',
    });
    assert.ok(fullDigest.steps[0]?.media?.src.startsWith('[inline-data-uri:'));
    assert.ok(!JSON.stringify(fullDigest).includes('BBBB'));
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

  it('includes contrast vars across all 4 themes and computes dynamic accent contrast from luminance', () => {
    for (const themeId of ['paper-light', 'midnight-slate', 'warm-editorial', 'high-contrast'] as const) {
      const vars = getThemeCssVars(themeId);
      assert.ok(vars['--sg-hotspot-contrast'], `${themeId} must define --sg-hotspot-contrast`);
      assert.ok(vars['--sg-green-contrast'], `${themeId} must define --sg-green-contrast`);
    }
    assert.equal(getThemeCssVars('high-contrast')['--sg-hotspot-contrast'], '#000000');
    assert.equal(getThemeCssVars('high-contrast')['--sg-green-contrast'], '#000000');
    assert.equal(getThemeCssVars('midnight-slate')['--sg-hotspot-contrast'], '#0b1220');
    assert.equal(getThemeCssVars('midnight-slate')['--sg-green-contrast'], '#0b1220');

    assert.equal(getThemeCssVars('paper-light', '#facc15')['--sg-accent-contrast'], '#0b1220');
    assert.equal(getThemeCssVars('paper-light', '#1e3a8a')['--sg-accent-contrast'], '#ffffff');
  });

  it('parses underscore _italic_ tokens without splitting snake_case_identifier', () => {
    const blocks = parseSafeMarkdown('Use _italic_ emphasis with snake_case_identifier intact.');
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0]?.type, 'paragraph');
    if (blocks[0]?.type === 'paragraph') {
      const emNodes = blocks[0].children.filter(c => c.type === 'em');
      assert.equal(emNodes.length, 1);
      assert.deepEqual(emNodes[0], {
        type: 'em',
        children: [{ type: 'text', text: 'italic' }],
      });
      const textNodes = blocks[0].children.filter(c => c.type === 'text');
      assert.ok(textNodes.some(t => t.type === 'text' && t.text.includes('snake_case_identifier')));
    }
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
  it('validates all 3 built-in starter demos and 4 starter templates cleanly', () => {
    assert.equal(STARTER_DEMOS.length, 3);
    assert.ok(STARTER_DEMOS[0]!.steps.length >= 7, 'Flagship demo should have at least 7 steps');
    for (const demo of STARTER_DEMOS) {
      const result = validateStepGuide(demo, { fix: false });
      assert.equal(
        result.valid,
        true,
        `Starter demo "${demo.id}" failed validation: ${JSON.stringify(result.issues)}`
      );
      assert.ok(demo.steps.length >= 4);
    }
    assert.equal(WORKFLOW_TEMPLATES.length, 4);
    for (const tpl of WORKFLOW_TEMPLATES) {
      const created = tpl.create();
      const result = validateStepGuide(created, { fix: false });
      assert.equal(
        result.valid,
        true,
        `Starter template "${tpl.id}" failed validation: ${JSON.stringify(result.issues)}`
      );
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
    // Keep standalone viewer bundle lean (< 95 KB uncompressed with v0.3.3 step widgets)
    assert.ok(
      viewerJs.length < 95_000,
      `Expected compact viewer.js < 95KB, got ${viewerJs.length} bytes`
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
    const expenseDemo = STARTER_DEMOS[0]!;
    const result = exportGuideToMarkdown(expenseDemo, {
      assetMode: 'relative',
      assetsDir: './guide-assets',
      allowUnbakedRedactions: true,
    });

    assert.ok(result.markdown.includes('# Submit a Travel Expense Report'));
    assert.ok(result.markdown.includes('**Click target:** Click + New Expense Report'));
    assert.ok(result.markdown.includes('!['));
    assert.ok(result.markdown.includes('./guide-assets/step-01.svg'));
    assert.ok(result.markdown.includes('./guide-assets/step-07.svg'));
    assert.ok(result.markdown.includes('./guide-assets/step-08-travel-itemized-template.csv'));
    assert.equal(result.assets.length, 6);
  });

  it('exports callout annotations and sanitizes diagramSvg in Markdown export', () => {
    const guide = createEmptyGuide({ title: 'Markdown Diagram Security' });
    guide.steps.push({
      id: 'step-01',
      kind: 'diagram',
      title: 'Pipeline Diagram',
      diagramSvg:
        '<svg viewBox="0 0 10 10"><script>alert(1)</script><rect onclick="evil()" width="10" height="10"/></svg>',
      annotations: [
        {
          id: 'co-01',
          type: 'callout',
          x: 4000,
          y: 4000,
          text: 'Inspect retry budget',
        },
      ],
    });

    const result = exportGuideToMarkdown(guide, {
      assetMode: 'relative',
      assetsDir: './assets',
    });
    assert.ok(result.markdown.includes('**Note:** Inspect retry budget'));
    assert.equal(result.assets.length, 1);
    const commaIdx = result.assets[0]!.dataUrl.indexOf(',');
    assert.ok(commaIdx > 0);
    const exportedSvg = decodeURIComponent(result.assets[0]!.dataUrl.slice(commaIdx + 1));
    assert.ok(exportedSvg.includes('xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(!exportedSvg.includes('<script'));
    assert.ok(!exportedSvg.includes('onclick'));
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
    const polished = await polishStepCopy(step, 'Expense Guide', demoConfig);
    assert.equal(polished.title, 'Click security settings');
    assert.ok(polished.bodyMarkdown.includes('Click + New Expense Report'));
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

  it('supports minimal frames, callout/svg steps, full single-step inspect, batch edit ops, and sidecar Markdown asset export', () => {
    const cliPath = path.resolve('dist/cli.js');
    assert.ok(fs.existsSync(cliPath), 'dist/cli.js must be built');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-cli-track1-'));
    try {
      const guideFile = path.join(tmpDir, 'track1.stepguide');
      const svgAsset = path.join(tmpDir, 'sidecar-screen.svg');
      const opsFile = path.join(tmpDir, 'ops.json');
      const outMd = path.join(tmpDir, 'exported', 'guide.md');

      fs.writeFileSync(
        svgAsset,
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450"><rect width="800" height="450" fill="#0f172a"/></svg>',
        'utf8'
      );

      // 1. create --frame minimal
      execFileSync(process.execPath, [
        cliPath,
        'create',
        guideFile,
        '--title',
        'Track 1 CLI Guide',
        '--frame',
        'minimal',
      ]);
      const created = JSON.parse(fs.readFileSync(guideFile, 'utf8')) as StepGuideV1;
      assert.equal(created.frameStyle, 'minimal');

      // 2. add-step with sidecar image, hotspot, highlight, callout, note, and code
      execFileSync(process.execPath, [
        cliPath,
        'add-step',
        guideFile,
        '--title',
        'Keyboard Navigation',
        '--image',
        svgAsset,
        '--hotspot',
        '5000,4000:Next Step',
        '--highlight',
        '1000,1000,2000,2000:amber',
        '--callout',
        'tip:Use keyboard',
        '--note',
        'Full markdown body for step one.',
        '--code',
        'echo ok',
        '--lang',
        'bash',
      ]);

      // 3. add-step --svg
      execFileSync(process.execPath, [
        cliPath,
        'add-step',
        guideFile,
        '--title',
        'Inline Diagram',
        '--svg',
        "<svg viewBox='0 0 10 10'><rect width='10' height='10'/></svg>",
      ]);

      // 4. inspect --full --step step-01
      const inspectOut = execFileSync(
        process.execPath,
        [cliPath, 'inspect', guideFile, '--full', '--step', 'step-01'],
        { encoding: 'utf8' }
      );
      const fullDigest = JSON.parse(inspectOut) as {
        stepCount: number;
        steps: Array<{
          id: string;
          bodyMarkdown?: string;
          callout?: { tone: string; text: string };
          codeBlock?: { language: string; code: string };
          media?: { src: string };
          annotations: Array<{ id: string; type: string }>;
        }>;
      };
      assert.equal(fullDigest.stepCount, 2);
      assert.equal(fullDigest.steps.length, 1);
      assert.equal(fullDigest.steps[0]?.id, 'step-01');
      assert.equal(fullDigest.steps[0]?.bodyMarkdown, 'Full markdown body for step one.');
      assert.deepEqual(fullDigest.steps[0]?.callout, { tone: 'tip', text: 'Use keyboard' });
      assert.equal(fullDigest.steps[0]?.codeBlock?.code, 'echo ok');
      assert.equal(fullDigest.steps[0]?.media?.src, './sidecar-screen.svg');
      assert.equal(fullDigest.steps[0]?.annotations.length, 2);

      // 5. edit --ops (deleteAnnotation + reorderSteps)
      const highlightAnn = fullDigest.steps[0]?.annotations.find(a => a.type === 'highlight');
      assert.ok(highlightAnn);
      fs.writeFileSync(
        opsFile,
        JSON.stringify([
          { op: 'deleteAnnotation', stepId: 'step-01', annotationId: highlightAnn.id },
          { op: 'reorderSteps', order: ['step-02', 'step-01'] },
        ]),
        'utf8'
      );
      execFileSync(process.execPath, [cliPath, 'edit', guideFile, '--ops', opsFile]);

      const edited = JSON.parse(fs.readFileSync(guideFile, 'utf8')) as StepGuideV1;
      assert.deepEqual(
        edited.steps.map(s => s.id),
        ['step-02', 'step-01']
      );
      assert.ok(edited.steps[0]?.diagramSvg?.includes('xmlns="http://www.w3.org/2000/svg"'));
      assert.equal(edited.steps[1]?.annotations.length, 1);
      assert.equal(edited.steps[1]?.annotations[0]?.type, 'hotspot');

      // 6. export-md on sidecar .stepguide writes assets and valid relative links
      const exportOut = execFileSync(
        process.execPath,
        [cliPath, 'export-md', guideFile, '-o', outMd, '--assets-dir', './md-assets'],
        { encoding: 'utf8' }
      );
      const exportResult = JSON.parse(exportOut) as { ok: boolean; assetsWritten: number };
      assert.equal(exportResult.ok, true);
      assert.equal(exportResult.assetsWritten, 2);

      const md = fs.readFileSync(outMd, 'utf8');
      assert.ok(md.includes('> **Tip:** Use keyboard'));
      assert.ok(md.includes('(./md-assets/step-02.svg)'));
      assert.ok(md.includes('(./md-assets/step-01.svg)'));
      assert.ok(fs.existsSync(path.join(path.dirname(outMd), 'md-assets', 'step-02.svg')));
      assert.ok(fs.existsSync(path.join(path.dirname(outMd), 'md-assets', 'step-01.svg')));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('VS Code Extension sidecar bridge, protocol, LM ops, and bundles', () => {
  it('hydrates sidecar assets for webview editing and restores unchanged relative paths on save', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-vscode-sidecar-'));
    try {
      const assetsDir = path.join(tmpDir, 'assets');
      fs.mkdirSync(assetsDir, { recursive: true });
      fs.writeFileSync(
        path.join(assetsDir, 'step-01.svg'),
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><rect width="100" height="60" fill="#2563eb"/></svg>',
        'utf8'
      );

      const guide = createEmptyGuide({ title: 'Sidecar Guide' });
      guide.steps.push({
        id: 'step-01',
        kind: 'image',
        title: 'Open Panel',
        media: {
          src: './assets/step-01.svg',
          mimeType: 'image/svg+xml',
          width: 100,
          height: 60,
          alt: 'Panel',
        },
        annotations: [],
      });

      const hydrated = hydrateSidecarMedia(guide, tmpDir, { allowedRootDir: tmpDir });
      assert.equal(hydrated.missingAssets.length, 0);
      assert.ok(hydrated.guide.steps[0]?.media?.src.startsWith('data:image/svg+xml;charset=utf-8,'));

      // Unchanged image restores back to ./assets/step-01.svg
      const restored = restoreSidecarMedia(hydrated.guide, hydrated.sidecarMap);
      assert.equal(restored.steps[0]?.media?.src, './assets/step-01.svg');

      // Replaced/baked image keeps its new data URI
      const bakedCopy = structuredClone(hydrated.guide);
      bakedCopy.steps[0]!.media!.src = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4';
      const restoredBaked = restoreSidecarMedia(bakedCopy, hydrated.sidecarMap);
      assert.equal(restoredBaked.steps[0]?.media?.src, 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4');

      // Path escape is rejected
      const escapeGuide = createEmptyGuide({ title: 'Escape Test' });
      escapeGuide.steps.push({
        id: 'step-01',
        kind: 'image',
        title: 'Bad Path',
        media: {
          src: '../../etc/passwd',
          mimeType: 'image/png',
          width: 100,
          height: 60,
          alt: 'Bad',
        },
        annotations: [],
      });
      const escaped = hydrateSidecarMedia(escapeGuide, tmpDir, { allowedRootDir: tmpDir });
      assert.deepEqual(escaped.missingAssets, ['../../etc/passwd']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('applies VS Code LM edit ops cleanly and enforces workspace path boundaries', () => {
    const base = createEmptyGuide({ title: 'Initial Guide' });
    const updated = applyLmEditOps(base, [
      { op: 'updateMeta', title: 'Agent Walkthrough', author: 'Copilot', frameStyle: 'minimal' },
      { op: 'addStep', id: 'step-01', kind: 'note', title: 'Overview', bodyMarkdown: 'Start here.' },
      {
        op: 'addStep',
        id: 'step-02',
        kind: 'code',
        title: 'Run Build',
        codeBlock: { language: 'bash', code: 'npm run build' },
      },
      {
        op: 'addAnnotation',
        stepId: 'step-01',
        annotation: { type: 'callout', x: 5000, y: 5000, text: 'Key point' },
      },
      { op: 'reorderSteps', order: ['step-02', 'step-01'] },
    ]);

    assert.equal(updated.title, 'Agent Walkthrough');
    assert.equal(updated.author, 'Copilot');
    assert.equal(updated.frameStyle, 'minimal');
    assert.deepEqual(
      updated.steps.map(s => s.id),
      ['step-02', 'step-01']
    );
    assert.equal(updated.steps[1]?.annotations.length, 1);

    const workspaceRoot = path.resolve('/tmp/fake-workspace');
    const okPath = resolveWorkspaceFilePath('docs/demo.stepguide', [workspaceRoot]);
    assert.equal(okPath.absPath, path.join(workspaceRoot, 'docs', 'demo.stepguide'));
    assert.throws(() => resolveWorkspaceFilePath('../secret.stepguide', [workspaceRoot]));

    assert.equal(isWebviewToExtensionMessage({ type: 'ready' }), true);
    assert.equal(isWebviewToExtensionMessage({ type: 'copyText', requestId: '1', text: 'hi' }), true);
    assert.equal(isWebviewToExtensionMessage({ type: 'unknown' }), false);
  });

  it('builds dist/extension.cjs and dist/vscode/webview.js cleanly', () => {
    const extBundle = path.resolve('dist/extension.cjs');
    const webviewBundle = path.resolve('dist/vscode/webview.js');
    const webviewCss = path.resolve('dist/vscode/app.css');
    assert.ok(fs.existsSync(extBundle), 'dist/extension.cjs must exist');
    assert.ok(fs.existsSync(webviewBundle), 'dist/vscode/webview.js must exist');
    assert.ok(fs.existsSync(webviewCss), 'dist/vscode/app.css must exist');
    assert.ok(fs.statSync(extBundle).size > 1000);
    assert.ok(fs.statSync(webviewBundle).size > 1000);
  });
});

describe('Phase 3: StepFileRef, pure-Node PNG redaction baking, and stdio MCP server', () => {
  it('canonicalizes valid fileRef metadata and rejects path traversal in fileRef.path', () => {
    const guide = createEmptyGuide({ title: 'Code Walkthrough' });
    guide.steps.push({
      id: 'step-01',
      kind: 'code',
      title: 'Check auth middleware',
      codeBlock: { language: 'ts', code: 'verifyToken(req);' },
      annotations: [],
      metadata: {
        source: 'agent',
        fileRef: {
          path: 'src\\auth\\middleware.ts',
          startLine: 12.4,
          endLine: 34.7,
          symbol: 'verifyToken',
        },
      },
    });
    const res = validateStepGuide(guide, { fix: true });
    assert.equal(res.valid, true);
    assert.deepEqual(res.guide?.steps[0]?.metadata?.fileRef, {
      path: 'src/auth/middleware.ts',
      startLine: 12,
      endLine: 35,
      symbol: 'verifyToken',
    });

    const badGuide = structuredClone(guide);
    badGuide.steps[0]!.metadata!.fileRef!.path = '../etc/passwd';
    const strictBad = validateStepGuide(badGuide, { fix: false });
    assert.equal(strictBad.valid, false);
    assert.ok(strictBad.issues.some(i => i.code === 'UNSAFE_FILE_REF_PATH'));
  });

  it('decodes, destructively bakes PNG redactions in pure Node, and re-encodes valid PNGs', () => {
    const w = 100;
    const h = 80;
    const rgba = new Uint8ClampedArray(w * h * 4);
    // High-contrast vertical stripes inside x=20..79, y=20..59; flat blue outside
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (x >= 20 && x < 80 && y >= 20 && y < 60) {
          const white = x % 2 === 0 ? 255 : 0;
          rgba[i] = white;
          rgba[i + 1] = white;
          rgba[i + 2] = white;
          rgba[i + 3] = 255;
        } else {
          rgba[i] = 37;
          rgba[i + 1] = 99;
          rgba[i + 2] = 235;
          rgba[i + 3] = 255;
        }
      }
    }

    const pngBuf = encodeRgbaToPng(rgba, w, h);
    const dataUrl = `data:image/png;base64,${pngBuf.toString('base64')}`;

    const guide = createEmptyGuide({ title: 'Node Redaction Test' });
    guide.steps.push({
      id: 'step-01',
      kind: 'image',
      title: 'Sensitive Screen',
      media: {
        src: dataUrl,
        mimeType: 'image/png',
        width: w,
        height: h,
        alt: 'Screen',
      },
      annotations: [
        {
          id: 'rd-01',
          type: 'redaction',
          x: 2000,
          y: 2500,
          w: 6000,
          h: 5000,
          mode: 'solid',
        },
      ],
    });

    const baked = bakeStepGuideRedactionsInNode(guide);
    assert.deepEqual(baked.bakedStepIds, ['step-01']);
    assert.equal(baked.guide.steps[0]?.media?.redactionsBaked, true);
    assert.equal(baked.guide.steps[0]?.annotations.length, 0);

    const outPrefix = 'data:image/png;base64,';
    const outSrc = baked.guide.steps[0]!.media!.src;
    assert.ok(outSrc.startsWith(outPrefix));
    const decoded = decodePngToRgba(Buffer.from(outSrc.slice(outPrefix.length), 'base64'));
    assert.equal(decoded.width, w);
    assert.equal(decoded.height, h);

    // Interior stripes destroyed (uniform solid color)
    const interiorIdxA = (40 * w + 40) * 4;
    const interiorIdxB = (40 * w + 41) * 4;
    assert.equal(decoded.rgba[interiorIdxA], decoded.rgba[interiorIdxB]);

    // Exterior pixel untouched (blue)
    const extIdx = (5 * w + 5) * 4;
    assert.equal(decoded.rgba[extIdx], 37);
    assert.equal(decoded.rgba[extIdx + 1], 99);
    assert.equal(decoded.rgba[extIdx + 2], 235);
  });

  it('handles MCP initialize, tools/list, create, edit with fileRef, read, and baked HTML export', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-mcp-'));
    try {
      // Create a tiny real PNG asset on disk
      const rgba = new Uint8ClampedArray(40 * 30 * 4).fill(255);
      fs.writeFileSync(path.join(tmpDir, 'shot.png'), encodeRgbaToPng(rgba, 40, 30));

      const initResp = handleMcpRequest(
        { jsonrpc: '2.0', id: 1, method: 'initialize' },
        tmpDir
      );
      assert.ok(initResp?.result);

      const listResp = handleMcpRequest(
        { jsonrpc: '2.0', id: 2, method: 'tools/list' },
        tmpDir
      );
      const listedTools = (listResp?.result as { tools: Array<{ name: string }> }).tools;
      assert.deepEqual(
        listedTools.map(t => t.name),
        [
          'stepguide_read',
          'stepguide_create',
          'stepguide_edit',
          'stepguide_import_images',
          'stepguide_validate',
          'stepguide_export',
        ]
      );

      // Create guide with image + fileRef via MCP
      const createResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'stepguide_create',
            arguments: {
              filePath: 'walkthrough.stepguide',
              title: 'MCP Auth Walkthrough',
              steps: [
                {
                  title: 'Inspect Login Screen',
                  imagePath: './shot.png',
                  fileRef: { path: 'src/login.ts', startLine: 10, endLine: 25, symbol: 'login' },
                },
              ],
            },
          },
        },
        tmpDir
      );
      assert.ok(!((createResp?.result as { isError?: boolean }).isError));

      // Add a redaction via stepguide_edit
      const editResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: {
            name: 'stepguide_edit',
            arguments: {
              filePath: 'walkthrough.stepguide',
              operations: [
                {
                  op: 'addAnnotation',
                  stepId: 'step-01',
                  annotation: {
                    type: 'redaction',
                    x: 1000,
                    y: 1000,
                    w: 4000,
                    h: 4000,
                    mode: 'pixelate',
                  },
                },
              ],
            },
          },
        },
        tmpDir
      );
      assert.ok(!((editResp?.result as { isError?: boolean }).isError));

      // Read full digest and verify auto-detected PNG dimensions (40x30) + fileRef
      const readResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: {
            name: 'stepguide_read',
            arguments: { filePath: 'walkthrough.stepguide', includeFull: true },
          },
        },
        tmpDir
      );
      const readPayload = JSON.parse(
        (readResp?.result as { content: Array<{ text: string }> }).content[0]!.text
      ) as {
        steps: Array<{
          media?: { width: number; height: number };
          metadata?: { fileRef?: { path: string; startLine: number } };
        }>;
      };
      assert.equal(readPayload.steps[0]?.media?.width, 40);
      assert.equal(readPayload.steps[0]?.media?.height, 30);
      assert.equal(readPayload.steps[0]?.metadata?.fileRef?.path, 'src/login.ts');
      assert.equal(readPayload.steps[0]?.metadata?.fileRef?.startLine, 10);

      // Export with bakeRedactions: true succeeds autonomously!
      const expResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: {
            name: 'stepguide_export',
            arguments: {
              filePath: 'walkthrough.stepguide',
              format: 'html',
              outputPath: 'walkthrough.html',
              bakeRedactions: true,
            },
          },
        },
        tmpDir
      );
      const expResult = expResp?.result as { isError?: boolean; content: Array<{ text: string }> };
      assert.ok(!expResult.isError, `Expected clean baked export, got: ${expResult.content[0]?.text}`);
      const expData = JSON.parse(expResult.content[0]!.text) as { bakedStepIds: string[] };
      assert.deepEqual(expData.bakedStepIds, ['step-01']);

      const html = fs.readFileSync(path.join(tmpDir, 'walkthrough.html'), 'utf8');
      assert.ok(html.includes('Content-Security-Policy'));
      assert.ok(!html.includes('"type":"redaction"'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('resolves workspace-relative imagePath dimensions, creates 1-pass annotations, and replaces screenshots without losing annotations', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-1pass-'));
    try {
      const shotsDir = path.join(tmpDir, 'shots');
      fs.mkdirSync(shotsDir, { recursive: true });
      fs.writeFileSync(
        path.join(shotsDir, 'wide.png'),
        encodeRgbaToPng(new Uint8ClampedArray(160 * 90 * 4).fill(200), 160, 90)
      );
      fs.writeFileSync(
        path.join(shotsDir, 'tall.png'),
        encodeRgbaToPng(new Uint8ClampedArray(80 * 120 * 4).fill(120), 80, 120)
      );

      // 1. Nested guide passes workspace-relative imagePath + inline annotations in one call
      const createResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 10,
          method: 'tools/call',
          params: {
            name: 'stepguide_create',
            arguments: {
              filePath: 'docs/install.stepguide',
              title: 'Install Extension',
              steps: [
                {
                  title: 'Click Install',
                  imagePath: 'shots/wide.png',
                  annotations: [
                    { type: 'hotspot', x: 5000, y: 4200, label: 'Click Install', advanceOnClick: true },
                    { type: 'callout', x: 6200, y: 2800, text: 'Restart VS Code' },
                  ],
                },
              ],
            },
          },
        },
        tmpDir
      );
      assert.ok(!((createResp?.result as { isError?: boolean }).isError));

      const created = JSON.parse(
        fs.readFileSync(path.join(tmpDir, 'docs/install.stepguide'), 'utf8')
      ) as StepGuideV1;
      assert.equal(created.steps[0]?.media?.src, '../shots/wide.png');
      assert.equal(created.steps[0]?.media?.width, 160);
      assert.equal(created.steps[0]?.media?.height, 90);
      assert.equal(created.steps[0]?.annotations.length, 2);

      // 2. Replace screenshot via updateStep without recreating step -> preserves annotations + updates dimensions
      const editResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 11,
          method: 'tools/call',
          params: {
            name: 'stepguide_edit',
            arguments: {
              filePath: 'docs/install.stepguide',
              operations: [
                { op: 'updateStep', id: 'step-01', imagePath: 'shots/tall.png' },
              ],
            },
          },
        },
        tmpDir
      );
      assert.ok(!((editResp?.result as { isError?: boolean }).isError));

      const replaced = JSON.parse(
        fs.readFileSync(path.join(tmpDir, 'docs/install.stepguide'), 'utf8')
      ) as StepGuideV1;
      assert.equal(replaced.steps[0]?.media?.src, '../shots/tall.png');
      assert.equal(replaced.steps[0]?.media?.width, 80);
      assert.equal(replaced.steps[0]?.media?.height, 120);
      assert.equal(replaced.steps[0]?.annotations.length, 2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Phase 4: Safe Markdown tables/hr/del and workflow templates', () => {
  it('parses GFM pipe tables, horizontal rules, and strikethrough safely', () => {
    const md = [
      'Before ~~deprecated~~ flag.',
      '',
      '---',
      '',
      '| Step | Status | Risk |',
      '| :--- | :---: | ---: |',
      '| Build | **Pass** | `0` |',
      '| Deploy | Ready | Low |',
    ].join('\n');

    const blocks = parseSafeMarkdown(md);
    assert.equal(blocks[0]?.type, 'paragraph');
    if (blocks[0]?.type === 'paragraph') {
      assert.ok(blocks[0].children.some(n => n.type === 'del'));
    }
    assert.equal(blocks[1]?.type, 'hr');
    assert.equal(blocks[2]?.type, 'table');
    if (blocks[2]?.type === 'table') {
      assert.equal(blocks[2].headers.length, 3);
      assert.deepEqual(blocks[2].alignments, ['left', 'center', 'right']);
      assert.equal(blocks[2].rows.length, 2);
    }

    const plain = stripMarkdownToPlainText(md);
    assert.ok(plain.includes('deprecated'));
    assert.ok(plain.includes('Build | Pass | 0'));
  });

  it('produces schema-valid guides from all built-in workflow templates', () => {
    assert.ok(WORKFLOW_TEMPLATES.length >= 4);
    for (const tpl of WORKFLOW_TEMPLATES) {
      const guide = tpl.create();
      const validated = validateStepGuide(guide, { fix: false });
      assert.equal(
        validated.valid,
        true,
        `Template "${tpl.id}" should pass strict validation: ${validated.issues.map(i => i.message).join('; ')}`
      );
      assert.ok(guide.steps.length >= 3, `Template "${tpl.id}" should include starter steps`);
    }
  });

  it('validates and resolves preset and custom hex annotation colors across arrow, highlight, hotspot, and callout', () => {
    assert.equal(normalizeAnnotationColor('amber'), 'amber');
    assert.equal(normalizeAnnotationColor('#EC4899'), '#ec4899');
    assert.equal(normalizeAnnotationColor('javascript:alert(1)'), undefined);
    assert.equal(resolveAnnotationColor('green'), 'var(--sg-green)');
    assert.equal(resolveAnnotationColor('#ec4899'), '#ec4899');
    assert.equal(annotationMarkerId('#EC4899'), 'hex-ec4899');
    assert.equal(annotationMarkerId('red'), 'red');

    const guide = createEmptyGuide({ title: 'Colored Annotations' });
    guide.steps.push({
      id: 'step-01',
      kind: 'note',
      title: 'Step 1',
      annotations: [
        { id: 'ar-01', type: 'arrow', x1: 1000, y1: 1000, x2: 4000, y2: 4000, color: '#EC4899' },
        { id: 'hl-01', type: 'highlight', x: 500, y: 500, w: 2000, h: 1500, color: '#14b8a6' },
        { id: 'hs-01', type: 'hotspot', x: 5000, y: 5000, advanceOnClick: true, color: 'green' },
        { id: 'co-01', type: 'callout', x: 3000, y: 3000, text: 'Note', color: '#8b5cf6' },
      ],
    });

    const res = validateStepGuide(guide, { fix: true });
    assert.equal(res.valid, true);
    const anns = res.guide?.steps[0]?.annotations ?? [];
    const ar = anns.find(a => a.id === 'ar-01');
    const hl = anns.find(a => a.id === 'hl-01');
    const hs = anns.find(a => a.id === 'hs-01');
    const co = anns.find(a => a.id === 'co-01');
    assert.equal(ar?.type === 'arrow' ? ar.color : null, '#ec4899');
    assert.equal(hl?.type === 'highlight' ? hl.color : null, '#14b8a6');
    assert.equal(hs?.type === 'hotspot' ? hs.color : null, 'green');
    assert.equal(co?.type === 'callout' ? co.color : null, '#8b5cf6');
  });
});

describe('Pro Foundation: Offline Ed25519 licensing, AES-GCM encrypted HTML, and DOCX SOP export', () => {
  it('verifies valid Ed25519-signed SGS1 license keys offline and rejects tampered keys', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubSpkiB64 = Buffer.from(publicKey.export({ type: 'spki', format: 'der' })).toString(
      'base64'
    );
    const toB64Url = (buf: Buffer | string) =>
      Buffer.from(buf)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');

    const payload = {
      v: 1,
      id: 'lic_test01',
      tier: 'pro',
      seats: 1,
      holder: 'Test Buyer',
      issuedAt: '2026-12-08',
      updatesUntil: '2027-12-08',
    };
    const payloadB64Url = toB64Url(JSON.stringify(payload));
    const sig = crypto.sign(null, Buffer.from(`SGS1.${payloadB64Url}`, 'utf8'), privateKey);
    const validKey = `SGS1.${payloadB64Url}.${toB64Url(sig)}`;

    const ok = await verifyProLicenseKey(validKey, pubSpkiB64);
    assert.equal(ok.valid, true);
    assert.equal(ok.payload?.id, 'lic_test01');
    assert.equal(ok.payload?.tier, 'pro');

    // Tamper with payload (change tier to site)
    const tamperedB64 = toB64Url(JSON.stringify({ ...payload, tier: 'site', seats: 999 }));
    const tampered = await verifyProLicenseKey(`SGS1.${tamperedB64}.${toB64Url(sig)}`, pubSpkiB64);
    assert.equal(tampered.valid, false);
  });

  it('validates Polar SGS- license keys via customer-portal endpoint and rejects revoked/invalid keys', async () => {
    assert.match(PRO_CHECKOUT_URL, /^https:\/\/buy\.polar\.sh\/polar_cl_/);
    assert.equal(POLAR_ORGANIZATION_ID, '9c59b4d6-f22f-4a84-ab7b-11d1d6a61d16');

    const mockFetchGranted: typeof fetch = (async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { key?: string; organization_id?: string };
      assert.equal(body.key, 'SGS-TEST-1234-ABCD');
      assert.equal(body.organization_id, POLAR_ORGANIZATION_ID);
      return new Response(
        JSON.stringify({
          id: 'lk_123',
          display_key: 'SGS-****-ABCD',
          status: 'granted',
          limit_activations: 5,
          created_at: '2026-12-09T18:00:00Z',
          expires_at: null,
          customer: { email: 'buyer@example.com', name: 'Buyer Name' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const ok = await validatePolarLicenseKey('SGS-TEST-1234-ABCD', mockFetchGranted);
    assert.equal(ok.valid, true);
    assert.equal(ok.payload?.id, 'SGS-****-ABCD');
    assert.equal(ok.payload?.seats, 5);
    assert.equal(ok.payload?.holder, 'Buyer Name');
    assert.equal(ok.payload?.issuedAt, '2026-12-09');

    const mockFetchRevoked: typeof fetch = (async () =>
      new Response(JSON.stringify({ status: 'revoked' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const revoked = await validatePolarLicenseKey('SGS-TEST-1234-ABCD', mockFetchRevoked);
    assert.equal(revoked.valid, false);
    assert.match(revoked.reason ?? '', /revoked/i);

    const routed = await activateProLicenseKey('SGS-TEST-1234-ABCD', {
      validatePolar: key => validatePolarLicenseKey(key, mockFetchGranted),
    });
    assert.equal(routed.valid, true);
  });

  it('encrypts single-file HTML with PBKDF2 + AES-GCM-256 and decrypts only with the right password', async () => {
    const guide = createEmptyGuide({ title: 'Top Secret Internal Runbook' });
    guide.steps.push({
      id: 'step-01',
      kind: 'note',
      title: 'Rotate Production Keys',
      bodyMarkdown: 'Secret internal token: `SUPER-SECRET-RUNBOOK-999`',
      annotations: [],
    });

    const html = await exportGuideToEncryptedHtml(guide, {
      viewerJs: '/* viewer */',
      viewerCss: '/* css */',
      password: 'correct-horse-battery',
      iterations: 10000, // fast iteration count for deterministic unit test
    });

    assert.ok(html.includes('id="stepguide-encrypted"'));
    assert.ok(!html.includes('Top Secret Internal Runbook'), 'Title must not leak in encrypted HTML');
    assert.ok(!html.includes('SUPER-SECRET-RUNBOOK-999'), 'Plaintext step body must not leak');

    const match = /<script type="application\/json" id="stepguide-encrypted">([\s\S]*?)<\/script>/.exec(
      html
    );
    assert.ok(match && match[1]);
    const envelope = JSON.parse(match[1]) as EncryptedGuideEnvelope;
    const decrypted = await decryptGuidePayload(envelope, 'correct-horse-battery');
    assert.ok(decrypted.includes('SUPER-SECRET-RUNBOOK-999'));

    await assert.rejects(() => decryptGuidePayload(envelope, 'wrong-password'));
  });

  it('exports a valid OOXML .docx archive with embedded baked PNG image and rejects unbaked redactions', () => {
    // 1x1 valid PNG pixel
    const tinyPngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const guide = createEmptyGuide({
      title: 'VPN Setup SOP',
      subtitle: 'Corporate IT onboarding',
      author: 'IT Ops',
    });
    guide.steps.push({
      id: 'step-01',
      kind: 'image',
      title: 'Open VPN Client',
      bodyMarkdown: '- [ ] Install client\n- [x] Verify connection',
      callout: { tone: 'tip', text: 'Use SSO login.' },
      media: {
        src: tinyPngDataUrl,
        mimeType: 'image/png',
        width: 800,
        height: 450,
        alt: 'VPN window',
        redactionsBaked: true,
      },
      annotations: [{ id: 'hs-01', type: 'hotspot', x: 5000, y: 5000, label: 'Connect', advanceOnClick: true }],
    });

    const bytes = exportGuideToDocxBytes(guide, { hideAttribution: true });
    // Valid PKZIP local header signature PK\x03\x04
    assert.equal(bytes[0], 0x50);
    assert.equal(bytes[1], 0x4b);
    assert.equal(bytes[2], 0x03);
    assert.equal(bytes[3], 0x04);

    const ascii = Buffer.from(bytes).toString('latin1');
    assert.ok(ascii.includes('[Content_Types].xml'));
    assert.ok(ascii.includes('word/document.xml'));
    assert.ok(ascii.includes('word/media/step-01.png'));
    assert.ok(ascii.includes('VPN Setup SOP'));
    assert.ok(!ascii.includes('Created offline with Step Guide Studio'));

    // Unbaked redactions must throw
    const unbaked = structuredClone(guide);
    unbaked.steps[0]!.media!.redactionsBaked = false;
    unbaked.steps[0]!.annotations.push({
      id: 'red-01',
      type: 'redaction',
      x: 100,
      y: 100,
      w: 500,
      h: 500,
      mode: 'pixelate',
    });
    assert.throws(() => exportGuideToDocxBytes(unbaked), UnbakedRedactionError);
  });

  it('highlights bash and diff syntax tokens safely without innerHTML', () => {
    const bashTokens = tokenizeCode('# Install\nnpm run build --verbose "$HOME"', 'bash');
    assert.ok(bashTokens.some(t => t.kind === 'comment' && t.text.includes('# Install')));
    assert.ok(bashTokens.some(t => t.kind === 'keyword' && t.text === 'npm'));
    assert.ok(bashTokens.some(t => t.kind === 'flag' && t.text === '--verbose'));
    assert.ok(bashTokens.some(t => t.kind === 'string' && t.text.includes('$HOME')));

    const diffTokens = tokenizeCode('--- a/app.ts\n+++ b/app.ts\n@@ -1,2 +1,2 @@\n-oldLine()\n+newLine()', 'diff');
    assert.ok(diffTokens.some(t => t.kind === 'diff-meta' && t.text.startsWith('---')));
    assert.ok(diffTokens.some(t => t.kind === 'diff-hunk' && t.text.startsWith('@@')));
    assert.ok(diffTokens.some(t => t.kind === 'diff-del' && t.text.startsWith('-oldLine')));
    assert.ok(diffTokens.some(t => t.kind === 'diff-add' && t.text.startsWith('+newLine')));
  });

  it('validates branching choices and exports a valid 16:9 OOXML .pptx slide deck with embedded PNG', () => {
    const tinyPngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const guide = createEmptyGuide({ title: 'OS Setup Deck', subtitle: 'Branching walkthrough' });
    guide.steps.push(
      {
        id: 'step-01',
        kind: 'note',
        title: 'Choose Operating System',
        bodyMarkdown: 'Select your OS to jump to the right instructions.',
        annotations: [],
        choices: [
          { id: 'ch-mac', label: 'macOS', targetStepId: 'step-02' },
          { id: 'ch-win', label: 'Windows', targetStepId: 'step-03' },
        ],
      },
      {
        id: 'step-02',
        kind: 'image',
        title: 'macOS Setup',
        media: {
          src: tinyPngDataUrl,
          mimeType: 'image/png',
          width: 800,
          height: 450,
          alt: 'macOS screen',
          redactionsBaked: true,
        },
        annotations: [],
      },
      {
        id: 'step-03',
        kind: 'code',
        title: 'Windows PowerShell Setup',
        codeBlock: { language: 'bash', code: 'winget install example' },
        annotations: [],
      }
    );

    const validated = validateStepGuide(guide, { fix: true });
    assert.equal(validated.valid, true);
    assert.equal(validated.guide?.steps[0]?.choices?.length, 2);

    const pptxBytes = exportGuideToPptxBytes(validated.guide!, { hideAttribution: true });
    assert.equal(pptxBytes[0], 0x50);
    assert.equal(pptxBytes[1], 0x4b);
    assert.equal(pptxBytes[2], 0x03);
    assert.equal(pptxBytes[3], 0x04);

    const ascii = Buffer.from(pptxBytes).toString('latin1');
    assert.ok(ascii.includes('ppt/presentation.xml'));
    assert.ok(ascii.includes('ppt/slides/slide1.xml'));
    assert.ok(ascii.includes('ppt/slides/slide4.xml'));
    assert.ok(ascii.includes('ppt/media/slide-03.png'));
    assert.ok(ascii.includes('macOS -&gt; Step 2'));
    assert.ok(!ascii.includes('Created offline with Step Guide Studio'));
  });
});

describe('v0.3.3 Step Widgets, Sanitization, Exporters & Sidecar Attachments', () => {
  it('validates, canonicalizes, and summarizes all 6 step widget types while rejecting unsafe URLs and attachments', () => {
    const guide = createEmptyGuide({ title: 'Corporate Onboarding Pack' });
    guide.steps.push({
      id: 'step-01',
      kind: 'note',
      title: 'Complete Onboarding Tasks',
      annotations: [],
      widgets: [
        {
          id: 'wdg-att',
          type: 'attachment',
          filename: '../evil/expense-form.csv',
          mimeType: 'text/csv',
          sizeBytes: 3_000_000, // > 2 MB triggers warning
          dataUrl: 'data:text/csv;base64,YSxi',
          description: 'Travel form',
        },
        {
          id: 'wdg-chk',
          type: 'checklist',
          heading: 'Day 1 Tasks',
          items: [
            { id: 'c1', text: 'Sign NDA', checked: true },
            { id: 'c2', text: 'Set up 2FA', checked: false },
          ],
        },
        {
          id: 'wdg-tpl',
          type: 'templateText',
          title: 'Intro Slack Post',
          body: 'Hi team, I am {{Name}} joining {{Team}}!',
          placeholders: ['Name', 'Team'],
        },
        {
          id: 'wdg-quiz',
          type: 'quiz',
          question: 'Where do you submit receipts?',
          options: [
            { id: 'o1', label: 'Northstar Expenses' },
            { id: 'o2', label: 'Personal email' },
          ],
          correctOptionId: 'o1',
          explanation: 'Use Northstar Expenses within 14 days.',
        },
        {
          id: 'wdg-acc',
          type: 'accordion',
          items: [
            {
              id: 'a1',
              title: 'Need laptop help?',
              bodyMarkdown: 'Ping **IT Helpdesk** on `#it-help`.',
            },
          ],
        },
        {
          id: 'wdg-lnk',
          type: 'links',
          heading: 'Resources',
          items: [
            { id: 'l1', label: 'Portal', url: 'https://stepguide.studio' },
            { id: 'l2', label: 'Bad JS Link', url: 'javascript:alert(1)' },
          ],
        },
      ],
    });

    // Strict validation catches unsafe link URL and warns on >2MB attachment
    const strict = validateStepGuide(guide, { fix: false });
    assert.equal(strict.valid, false);
    assert.ok(strict.issues.some(i => i.code === 'UNSAFE_WIDGET_URL'));
    assert.ok(strict.issues.some(i => i.code === 'LARGE_ATTACHMENT_WIDGET'));

    // fix: true strips unsafe link and keeps safe link + sanitized filename
    const fixed = validateStepGuide(guide, { fix: true });
    assert.equal(fixed.valid, true);
    const fixedWidgets = fixed.guide!.steps[0]!.widgets!;
    assert.equal(fixedWidgets.length, 6);
    const att = fixedWidgets[0]!;
    assert.equal(att.type, 'attachment');
    assert.ok(!att.filename.includes('..'));
    const links = fixedWidgets[5]!;
    assert.equal(links.type, 'links');
    assert.equal(links.items.length, 1);
    assert.equal(links.items[0]!.url, 'https://stepguide.studio');

    // Compact & Full digests summarize widgets without leaking inline attachment base64
    const compact = createCompactDigest(fixed.guide!);
    assert.equal(compact.steps[0]!.widgetCount, 6);
    assert.deepEqual(compact.steps[0]!.widgetTypes, [
      'attachment',
      'checklist',
      'templateText',
      'quiz',
      'accordion',
      'links',
    ]);

    const full = createFullDigest(fixed.guide!);
    const fullAtt = full.steps[0]!.widgets![0]!;
    assert.equal(fullAtt.type, 'attachment');
    assert.ok(fullAtt.dataUrl.startsWith('[inline-data-uri:'));

    // Rejects path-traversal or javascript: in attachment dataUrl
    const badAtt = createEmptyGuide({ title: 'Bad Attachment' });
    badAtt.steps.push({
      id: 'step-01',
      kind: 'note',
      title: 'Bad',
      annotations: [],
      widgets: [
        {
          id: 'w1',
          type: 'attachment',
          filename: 'bad.txt',
          mimeType: 'text/plain',
          sizeBytes: 10,
          dataUrl: '../../etc/passwd',
        },
      ],
    });
    const badRes = validateStepGuide(badAtt);
    assert.equal(badRes.valid, false);
    assert.ok(badRes.issues.some(i => i.code === 'UNSAFE_WIDGET_ATTACHMENT_SRC'));
  });

  it('exports all 6 widgets across Markdown, DOCX, PPTX, and Interactive HTML', () => {
    const guide = structuredClone(STARTER_DEMOS[0]!);
    // Add quiz + links + checklist + accordion on step-08 to exercise every widget exporter path
    guide.steps[7]!.widgets!.push(
      {
        id: 'wdg-chk-exp',
        type: 'checklist',
        heading: 'Receipt Check',
        items: [{ id: 'i1', text: 'Hotel folio attached', checked: true }],
      },
      {
        id: 'wdg-quiz-exp',
        type: 'quiz',
        question: 'Within how many days should receipts be submitted?',
        options: [
          { id: 'o1', label: '14 days' },
          { id: 'o2', label: '90 days' },
        ],
        correctOptionId: 'o1',
        explanation: 'Submit within 14 days of returning.',
      },
      {
        id: 'wdg-acc-exp',
        type: 'accordion',
        items: [{ id: 'a1', title: 'Lost receipt?', bodyMarkdown: 'Attach a card statement line.' }],
      },
      {
        id: 'wdg-lnk-exp',
        type: 'links',
        heading: 'Finance Desk',
        items: [{ id: 'l1', label: 'Email Finance', url: 'mailto:finance@northstar-co.example' }],
      }
    );

    const md = exportGuideToMarkdown(guide, {
      assetMode: 'relative',
      assetsDir: './assets',
      allowUnbakedRedactions: true,
    });
    assert.ok(md.markdown.includes('Manager Approval Message'));
    assert.ok(md.markdown.includes('travel-itemized-template.csv'));
    assert.ok(md.markdown.includes('- [x] Hotel folio attached'));
    assert.ok(md.markdown.includes('**Knowledge Check:** Within how many days'));
    assert.ok(md.markdown.includes('**Lost receipt?**'));
    assert.ok(md.markdown.includes('[Email Finance](mailto:finance@northstar-co.example)'));

    const docx = exportGuideToDocxBytes(guide, { allowUnbakedRedactions: true });
    const docxAscii = Buffer.from(docx).toString('latin1');
    assert.ok(docxAscii.includes('Manager Approval Message'));
    assert.ok(docxAscii.includes('travel-itemized-template.csv'));
    assert.ok(docxAscii.includes('Hotel folio attached'));
    assert.ok(docxAscii.includes('Knowledge Check:'));

    const pptx = exportGuideToPptxBytes(guide, { allowUnbakedRedactions: true });
    const pptxAscii = Buffer.from(pptx).toString('latin1');
    assert.ok(pptxAscii.includes('travel-itemized-template.csv'));
    assert.ok(pptxAscii.includes('Hotel folio attached'));
    assert.ok(pptxAscii.includes('Quiz:'));

    const viewerJs = fs.readFileSync(path.resolve('dist/viewer.js'), 'utf8');
    const viewerCss = fs.readFileSync(path.resolve('dist/viewer.css'), 'utf8');
    const html = exportGuideToInteractiveHtml(guide, {
      viewerJs,
      viewerCss,
      allowUnbakedRedactions: true,
    });
    assert.ok(html.includes('wdg-expense-msg'));
    assert.ok(html.includes('wdg-quiz-exp'));
  });

  it('hydrates and restores sidecar attachment widgets in sidecarBridge', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-sidecar-att-'));
    try {
      const assetsDir = path.join(tmpDir, 'assets');
      fs.mkdirSync(assetsDir, { recursive: true });
      fs.writeFileSync(path.join(assetsDir, 'budget.csv'), 'Item,Cost\nMonitor,300\n', 'utf8');

      const guide = createEmptyGuide({ title: 'Sidecar Attachment Guide' });
      guide.steps.push({
        id: 'step-01',
        kind: 'note',
        title: 'Download Template',
        annotations: [],
        widgets: [
          {
            id: 'wdg-01',
            type: 'attachment',
            filename: 'budget.csv',
            mimeType: 'text/csv',
            sizeBytes: 0,
            dataUrl: './assets/budget.csv',
          },
        ],
      });

      const hydrated = hydrateSidecarMedia(guide, tmpDir, {
        strict: true,
        allowedRootDir: tmpDir,
      });
      const hydratedAtt = hydrated.guide.steps[0]!.widgets![0]!;
      assert.equal(hydratedAtt.type, 'attachment');
      assert.ok(hydratedAtt.dataUrl.startsWith('data:text/csv;base64,'));
      assert.ok(hydratedAtt.sizeBytes > 0);

      const restored = restoreSidecarMedia(hydrated.guide, hydrated.sidecarMap);
      const restoredAtt = restored.steps[0]!.widgets![0]!;
      assert.equal(restoredAtt.type, 'attachment');
      assert.equal(restoredAtt.dataUrl, './assets/budget.csv');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports widgets, branching choices, addWidget/deleteWidget, and docx/pptx across Copilot LM ops, MCP server, and package.json schemas', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-copilot-v033-'));
    try {
      // 1. applyLmEditOps directly (shared by VS Code Copilot LM tools & MCP)
      const base = createEmptyGuide({ title: 'Copilot Widget Test' });
      const edited = applyLmEditOps(base, [
        {
          op: 'addStep',
          id: 'step-01',
          kind: 'note',
          title: 'Kickoff',
          choices: [{ id: 'ch-1', label: 'Skip to FAQ', targetStepId: 'step-02' }],
          widgets: [
            {
              id: '',
              type: 'checklist',
              heading: 'Prep',
              items: [{ id: 'i1', text: 'Verify VPN', checked: false }],
            },
          ],
        },
        {
          op: 'addStep',
          id: 'step-02',
          kind: 'note',
          title: 'FAQ',
        },
        {
          op: 'addWidget',
          stepId: 'step-02',
          widget: {
            type: 'templateText',
            title: 'Slack Escalation',
            body: 'Issue on {{env}}',
            placeholders: ['env'],
          },
        },
      ]);
      assert.equal(edited.steps.length, 2);
      assert.equal(edited.steps[0]!.choices?.length, 1);
      assert.equal(edited.steps[0]!.widgets?.[0]?.id, 'wdg-01');
      assert.equal(edited.steps[1]!.widgets?.[0]?.type, 'templateText');
      const addedWidgetId = edited.steps[1]!.widgets![0]!.id;

      const afterDelete = applyLmEditOps(edited, [
        { op: 'deleteWidget', stepId: 'step-02', widgetId: addedWidgetId },
      ]);
      assert.equal(afterDelete.steps[1]!.widgets, undefined);

      // 2. MCP server end-to-end (create with widgets + choices -> read compact/full -> edit addWidget -> export docx & pptx)
      const createResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'stepguide_create',
            arguments: {
              filePath: 'copilot-demo.stepguide',
              title: 'Copilot v0.3.3 Guide',
              steps: [
                {
                  kind: 'note',
                  title: 'Start',
                  choices: [{ label: 'Jump to Finish', targetStepId: 'step-02' }],
                  widgets: [
                    {
                      type: 'attachment',
                      filename: 'policy.txt',
                      mimeType: 'text/plain',
                      sizeBytes: 12,
                      dataUrl: 'data:text/plain;base64,SGVsbG8gV29ybGQh',
                    },
                  ],
                },
                { kind: 'note', title: 'Finish', bodyMarkdown: 'All done.' },
              ],
            },
          },
        },
        tmpDir
      );
      assert.ok(!(createResp?.result as { isError?: boolean }).isError);

      const editResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'stepguide_edit',
            arguments: {
              filePath: 'copilot-demo.stepguide',
              operations: [
                {
                  op: 'addWidget',
                  stepId: 'step-02',
                  widget: {
                    type: 'quiz',
                    question: 'Is this offline?',
                    options: [
                      { id: 'o1', label: 'Yes' },
                      { id: 'o2', label: 'No' },
                    ],
                    correctOptionId: 'o1',
                  },
                },
              ],
            },
          },
        },
        tmpDir
      );
      assert.ok(!(editResp?.result as { isError?: boolean }).isError);

      const compactResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'stepguide_read',
            arguments: { filePath: 'copilot-demo.stepguide', includeFull: false },
          },
        },
        tmpDir
      );
      const compactDigest = JSON.parse(
        (compactResp?.result as { content: Array<{ text: string }> }).content[0]!.text
      ) as {
        steps: Array<{ choiceCount?: number; widgetCount?: number; widgetTypes?: string[] }>;
      };
      assert.equal(compactDigest.steps[0]?.choiceCount, 1);
      assert.equal(compactDigest.steps[0]?.widgetCount, 1);
      assert.deepEqual(compactDigest.steps[1]?.widgetTypes, ['quiz']);

      const fullResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: {
            name: 'stepguide_read',
            arguments: { filePath: 'copilot-demo.stepguide', includeFull: true },
          },
        },
        tmpDir
      );
      const fullDigest = JSON.parse(
        (fullResp?.result as { content: Array<{ text: string }> }).content[0]!.text
      ) as {
        steps: Array<{
          choices?: Array<{ targetStepId: string }>;
          widgets?: Array<{ type: string; dataUrl?: string }>;
        }>;
      };
      assert.equal(fullDigest.steps[0]?.choices?.[0]?.targetStepId, 'step-02');
      assert.ok(fullDigest.steps[0]?.widgets?.[0]?.dataUrl?.startsWith('[inline-data-uri:'));

      const docxResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: {
            name: 'stepguide_export',
            arguments: {
              filePath: 'copilot-demo.stepguide',
              format: 'docx',
              outputPath: 'copilot-demo.docx',
            },
          },
        },
        tmpDir
      );
      assert.ok(!(docxResp?.result as { isError?: boolean }).isError);
      assert.ok(fs.existsSync(path.join(tmpDir, 'copilot-demo.docx')));

      const pptxResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: {
            name: 'stepguide_export',
            arguments: {
              filePath: 'copilot-demo.stepguide',
              format: 'pptx',
              outputPath: 'copilot-demo.pptx',
            },
          },
        },
        tmpDir
      );
      assert.ok(!(pptxResp?.result as { isError?: boolean }).isError);
      assert.ok(fs.existsSync(path.join(tmpDir, 'copilot-demo.pptx')));

      // 3. Verify package.json contributes.languageModelTools schemas expose all v0.3.3 capabilities
      const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')) as {
        contributes?: {
          languageModelTools?: Array<{
            name: string;
            inputSchema: Record<string, unknown>;
          }>;
        };
      };
      const lmTools = pkg.contributes?.languageModelTools ?? [];
      const createTool = lmTools.find(t => t.name === 'stepguide_create');
      const editTool = lmTools.find(t => t.name === 'stepguide_edit');
      const exportTool = lmTools.find(t => t.name === 'stepguide_export');
      assert.ok(createTool && editTool && exportTool);
      const createStr = JSON.stringify(createTool.inputSchema);
      const editStr = JSON.stringify(editTool.inputSchema);
      const exportStr = JSON.stringify(exportTool.inputSchema);
      assert.ok(createStr.includes('"widgets"') && createStr.includes('"choices"'));
      assert.ok(editStr.includes('"addWidget"') && editStr.includes('"deleteWidget"'));
      assert.ok(exportStr.includes('"docx"') && exportStr.includes('"pptx"'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

function buildDeflatedZipForTest(
  entries: Array<{ name: string; data: Uint8Array; deflate?: boolean }>
): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const uncompressed = entry.data;
    const useDeflate = Boolean(entry.deflate);
    const payload = useDeflate ? new Uint8Array(deflateRawSync(uncompressed)) : uncompressed;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(uncompressed);

    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, payload.byteLength, true);
    lv.setUint32(22, uncompressed.byteLength, true);
    lv.setUint16(26, nameBytes.byteLength, true);
    localHeader.set(nameBytes, 30);
    localParts.push(localHeader, payload);

    const centralHeader = new Uint8Array(46 + nameBytes.byteLength);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, payload.byteLength, true);
    cv.setUint32(24, uncompressed.byteLength, true);
    cv.setUint16(28, nameBytes.byteLength, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.byteLength + payload.byteLength;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.byteLength, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + 22);
  let cursor = 0;
  for (const p of localParts) {
    out.set(p, cursor);
    cursor += p.byteLength;
  }
  for (const p of centralParts) {
    out.set(p, cursor);
    cursor += p.byteLength;
  }
  out.set(eocd, cursor);
  return out;
}

describe('v0.3.4 Offline Asset Bundle (.zip), Color Sampler, Style Tokens & Brand Kit Import', () => {
  it('derives clean human-readable step titles from Canva/Figma filenames', () => {
    assert.equal(filenameToStepTitle('01-welcome-screen.png'), 'Welcome screen');
    assert.equal(filenameToStepTitle('Frame 3.svg'), 'Frame 3');
    assert.equal(filenameToStepTitle('slides/02_Configure_SSO.webp'), 'Configure SSO');
    assert.equal(filenameToStepTitle('1.png'), 'Step 1');
    assert.equal(filenameToStepTitle('10. Final Review.jpg'), 'Final Review');
    assert.equal(filenameToStepTitle('IMG_0012.PNG'), 'IMG 0012');
  });

  it('sorts paths in natural numeric order (1, 2, 10 rather than 1, 10, 2)', () => {
    const names = ['10.png', '2.png', '1.png', 'Frame 12.svg', 'Frame 2.svg'];
    names.sort(compareNaturalPaths);
    assert.deepEqual(names, ['1.png', '2.png', '10.png', 'Frame 2.svg', 'Frame 12.svg']);
  });

  it('reads Stored and Deflate ZIP image bundles, skips OS metadata & zip-slip, and maps SVG to diagram', async () => {
    const pngBytes = new Uint8Array(
      encodeRgbaToPng(
        new Uint8ClampedArray([
          255, 0, 0, 255, 255, 0, 0, 255,
          255, 0, 0, 255, 255, 0, 0, 255,
        ]),
        2,
        2
      )
    );
    const svgBytes = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><rect width="120" height="60" fill="#2563eb"/></svg>'
    );

    const zipBytes = buildDeflatedZipForTest([
      { name: '10-summary.png', data: pngBytes, deflate: true },
      { name: '__MACOSX/._1-intro.png', data: pngBytes, deflate: false },
      { name: '.DS_Store', data: new Uint8Array([1, 2, 3]), deflate: false },
      { name: '../evil.png', data: pngBytes, deflate: false },
      { name: 'notes.txt', data: new TextEncoder().encode('ignore me'), deflate: true },
      { name: '2-architecture.svg', data: svgBytes, deflate: true },
      { name: '1-intro.png', data: pngBytes, deflate: false },
    ]);

    const bundle = await readImageBundleFromZip(zipBytes);
    assert.equal(bundle.assets.length, 3);
    assert.deepEqual(
      bundle.assets.map(a => ({ filename: a.filename, title: a.title, kind: a.kind })),
      [
        { filename: '1-intro.png', title: 'Intro', kind: 'image' },
        { filename: '2-architecture.svg', title: 'Architecture', kind: 'diagram' },
        { filename: '10-summary.png', title: 'Summary', kind: 'image' },
      ]
    );
    assert.ok(bundle.warnings.some(w => w.includes('../evil.png')));
    assert.ok(bundle.skippedCount >= 4);

    // Optional svgAsImage mode keeps SVGs as image steps
    const asImageBundle = await readImageBundleFromZip(zipBytes, {
      svgAsImage: true,
      inflateRaw: (buf, maxBytes) =>
        new Uint8Array(inflateRawSync(buf, { maxOutputLength: maxBytes })),
    });
    assert.equal(asImageBundle.assets[1]!.kind, 'image');
  });

  it('enforces ZIP size-cap and file-count guards and detects CRC corruption', async () => {
    const big = new Uint8Array(4096).fill(65);
    const zipBytes = buildZipArchive([
      { name: '1.png', data: big },
      { name: '2.png', data: big },
    ]);

    await assert.rejects(
      () => readZipArchive(zipBytes, { maxFiles: 1 }),
      /maximum allowed is 1/
    );
    await assert.rejects(
      () => readZipArchive(zipBytes, { maxTotalBytes: 2048 }),
      /size limit/
    );

    // Corrupt a payload byte and verify CRC check rejects it
    const corrupted = zipBytes.slice();
    corrupted[45] = (corrupted[45]! + 1) & 0xff;
    await assert.rejects(() => readZipArchive(corrupted), /CRC-32 mismatch/);
  });

  it('extracts dominant non-neutral brand color from RGBA buffers and ignores monochrome grays', () => {
    // 8x8 image: mostly white background, some black text, 18 vivid indigo pixels (#4f46e5)
    const width = 8;
    const height = 8;
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i += 1) {
      const idx = i * 4;
      if (i < 16) {
        // Transparent margin
        rgba[idx] = 0;
        rgba[idx + 1] = 255;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      } else if (i < 34) {
        // Vivid brand color #4f46e5 (79, 70, 229)
        rgba[idx] = 79;
        rgba[idx + 1] = 70;
        rgba[idx + 2] = 229;
        rgba[idx + 3] = 255;
      } else if (i < 44) {
        // Near-black text
        rgba[idx] = 15;
        rgba[idx + 1] = 15;
        rgba[idx + 2] = 15;
        rgba[idx + 3] = 255;
      } else {
        // White background
        rgba[idx] = 255;
        rgba[idx + 1] = 255;
        rgba[idx + 2] = 255;
        rgba[idx + 3] = 255;
      }
    }
    const sampled = extractDominantBrandColorFromRgba(rgba, width, height);
    assert.equal(sampled, '#4f46e5');

    // Pure grayscale logo returns null
    const gray = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i += 1) {
      const idx = i * 4;
      const v = (i * 16) % 256;
      gray[idx] = v;
      gray[idx + 1] = v;
      gray[idx + 2] = v;
      gray[idx + 3] = 255;
    }
    assert.equal(extractDominantBrandColorFromRgba(gray, 4, 4), null);
  });

  it('parses CSS custom properties and Figma DTCG Design Tokens JSON with theme suggestions', () => {
    const cssRes = parseStyleTokensInput(`
      :root {
        --bg-page: #0f172a;
        --brand-primary: #2563eb;
        --accent-green: rgb(16, 185, 129);
      }
    `);
    assert.equal(cssRes.sourceFormat, 'css');
    assert.equal(cssRes.suggestedTheme, 'midnight-slate');
    assert.equal(cssRes.swatches[0]!.hex, '#2563eb');
    assert.ok(cssRes.swatches.some(s => s.hex === '#10b981'));

    const dtcgRes = parseStyleTokensInput(
      JSON.stringify({
        color: {
          surface: { $value: '#f8fafc', $type: 'color' },
          primary: { $value: '#E11D48', $type: 'color' },
          secondary: { $value: '#0ea5e9', $type: 'color' },
        },
      })
    );
    assert.equal(dtcgRes.sourceFormat, 'dtcg-json');
    assert.equal(dtcgRes.suggestedTheme, 'paper-light');
    assert.equal(dtcgRes.swatches[0]!.hex, '#e11d48');
    assert.ok(dtcgRes.swatches.some(s => s.hex === '#0ea5e9'));
  });

  it('serializes and strictly validates .stepguide-kit.json imports (sanitizing SVG logos and unsafe links)', () => {
    const serialized = serializeBrandKitFile(
      'Acme Corp',
      {
        accentColor: '#1d4ed8',
        footerText: 'Internal Ops Handbook',
        ctaLabel: 'Open Support',
        ctaUrl: 'https://support.example.com',
      },
      'warm-editorial'
    );
    const roundTrip = validateBrandKitImport(JSON.parse(serialized));
    assert.equal(roundTrip.valid, true);
    assert.equal(roundTrip.kit?.name, 'Acme Corp');
    assert.equal(roundTrip.kit?.theme, 'warm-editorial');
    assert.equal(roundTrip.kit?.brand.accentColor, '#1d4ed8');
    assert.equal(roundTrip.kit?.brand.ctaUrl, 'https://support.example.com');

    // Reject javascript: URLs and strip <script> inside SVG data URIs
    const maliciousSvg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="10" height="10"/></svg>';
    const unsafeCheck = validateBrandKitImport({
      type: 'stepguide-brand-kit',
      name: 'Untrusted',
      brand: {
        accentColor: '#059669',
        ctaUrl: 'javascript:alert(1)',
        logoSrc: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(maliciousSvg)}`,
      },
    });
    assert.equal(unsafeCheck.valid, true);
    assert.equal(unsafeCheck.kit?.brand.ctaUrl, undefined);
    assert.ok(unsafeCheck.kit?.brand.logoSrc);
    assert.ok(!decodeURIComponent(unsafeCheck.kit!.brand.logoSrc!).includes('<script'));
    assert.equal(sanitizeBrandLogoSrc('http://insecure.example.com/logo.png'), null);
    assert.equal(sanitizeBrandLogoSrc('javascript:alert(1)'), null);
  });

  it('CLI stepguide import-images builds an ordered .stepguide from a Deflate ZIP and a directory', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-import-cli-'));
    try {
      const pngBytes = new Uint8Array(
        encodeRgbaToPng(new Uint8ClampedArray(16 * 12 * 4).fill(200), 16, 12)
      );
      const svgBytes = new TextEncoder().encode(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><circle cx="50" cy="50" r="30" fill="#2563eb"/></svg>'
      );
      const zipPath = path.join(tmpDir, 'canva-export.zip');
      fs.writeFileSync(
        zipPath,
        buildDeflatedZipForTest([
          { name: '10-publish.png', data: pngBytes, deflate: true },
          { name: '2-diagram.svg', data: svgBytes, deflate: true },
          { name: '1-welcome.png', data: pngBytes, deflate: true },
        ])
      );

      const guidePath = path.join(tmpDir, 'imported.stepguide');
      const stdout = execFileSync(
        process.execPath,
        [
          path.resolve('dist/cli.js'),
          'import-images',
          zipPath,
          '--guide',
          guidePath,
          '--create',
          '--title',
          'Canva Deck Walkthrough',
        ],
        { encoding: 'utf8' }
      );
      const res = JSON.parse(stdout) as { ok: boolean; imported: number; images: number; diagrams: number };
      assert.equal(res.ok, true);
      assert.equal(res.imported, 3);
      assert.equal(res.images, 2);
      assert.equal(res.diagrams, 1);

      const guide = JSON.parse(fs.readFileSync(guidePath, 'utf8')) as StepGuideV1;
      assert.equal(guide.title, 'Canva Deck Walkthrough');
      assert.equal(guide.steps.length, 3);
      assert.deepEqual(
        guide.steps.map(s => ({ title: s.title, kind: s.kind })),
        [
          { title: 'Welcome', kind: 'image' },
          { title: 'Diagram', kind: 'diagram' },
          { title: 'Publish', kind: 'image' },
        ]
      );
      assert.equal(guide.steps[0]!.media?.width, 16);
      assert.equal(guide.steps[0]!.media?.height, 12);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('validates all built-in evergreen App Guides cleanly with safe SVGs and unique IDs', () => {
    assert.ok(BUILT_IN_HELP_GUIDES.length >= 4);
    const seenIds = new Set<string>();
    for (const meta of BUILT_IN_HELP_GUIDES) {
      assert.ok(!seenIds.has(meta.id), `Duplicate help guide id: ${meta.id}`);
      seenIds.add(meta.id);
      const res = validateStepGuide(meta.guide, { fix: false });
      assert.equal(
        res.valid,
        true,
        `Help guide ${meta.id} failed validation: ${res.issues.map(i => i.message).join('; ')}`
      );
      assert.equal(res.issues.length, 0, `Unexpected issues in ${meta.id}`);
      for (const step of meta.guide.steps) {
        if (step.diagramSvg) {
          const check = sanitizeSvgMarkup(step.diagramSvg);
          assert.equal(check.modified, false, `SVG in ${meta.id}/${step.id} should already be clean`);
        }
      }
    }
  });
});

describe('v0.4.0 Agent Discoverability, MCP Ergonomics & Distribution Manifests', () => {
  it('exposes MCP prompts, resources, one-shot exportHtmlPath, and stepguide_import_images', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-mcp-v040-'));
    try {
      // 1. initialize advertises tools, prompts, and resources
      const initResp = handleMcpRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' }, tmpDir);
      const initResult = initResp?.result as {
        capabilities: { tools?: unknown; prompts?: unknown; resources?: unknown };
      };
      assert.ok(initResult?.capabilities.tools);
      assert.ok(initResult?.capabilities.prompts);
      assert.ok(initResult?.capabilities.resources);

      // 2. prompts/list + prompts/get
      const promptsList = handleMcpRequest({ jsonrpc: '2.0', id: 2, method: 'prompts/list' }, tmpDir);
      const prompts = (promptsList?.result as { prompts: Array<{ name: string }> }).prompts;
      assert.ok(prompts.some(p => p.name === 'explain_as_walkthrough'));

      const promptGet = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'prompts/get',
          params: {
            name: 'explain_as_walkthrough',
            arguments: { topic: 'OAuth PKCE Flow', audience: 'new backend engineer' },
          },
        },
        tmpDir
      );
      const promptMsgs = (
        promptGet?.result as { messages: Array<{ content: { text: string } }> }
      ).messages;
      assert.ok(promptMsgs[0]!.content.text.includes('OAuth PKCE Flow'));
      assert.ok(promptMsgs[0]!.content.text.includes('exportHtmlPath'));

      // 3. resources/list + resources/read
      const resList = handleMcpRequest({ jsonrpc: '2.0', id: 4, method: 'resources/list' }, tmpDir);
      const resources = (resList?.result as { resources: Array<{ uri: string }> }).resources;
      assert.ok(resources.some(r => r.uri === 'stepguide://schema'));
      assert.ok(resources.some(r => r.uri === 'stepguide://quickstart'));

      const schemaRead = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 5,
          method: 'resources/read',
          params: { uri: 'stepguide://schema' },
        },
        tmpDir
      );
      const schemaText = (
        schemaRead?.result as { contents: Array<{ text: string }> }
      ).contents[0]!.text;
      const schemaObj = JSON.parse(schemaText) as { schemaVersion: number; widgets: Record<string, unknown> };
      assert.equal(schemaObj.schemaVersion, 1);
      assert.ok(schemaObj.widgets.checklist);
      assert.ok(schemaObj.widgets.templateText);

      // 4. One-shot stepguide_create + exportHtmlPath (no screenshots required!)
      const createResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: {
            name: 'stepguide_create',
            arguments: {
              filePath: 'guides/pr-walkthrough.stepguide',
              title: 'PR #42 Walkthrough',
              exportHtmlPath: 'guides/pr-walkthrough.html',
              exportViewMode: 'tour',
              steps: [
                {
                  kind: 'note',
                  title: 'Overview',
                  bodyMarkdown: 'Explains the cache refactor without screenshots.',
                },
                {
                  kind: 'code',
                  title: 'Verify tests',
                  codeBlock: { language: 'bash', code: 'npm test' },
                  fileRef: { path: 'src/cache.ts', startLine: 1, endLine: 30 },
                },
              ],
            },
          },
        },
        tmpDir
      );
      const createText = (
        createResp?.result as { content: Array<{ text: string }> }
      ).content[0]!.text;
      const createData = JSON.parse(createText) as {
        absolutePath: string;
        stepCount: number;
        bytes: number;
        summary: string;
        exportHtml?: { absolutePath: string; bytes: number; viewMode: string };
      };
      assert.equal(createData.stepCount, 2);
      assert.ok(createData.bytes > 0);
      assert.ok(fs.existsSync(createData.absolutePath));
      assert.ok(createData.exportHtml);
      assert.ok(fs.existsSync(createData.exportHtml.absolutePath));
      assert.ok(createData.exportHtml.bytes > 10000);
      assert.ok(createData.summary.includes('PR #42 Walkthrough'));

      // 5. stepguide_import_images from Deflate .zip + one-shot HTML export
      const pngBytes = new Uint8Array(
        encodeRgbaToPng(new Uint8ClampedArray(20 * 14 * 4).fill(120), 20, 14)
      );
      const svgBytes = new TextEncoder().encode(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><rect width="120" height="60" fill="#0ea5e9"/></svg>'
      );
      const zipRel = 'slides.zip';
      fs.writeFileSync(
        path.join(tmpDir, zipRel),
        buildDeflatedZipForTest([
          { name: '10-done.png', data: pngBytes, deflate: true },
          { name: '2-arch.svg', data: svgBytes, deflate: true },
          { name: '1-intro.png', data: pngBytes, deflate: true },
        ])
      );

      const importResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 7,
          method: 'tools/call',
          params: {
            name: 'stepguide_import_images',
            arguments: {
              sourcePath: zipRel,
              filePath: 'guides/deck.stepguide',
              create: true,
              title: 'Imported Slide Deck',
              exportHtmlPath: 'guides/deck.html',
            },
          },
        },
        tmpDir
      );
      const importText = (
        importResp?.result as { content: Array<{ text: string }> }
      ).content[0]!.text;
      const importData = JSON.parse(importText) as {
        imageCount: number;
        diagramCount: number;
        stepCount: number;
        exportHtml?: { absolutePath: string; bytes: number };
      };
      assert.equal(importData.imageCount, 2);
      assert.equal(importData.diagramCount, 1);
      assert.equal(importData.stepCount, 3);
      assert.ok(importData.exportHtml && fs.existsSync(importData.exportHtml.absolutePath));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('ships valid llms.txt, schema-v1.json, server.json, package.json tools, and aligned SKILL.md', () => {
    assert.ok(fs.existsSync(path.resolve('dist/web/llms.txt')));
    assert.ok(fs.existsSync(path.resolve('dist/web/schema-v1.json')));
    assert.ok(fs.existsSync(path.resolve('server.json')));

    const llmsTxt = fs.readFileSync(path.resolve('dist/web/llms.txt'), 'utf8');
    assert.ok(llmsTxt.includes('npx -y step-guide-studio'));
    assert.ok(llmsTxt.includes('stepguide_create'));

    const schemaJson = JSON.parse(
      fs.readFileSync(path.resolve('dist/web/schema-v1.json'), 'utf8')
    ) as { $id: string; properties: { schemaVersion: { const: number } } };
    assert.equal(schemaJson.properties.schemaVersion.const, 1);

    const serverJson = JSON.parse(fs.readFileSync(path.resolve('server.json'), 'utf8')) as {
      version: string;
      packages: Array<{ identifier: string; transport: { type: string } }>;
    };
    assert.equal(serverJson.packages[0]!.identifier, 'step-guide-studio');
    assert.equal(serverJson.packages[0]!.transport.type, 'stdio');

    const skillMd = fs.readFileSync(
      path.resolve('skills/step-guide-studio/SKILL.md'),
      'utf8'
    );
    assert.ok(skillMd.includes('stepId'));
    assert.ok(!skillMd.includes('stepIds'));
    assert.ok(skillMd.includes('"body":'));
    assert.ok(skillMd.includes('"heading":'));
    assert.ok(skillMd.includes('exportHtmlPath'));
    assert.ok(skillMd.includes('stepguide_import_images'));

    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')) as {
      version: string;
      bin: Record<string, string>;
      contributes: { languageModelTools: Array<{ name: string }> };
    };
    assert.equal(pkg.version, '0.5.2');
    assert.equal(serverJson.version, pkg.version);
    assert.equal(pkg.bin['step-guide-studio'], './dist/cli.js');
    assert.ok(
      pkg.contributes.languageModelTools.some(t => t.name === 'stepguide_import_images')
    );
    assert.ok(
      pkg.contributes.languageModelTools.some(t => t.name === 'stepguide_validate')
    );
  });

  it('clamps and canonicalizes StepMedia.displayScale cleanly (25..99 preserved, 100 omitted)', () => {
    const base = createEmptyGuide({ title: 'Image Scale Test' });
    base.steps.push(
      {
        id: 'step-01',
        kind: 'image',
        title: 'Scaled down',
        media: {
          src: 'data:image/png;base64,AA==',
          mimeType: 'image/png',
          width: 800,
          height: 600,
          alt: 'Small',
          displayScale: 60.4,
        },
        annotations: [],
      },
      {
        id: 'step-02',
        kind: 'image',
        title: 'Clamped min',
        media: {
          src: 'data:image/png;base64,AA==',
          mimeType: 'image/png',
          width: 800,
          height: 600,
          alt: 'Tiny',
          displayScale: 10,
        },
        annotations: [],
      },
      {
        id: 'step-03',
        kind: 'image',
        title: 'Full width omitted',
        media: {
          src: 'data:image/png;base64,AA==',
          mimeType: 'image/png',
          width: 800,
          height: 600,
          alt: 'Full',
          displayScale: 100,
        },
        annotations: [],
      }
    );
    const validated = validateStepGuide(base, { fix: true });
    assert.equal(validated.valid, true);
    assert.equal(validated.guide?.steps[0]!.media?.displayScale, 60);
    assert.equal(validated.guide?.steps[1]!.media?.displayScale, 25);
    assert.equal(validated.guide?.steps[2]!.media?.displayScale, undefined);
  });
});

describe('v0.4.2 Upgraded Pro DOCX/PPTX Exporters', () => {
  it('embeds Word styles, native OOXML tables, and brand logo in .docx and theme colors + cover logo in .pptx', () => {
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const guide = createEmptyGuide({
      title: 'Branded Operations Playbook',
      theme: 'midnight-slate',
    });
    guide.brand = {
      accentColor: '#38bdf8',
      logoSrc: tinyPng,
      hideAttribution: true,
    };
    guide.steps.push({
      id: 'step-01',
      kind: 'note',
      title: 'Escalation Matrix',
      bodyMarkdown: '## Response SLA\n\n| Tier | Owner |\n| :--- | :--- |\n| P1 | On-Call SRE |',
      annotations: [],
    });

    const docxAscii = Buffer.from(exportGuideToDocxBytes(guide)).toString('latin1');
    assert.ok(docxAscii.includes('word/styles.xml'), 'DOCX must include word/styles.xml');
    assert.ok(docxAscii.includes('<w:pStyle w:val="Heading1"/>'), 'DOCX must apply Heading1 style');
    assert.ok(docxAscii.includes('<w:pStyle w:val="Heading2"/>'), 'DOCX must apply Heading2 style');
    assert.ok(docxAscii.includes('<w:tbl>'), 'DOCX must render Markdown tables as native OOXML tables');
    assert.ok(docxAscii.includes('word/media/brand-logo.png'), 'DOCX must embed brand logo');
    assert.ok(
      docxAscii.includes('cx="548640" cy="548640"'),
      'DOCX must preserve square aspect ratio for 1x1 brand logo'
    );

    const pptxAscii = Buffer.from(exportGuideToPptxBytes(guide)).toString('latin1');
    assert.ok(pptxAscii.includes('ppt/media/cover-logo.png'), 'PPTX must embed cover brand logo');
    assert.ok(
      pptxAscii.includes('cx="760000" cy="760000"'),
      'PPTX must preserve square aspect ratio for 1x1 cover logo'
    );
    assert.ok(pptxAscii.includes('0f141c'), 'PPTX content slides must apply Midnight Slate dark background');
    assert.ok(pptxAscii.includes('171e29'), 'PPTX cover/cards must apply Midnight Slate surface color');
  });
});

describe('v0.5.0 Parameterized Runbooks, Reusable Redaction Masks, Watermarks, Compliance Receipts & Scene Detection', () => {
  it('extracts and substitutes {{VAR}} placeholders across guide fields, annotations, and widgets without mutating the source', () => {
    const template = createEmptyGuide({
      title: 'VPN Setup for {{COMPANY_NAME}}',
      subtitle: 'Connect to {{VPN_HOST}}',
    });
    template.brand = {
      footerText: 'Support: {{SUPPORT_EMAIL}}',
      ctaLabel: 'Open {{COMPANY_NAME}} Helpdesk',
    };
    template.steps.push({
      id: 'step-01',
      kind: 'code',
      title: 'Connect to {{VPN_HOST}}',
      bodyMarkdown: 'Sign in with your **{{COMPANY_NAME}}** account and contact {{UNFILLED_VAR}} if blocked.',
      callout: { tone: 'tip', text: 'Use tenant {{TENANT_ID}}.' },
      codeBlock: { language: 'bash', code: 'vpn connect {{VPN_HOST}} --tenant {{TENANT_ID}}' },
      annotations: [
        { id: 'hs-1', type: 'hotspot', x: 5000, y: 5000, label: 'Open {{COMPANY_NAME}} VPN', advanceOnClick: true },
      ],
      choices: [{ id: 'ch-1', label: 'Use {{VPN_HOST}} Backup', targetStepId: 'step-01' }],
      widgets: [
        {
          id: 'w-1',
          type: 'checklist',
          heading: '{{COMPANY_NAME}} Checks',
          items: [{ id: 'c1', text: 'Ping {{VPN_HOST}}', checked: false }],
        },
      ],
    });

    const detected = extractRunbookVariables(template);
    assert.deepEqual(detected, [
      'COMPANY_NAME',
      'VPN_HOST',
      'SUPPORT_EMAIL',
      'UNFILLED_VAR',
      'TENANT_ID',
    ]);

    const vars = parseKeyValueVariables([
      'COMPANY_NAME=Acme Corp',
      'VPN_HOST=vpn.acme.example',
      'SUPPORT_EMAIL=it@acme.example',
      'TENANT_ID=acme-01',
    ]);
    const { guide: rendered, substitutedNames } = applyRunbookVariables(template, vars);

    assert.equal(rendered.title, 'VPN Setup for Acme Corp');
    assert.equal(rendered.subtitle, 'Connect to vpn.acme.example');
    assert.equal(rendered.brand?.footerText, 'Support: it@acme.example');
    assert.equal(rendered.steps[0]?.codeBlock?.code, 'vpn connect vpn.acme.example --tenant acme-01');
    assert.ok(rendered.steps[0]?.bodyMarkdown?.includes('{{UNFILLED_VAR}}'));
    assert.deepEqual(substitutedNames, ['COMPANY_NAME', 'SUPPORT_EMAIL', 'TENANT_ID', 'VPN_HOST']);
    // Source template remains untouched
    assert.equal(template.title, 'VPN Setup for {{COMPANY_NAME}}');

    // Brand Kit file serialization round-trips variables cleanly
    const kitJson = serializeBrandKitFile(
      'Acme Client Kit',
      { accentColor: '#2563eb' },
      'midnight-slate',
      vars
    );
    const validatedKit = validateBrandKitImport(JSON.parse(kitJson));
    assert.equal(validatedKit.valid, true);
    assert.deepEqual(validatedKit.kit?.variables, vars);
  });

  it('batch-applies reusable redaction masks idempotently across image steps only', () => {
    const guide = createEmptyGuide({ title: 'Tenant Portal Guide' });
    guide.steps.push(
      {
        id: 'step-01',
        kind: 'image',
        title: 'Dashboard',
        media: {
          src: 'data:image/png;base64,AA==',
          mimeType: 'image/png',
          width: 1280,
          height: 720,
          alt: 'Dashboard',
          redactionsBaked: true,
        },
        annotations: [],
      },
      {
        id: 'step-02',
        kind: 'note',
        title: 'Summary Note',
        annotations: [],
      },
      {
        id: 'step-03',
        kind: 'image',
        title: 'Billing',
        media: {
          src: 'data:image/png;base64,AA==',
          mimeType: 'image/png',
          width: 1280,
          height: 720,
          alt: 'Billing',
        },
        annotations: [],
      }
    );

    const headerMask = BUILT_IN_REDACTION_MASKS[0]!;
    const firstPass = applyRedactionMaskToGuide(guide, headerMask);
    assert.equal(firstPass.stepsUpdated, 2);
    assert.equal(firstPass.regionsAdded, 2);
    assert.equal(firstPass.guide.steps[0]?.annotations.length, 1);
    assert.equal(Boolean(firstPass.guide.steps[0]?.media?.redactionsBaked), false);
    assert.equal(firstPass.guide.steps[1]?.annotations.length, 0);
    assert.equal(firstPass.guide.steps[2]?.annotations.length, 1);

    // Re-applying the same mask is idempotent
    const secondPass = applyRedactionMaskToGuide(firstPass.guide, headerMask);
    assert.equal(secondPass.stepsUpdated, 0);
    assert.equal(secondPass.regionsAdded, 0);
  });

  it('generates tamper-evident SHA-256 compliance receipts, watermarks exports, and supports CLI --var / --watermark / --compliance-receipt', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sgs-v050-cli-'));
    try {
      const guide = createEmptyGuide({ title: '{{COMPANY_NAME}} Onboarding' });
      guide.steps.push({
        id: 'step-01',
        kind: 'note',
        title: 'Sign in at {{PORTAL_URL}}',
        bodyMarkdown: 'Welcome to **{{COMPANY_NAME}}**.',
        annotations: [],
      });
      const guidePath = path.join(tmpDir, 'runbook.stepguide');
      const htmlPath = path.join(tmpDir, 'out.html');
      const receiptPath = path.join(tmpDir, 'out.compliance-receipt.json');
      fs.writeFileSync(guidePath, serializeStepGuide(guide), 'utf8');

      const stdout = execFileSync(
        process.execPath,
        [
          path.resolve('dist/cli.js'),
          'export-html',
          guidePath,
          '-o',
          htmlPath,
          '--var',
          'COMPANY_NAME=Northwind Bio',
          '--var',
          'PORTAL_URL=https://portal.northwind.example',
          '--watermark',
          'CONFIDENTIAL - INTERNAL ONLY',
          '--compliance-receipt',
          receiptPath,
        ],
        { encoding: 'utf8' }
      );
      const cliRes = JSON.parse(stdout) as {
        ok: boolean;
        variablesSubstituted: string[];
        complianceReceipt: string;
      };
      assert.equal(cliRes.ok, true);
      assert.deepEqual(cliRes.variablesSubstituted, ['COMPANY_NAME', 'PORTAL_URL']);

      const html = fs.readFileSync(htmlPath, 'utf8');
      assert.ok(html.includes('Northwind Bio Onboarding'));
      assert.ok(html.includes('CONFIDENTIAL - INTERNAL ONLY'));

      const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8')) as {
        schemaVersion: string;
        outputSha256: string;
        exifStripped: boolean;
        zeroNetworkCspConfirmed: boolean;
        watermarkApplied: string;
        variablesSubstituted: string[];
      };
      assert.equal(receipt.schemaVersion, 'stepguide-compliance-receipt/1');
      assert.equal(receipt.outputSha256, await sha256Hex(html));
      assert.equal(receipt.exifStripped, true);
      assert.equal(receipt.zeroNetworkCspConfirmed, true);
      assert.equal(receipt.watermarkApplied, 'CONFIDENTIAL - INTERNAL ONLY');
      assert.deepEqual(receipt.variablesSubstituted, ['COMPANY_NAME', 'PORTAL_URL']);
      // Receipt never leaks substituted variable values
      assert.ok(!JSON.stringify(receipt).includes('portal.northwind.example'));

      // Also verify direct buildComplianceReceipt + DOCX/PPTX watermark embedding
      const docxBytes = exportGuideToDocxBytes(guide, { watermarkText: 'STEP GUIDE STUDIO - PRO PREVIEW' });
      assert.ok(Buffer.from(docxBytes).toString('latin1').includes('STEP GUIDE STUDIO - PRO PREVIEW'));
      const pptxBytes = exportGuideToPptxBytes(guide, { watermarkText: 'STEP GUIDE STUDIO - PRO PREVIEW' });
      assert.ok(Buffer.from(pptxBytes).toString('latin1').includes('STEP GUIDE STUDIO - PRO PREVIEW'));

      const directReceipt = await buildComplianceReceipt({
        sourceGuide: guide,
        exportFormat: 'docx',
        outputFilename: 'out.docx',
        outputPayload: docxBytes,
        watermarkApplied: 'CONFIDENTIAL - INTERNAL ONLY',
      });
      assert.equal(directReceipt.outputBytes, docxBytes.byteLength);
      assert.equal(directReceipt.outputSha256, await sha256Hex(docxBytes));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('computes deterministic visual scene-change scores and picks distinct keyframe indices', () => {
    const dark = new Uint8ClampedArray([10, 10, 10, 255, 10, 10, 10, 255]);
    const darkSame = new Uint8ClampedArray([10, 10, 10, 255, 10, 10, 10, 255]);
    const bright = new Uint8ClampedArray([240, 240, 240, 255, 240, 240, 240, 255]);

    assert.equal(computeFrameDiffScore(dark, darkSame), 0);
    assert.ok(computeFrameDiffScore(dark, bright) > 0.85);

    const picked = selectSceneChangeIndices([1, 0.01, 0.02, 0.25, 0.01, 0.18, 0.005], 0.055, 8);
    assert.deepEqual(picked, [0, 3, 5]);
  });
});

describe('v0.5.1: Agent ergonomics, strict validation, unit:px, targets, lint & trust assets', () => {
  it('strictly rejects unknown ops, unknown fields with typo hints, and missing stepIds', () => {
    const base = applyLmEditOps(createEmptyGuide({ title: 'Strict Test' }), [
      { op: 'addStep', stepId: 'step-01', title: 'First Step', bodyMarkdown: 'Hello' },
    ]);

    // Unknown field "body" suggests "bodyMarkdown"
    assert.throws(
      () =>
        applyLmEditOps(base, [
          { op: 'updateStep', stepId: 'step-01', body: 'oops' } as unknown as Parameters<
            typeof applyLmEditOps
          >[1][number],
        ]),
      /Unknown field "body" on updateStep.*did you mean "bodyMarkdown"\?/
    );

    // Unknown field "width" on highlight suggests "w"
    assert.throws(
      () =>
        applyLmEditOps(base, [
          {
            op: 'addAnnotation',
            stepId: 'step-01',
            annotation: { type: 'highlight', x: 1000, y: 1000, width: 500, h: 500 },
          },
        ]),
      /Unknown field "width" on highlight annotation.*did you mean "w"\?/
    );

    // Unknown op name throws explicitly
    assert.throws(
      () =>
        applyLmEditOps(base, [
          { op: 'renameStep', stepId: 'step-01', title: 'X' } as unknown as Parameters<
            typeof applyLmEditOps
          >[1][number],
        ]),
      /Unknown op "renameStep"/
    );

    // Unknown stepId throws explicitly listing available step IDs
    assert.throws(
      () =>
        applyLmEditOps(base, [
          { op: 'updateStep', stepId: 'step-99', title: 'Missing' },
        ]),
      /Unknown stepId "step-99".*Available step IDs: step-01/
    );

    // Missing annotation object throws explicitly
    assert.throws(
      () =>
        applyLmEditOps(base, [
          { op: 'addAnnotation', stepId: 'step-01' },
        ]),
      /Missing or invalid "annotation"/
    );
  });

  it('converts unit:"px" using natural dimensions or viewport, expands targets & redactBoxes, supports duplicateStep & returnDigest:false', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-v051-px-'));
    try {
      // Write a 1000x500 PNG screenshot to disk
      const rgba = new Uint8ClampedArray(1000 * 500 * 4).fill(240);
      fs.writeFileSync(path.join(tmpDir, 'dashboard.png'), encodeRgbaToPng(rgba, 1000, 500));

      // Create via MCP with targets (unit:"px" using natural 1000x500 dimensions) + redactBoxes + returnDigest:false
      const createResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'stepguide_create',
            arguments: {
              filePath: 'guide.stepguide',
              title: 'Dashboard Walkthrough',
              returnDigest: false,
              steps: [
                {
                  title: 'Click Export Button',
                  imagePath: './dashboard.png',
                  targets: [
                    {
                      box: { x: 200, y: 100, w: 100, h: 50 },
                      unit: 'px',
                      label: 'Export CSV',
                      color: 'amber',
                    },
                  ],
                  redactBoxes: [
                    { x: 500, y: 250, w: 200, h: 50, unit: 'px', mode: 'solid' },
                  ],
                },
              ],
            },
          },
        },
        tmpDir
      );
      const createText = (createResp?.result as { content: Array<{ text: string }> }).content[0]!.text;
      const createData = JSON.parse(createText) as Record<string, unknown>;
      assert.equal(createData.stepCount, 1);
      assert.equal(createData.digest, undefined, 'returnDigest:false should omit full digest');

      const saved = JSON.parse(
        fs.readFileSync(path.join(tmpDir, 'guide.stepguide'), 'utf8')
      ) as StepGuideV1;
      const anns = saved.steps[0]!.annotations;
      assert.equal(anns.length, 3, 'targets produces highlight + hotspot, redactBoxes adds redaction');
      // Highlight: x=200/1000=2000, y=100/500=2000, w=100/1000=1000, h=50/500=1000
      assert.deepEqual(
        { type: anns[0]!.type, x: (anns[0] as { x: number }).x, y: (anns[0] as { y: number }).y, w: (anns[0] as { w: number }).w, h: (anns[0] as { h: number }).h },
        { type: 'highlight', x: 2000, y: 2000, w: 1000, h: 1000 }
      );
      // Centered numbered hotspot: x=2500, y=2500, stepBadge="1"
      assert.deepEqual(
        {
          type: anns[1]!.type,
          x: (anns[1] as { x: number }).x,
          y: (anns[1] as { y: number }).y,
          stepBadge: (anns[1] as { stepBadge?: string }).stepBadge,
          label: (anns[1] as { label?: string }).label,
        },
        { type: 'hotspot', x: 2500, y: 2500, stepBadge: '1', label: 'Export CSV' }
      );
      // Redaction: x=5000, y=5000, w=2000, h=1000, mode='solid'
      assert.equal(anns[2]!.type, 'redaction');
      assert.equal((anns[2] as RedactionAnnotation).x, 5000);
      assert.equal((anns[2] as RedactionAnnotation).w, 2000);

      // Edit via MCP: duplicateStep sharing imagePath + addAnnotation with DPR viewport override + returnDigest:false
      const editResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'stepguide_edit',
            arguments: {
              filePath: 'guide.stepguide',
              returnDigest: false,
              operations: [
                {
                  op: 'duplicateStep',
                  stepId: 'step-01',
                  newStepId: 'step-02',
                  title: 'Review Filter Bar',
                  copyAnnotations: false,
                },
                {
                  op: 'addAnnotation',
                  stepId: 'step-02',
                  annotation: {
                    type: 'hotspot',
                    x: 250,
                    y: 125,
                    unit: 'px',
                    viewport: { width: 500, height: 250 },
                    label: 'DPR Center',
                  },
                },
              ],
            },
          },
        },
        tmpDir
      );
      const editText = (editResp?.result as { content: Array<{ text: string }> }).content[0]!.text;
      const editData = JSON.parse(editText) as {
        stepCount: number;
        changedStepIds: { added: string[]; modified: string[]; removed: string[] };
        digest?: unknown;
      };
      assert.equal(editData.stepCount, 2);
      assert.deepEqual(editData.changedStepIds.added, ['step-02']);
      assert.equal(editData.digest, undefined);

      const edited = JSON.parse(
        fs.readFileSync(path.join(tmpDir, 'guide.stepguide'), 'utf8')
      ) as StepGuideV1;
      assert.equal(edited.steps[1]!.media?.src, './dashboard.png');
      assert.equal(edited.steps[1]!.annotations.length, 1);
      assert.equal((edited.steps[1]!.annotations[0] as { x: number }).x, 5000);
      assert.equal((edited.steps[1]!.annotations[0] as { y: number }).y, 5000);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('protects existing files on stepguide_import_images create:true unless overwrite:true and supports single-pass manifest', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-v051-import-'));
    try {
      const imgDir = path.join(tmpDir, 'shots');
      fs.mkdirSync(imgDir, { recursive: true });
      const pngBuf = encodeRgbaToPng(new Uint8ClampedArray(200 * 100 * 4).fill(220), 200, 100);
      fs.writeFileSync(path.join(imgDir, '01-login.png'), pngBuf);
      fs.writeFileSync(path.join(imgDir, '02-settings.png'), pngBuf);

      // Initial import with manifest
      const firstResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'stepguide_import_images',
            arguments: {
              sourcePath: './shots',
              filePath: './imported.stepguide',
              create: true,
              title: 'Manifest Import',
              returnDigest: false,
              manifest: [
                {
                  image: '01-login.png',
                  title: 'Sign in with SSO',
                  bodyMarkdown: 'Enter your corporate email.',
                  targets: [
                    { box: { x: 40, y: 20, w: 80, h: 20 }, unit: 'px', label: 'Continue' },
                  ],
                },
              ],
            },
          },
        },
        tmpDir
      );
      assert.ok(!((firstResp?.result as { isError?: boolean }).isError));
      const importedGuide = JSON.parse(
        fs.readFileSync(path.join(tmpDir, 'imported.stepguide'), 'utf8')
      ) as StepGuideV1;
      assert.equal(importedGuide.steps[0]!.title, 'Sign in with SSO');
      assert.equal(importedGuide.steps[0]!.bodyMarkdown, 'Enter your corporate email.');
      assert.equal(importedGuide.steps[0]!.annotations.length, 2);

      // Calling create:true again WITHOUT overwrite:true must fail
      const blockedResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'stepguide_import_images',
            arguments: {
              sourcePath: './shots',
              filePath: './imported.stepguide',
              create: true,
            },
          },
        },
        tmpDir
      );
      assert.equal((blockedResp?.result as { isError?: boolean }).isError, true);
      const errText = (blockedResp?.result as { content: Array<{ text: string }> }).content[0]!.text;
      assert.match(errText, /overwrite: true/i);

      // With overwrite:true it succeeds
      const overwriteResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'stepguide_import_images',
            arguments: {
              sourcePath: './shots',
              filePath: './imported.stepguide',
              create: true,
              overwrite: true,
              returnDigest: false,
            },
          },
        },
        tmpDir
      );
      assert.ok(!((overwriteResp?.result as { isError?: boolean }).isError));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('flags blind-agent lint issues via stepguide_validate, lintStepGuide, CLI validate --lint, and enhanced annotationSummary', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-v051-lint-'));
    try {
      const pngBuf = encodeRgbaToPng(new Uint8ClampedArray(100 * 100 * 4).fill(200), 100, 100);
      fs.writeFileSync(path.join(tmpDir, 'screen.png'), pngBuf);

      const rawGuide = {
        schemaVersion: 1,
        id: 'lint-demo',
        title: 'Lint Demo',
        createdAt: '2026-12-10T00:00:00.000Z',
        updatedAt: '2026-12-10T00:00:00.000Z',
        theme: 'paper-light',
        frameStyle: 'browser',
        defaultViewMode: 'tour',
        steps: [
          {
            id: 'step-01',
            kind: 'image',
            title: '01_raw_screenshot.png',
            media: { src: './screen.png', mimeType: 'image/png', width: 100, height: 100, alt: 's1' },
            annotations: [
              { id: 'hl-01', type: 'highlight', x: 500, y: 500, w: 4, h: 5 },
              { id: 'rd-01', type: 'redaction', x: 9500, y: 1000, w: 1200, h: 500, mode: 'pixelate' },
            ],
          },
          {
            id: 'step-02',
            kind: 'image',
            title: 'Second View',
            media: { src: './screen.png', mimeType: 'image/png', width: 100, height: 100, alt: 's2' },
            annotations: [],
          },
        ],
      };

      const guidePath = path.join(tmpDir, 'lint.stepguide');
      fs.writeFileSync(guidePath, JSON.stringify(rawGuide, null, 2));

      // MCP stepguide_validate
      const valResp = handleMcpRequest(
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'stepguide_validate',
            arguments: { filePath: 'lint.stepguide' },
          },
        },
        tmpDir
      );
      const valData = JSON.parse(
        (valResp?.result as { content: Array<{ text: string }> }).content[0]!.text
      ) as { lintIssues: Array<{ code: string }> };
      const codes = new Set(valData.lintIssues.map(i => i.code));
      assert.ok(codes.has('TINY_ANNOTATION_BOX'));
      assert.ok(codes.has('OUT_OF_BOUNDS_ANNOTATION'));
      assert.ok(codes.has('RAW_FILENAME_TITLE'));
      assert.ok(codes.has('UNANNOTATED_IMAGE_STEP'));
      assert.ok(codes.has('DUPLICATE_IMAGE_PATH'));
      assert.ok(codes.has('UNBAKED_REDACTION'));

      // Enhanced annotationSummary includes #id and [TINY]
      const parsedGuide = validateStepGuide(rawGuide, { fix: true }).guide!;
      const digest = createCompactDigest(parsedGuide);
      assert.ok(digest.steps[0]!.annotationSummary[0]!.includes('highlight#hl-01'));
      assert.ok(digest.steps[0]!.annotationSummary[0]!.includes('[TINY]'));
      assert.ok(lintStepGuide(parsedGuide).issues.length >= 4);

      // CLI validate --lint returns lintIssues cleanly
      const cliOut = execFileSync(
        process.execPath,
        [path.resolve('dist/cli.js'), 'validate', guidePath, '--fix', '--lint'],
        { encoding: 'utf8' }
      );
      const cliJson = JSON.parse(cliOut) as { valid: boolean; lintIssues: Array<{ code: string }> };
      assert.equal(cliJson.valid, true);
      assert.ok(cliJson.lintIssues.some(i => i.code === 'TINY_ANNOTATION_BOX'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('publishes static landing page at /, workspace at /app/, JSON-LD SoftwareApplication, and static trust files in dist/web/', () => {
    const webDir = path.resolve('dist/web');
    const indexHtml = fs.readFileSync(path.join(webDir, 'index.html'), 'utf8');
    const htmlWithoutScripts = indexHtml.replace(/<script[\s\S]*?<\/script>/gi, '');
    assert.ok(/<h1\b/i.test(htmlWithoutScripts));
    assert.ok(htmlWithoutScripts.includes('Step Guide Studio'));
    assert.ok(htmlWithoutScripts.includes('$29'));
    assert.ok(htmlWithoutScripts.includes('./app/'));
    assert.ok(indexHtml.includes('application/ld+json'));
    assert.ok(indexHtml.includes('"SoftwareApplication"'));
    assert.ok(indexHtml.includes('privacy.html'));
    assert.ok(fs.existsSync(path.join(webDir, 'landing.css')));
    assert.ok(fs.existsSync(path.join(webDir, 'landing.js')));
    assert.ok(fs.existsSync(path.join(webDir, 'app', 'index.html')));
    assert.ok(fs.existsSync(path.join(webDir, 'privacy.html')));
    assert.ok(fs.existsSync(path.join(webDir, 'robots.txt')));
    assert.ok(fs.existsSync(path.join(webDir, 'sitemap.xml')));
    assert.ok(fs.existsSync(path.join(webDir, '.well-known', 'security.txt')));
  });
});

describe('Local PWA installation helpers & manifest/SW config', () => {
  it('detects iOS / iPadOS devices, standalone mode, and install prompt lifecycle cleanly', () => {
    assert.equal(isIosDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }), true);
    assert.equal(isIosDevice({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 }), true);
    assert.equal(isIosDevice({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0 }), false);
    assert.equal(isIosDevice({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }), false);

    // Mock minimal browser window & localStorage for lifecycle test
    const listeners = new Map<string, Array<(ev: unknown) => void>>();
    let standaloneMatches = false;
    const storageMap = new Map<string, string>();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    const prevStorage = (globalThis as Record<string, unknown>).localStorage;

    (globalThis as Record<string, unknown>).window = {
      addEventListener(type: string, fn: (ev: unknown) => void) {
        const list = listeners.get(type) ?? [];
        list.push(fn);
        listeners.set(type, list);
      },
      matchMedia(query: string) {
        return {
          matches: query.includes('standalone') ? standaloneMatches : false,
          addEventListener() {},
        };
      },
    };
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => storageMap.set(k, v),
      removeItem: (k: string) => storageMap.delete(k),
    };

    try {
      resetPwaInstallStateForTests();
      assert.equal(isRunningStandalone(), false);
      assert.equal(getPwaInstalledState(), false);
      assert.equal(loadInstallBannerDismissed(), false);
      saveInstallBannerDismissed(true);
      assert.equal(loadInstallBannerDismissed(), true);
      saveInstallBannerDismissed(false);
      assert.equal(loadInstallBannerDismissed(), false);

      const updates: Array<{ hasPrompt: boolean; installed: boolean }> = [];
      const unsub = subscribePwaInstallState((prompt, installed) => {
        updates.push({ hasPrompt: Boolean(prompt), installed });
      });
      initEarlyPwaCapture();

      let prevented = false;
      const fakeEvent = {
        preventDefault() {
          prevented = true;
        },
        async prompt() {},
        userChoice: Promise.resolve({ outcome: 'accepted' as const }),
      } as unknown as BeforeInstallPromptEventLike;

      for (const fn of listeners.get('beforeinstallprompt') ?? []) fn(fakeEvent);
      assert.equal(prevented, true);
      assert.equal(getCapturedInstallPrompt(), fakeEvent);
      assert.deepEqual(updates.at(-1), { hasPrompt: true, installed: false });

      // Accepting clears prompt and marks installed
      clearCapturedInstallPrompt(true);
      assert.equal(getCapturedInstallPrompt(), null);
      assert.equal(getPwaInstalledState(), true);
      assert.deepEqual(updates.at(-1), { hasPrompt: false, installed: true });

      // Reset and test appinstalled event
      resetPwaInstallStateForTests();
      standaloneMatches = true;
      assert.equal(isRunningStandalone(), true);
      assert.equal(getPwaInstalledState(), true);

      unsub();
    } finally {
      resetPwaInstallStateForTests();
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
      if (prevStorage === undefined) {
        delete (globalThis as Record<string, unknown>).localStorage;
      } else {
        (globalThis as Record<string, unknown>).localStorage = prevStorage;
      }
    }
  });

  it('publishes split maskable/any 512px icons in manifest.webmanifest with start_url /app/ and network-first SW for core code', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve('dist/web/manifest.webmanifest'), 'utf8')
    ) as {
      id?: string;
      start_url?: string;
      scope?: string;
      display?: string;
      icons: Array<{ sizes: string; purpose?: string }>;
    };
    assert.equal(manifest.id, '/');
    assert.equal(manifest.start_url, '/app/');
    assert.equal(manifest.scope, '/');
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.icons.some(i => i.sizes === '512x512' && i.purpose === 'any'));
    assert.ok(manifest.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));
    assert.ok(!manifest.icons.some(i => i.purpose === 'any maskable'));

    const swSrc = fs.readFileSync(path.resolve('dist/web/sw.js'), 'utf8');
    assert.ok(swSrc.includes('./app/index.html'));
    assert.ok(swSrc.includes('./landing.css'));
    assert.ok(swSrc.includes('./landing.js'));
    assert.ok(swSrc.includes('./privacy.html'));
    assert.ok(swSrc.includes('isHtmlOrCoreCode'));
  });
});
