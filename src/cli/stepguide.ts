import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { STARTER_DEMOS } from '../core/demos.js';
import {
  type AnnotationColor,
  type CalloutTone,
  type FrameStyle,
  type GuideThemeId,
  type MediaMimeType,
  type RedactionMode,
  type StepAnnotation,
  type StepCallout,
  type StepCodeBlock,
  type StepGuideV1,
  type StepItem,
  type StepKind,
  type ViewMode,
  createEmptyGuide,
  nextAnnotationId,
  nextStepId,
  serializeStepGuide,
} from '../core/schema.js';
import {
  createCompactDigest,
  createFullDigest,
  lintStepGuide,
  sanitizeSvgMarkup,
  validateStepGuide,
} from '../core/validate.js';
import { normalizeAnnotationColor } from '../core/themes.js';
import {
  type ComplianceExportFormat,
  buildComplianceReceipt,
} from '../core/complianceReceipt.js';
import {
  applyRunbookVariables,
  parseKeyValueVariables,
} from '../core/runbookVars.js';
import { exportGuideToDocxBytes } from '../export/docxExporter.js';
import { exportGuideToPptxBytes } from '../export/pptxExporter.js';
import {
  UnbakedRedactionError,
  exportGuideToEncryptedHtml,
  exportGuideToInteractiveHtml,
} from '../export/htmlExporter.js';
import { exportGuideToMarkdown } from '../export/markdownExporter.js';
import { runStdioMcpServer } from '../mcp/mcpServer.js';
import { readImageDimensionsFromBuffer } from '../media/imageDimensions.js';
export { readImageDimensionsFromBuffer };
import {
  type ImportManifestEntry,
  importImagesBundleSync,
} from '../media/nodeBundleImport.js';
import { bakeStepGuideRedactionsInNode } from '../media/nodeRedactionBaker.js';
import {
  type LmEditOp,
  applyLmEditOps,
  findMissingSidecarAssets,
} from '../vscode/lmOps.js';

declare const __APP_VERSION__: string | undefined;

function detectMimeFromPath(filePath: string): MediaMimeType {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.webp') return 'image/webp';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.svg') return 'image/svg+xml';
  return 'image/png';
}

function loadGuideFile(filePath: string): StepGuideV1 {
  const absPath = path.resolve(filePath);
  const raw = fs.readFileSync(absPath, 'utf8');
  const parsed = JSON.parse(raw) as unknown;
  const validated = validateStepGuide(parsed, { fix: true });
  if (!validated.guide) {
    throw new Error(
      `Invalid .stepguide file "${filePath}": ${validated.issues.map(i => i.message).join('; ')}`
    );
  }
  return validated.guide;
}

function saveGuideFile(filePath: string, guide: StepGuideV1): void {
  const absPath = path.resolve(filePath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  guide.updatedAt = new Date().toISOString();
  fs.writeFileSync(absPath, serializeStepGuide(guide), 'utf8');
}

function resolveSidecarMediaForExport(guide: StepGuideV1, guideDir: string): StepGuideV1 {
  return {
    ...guide,
    steps: guide.steps.map(step => {
      if (!step.media || step.media.src.startsWith('data:')) {
        return step;
      }
      const assetPath = path.resolve(guideDir, step.media.src);
      if (!fs.existsSync(assetPath)) {
        throw new Error(`Referenced media file not found: ${assetPath}`);
      }
      const buf = fs.readFileSync(assetPath);
      const mimeType = step.media.mimeType || detectMimeFromPath(assetPath);
      const dataUrl =
        mimeType === 'image/svg+xml'
          ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
              sanitizeSvgMarkup(buf.toString('utf8')).svg
            )}`
          : `data:${mimeType};base64,${buf.toString('base64')}`;
      return {
        ...step,
        media: {
          ...step.media,
          src: dataUrl,
          mimeType,
        },
      };
    }),
  };
}

function resolveDistAsset(filename: string): string {
  const cliDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(cliDir, filename),
    path.resolve('dist', filename),
    path.resolve('dist/web', filename),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf8');
    }
  }
  throw new Error(
    `Could not locate built runtime asset "${filename}". Run "npm run build" first.`
  );
}

function parseHotspotArg(raw: string, existing: readonly StepAnnotation[]): StepAnnotation {
  const [coordsPart, labelPart] = raw.split(':');
  const [xStr, yStr] = (coordsPart ?? '').split(',');
  return {
    id: nextAnnotationId(existing, 'hs'),
    type: 'hotspot',
    x: Number(xStr ?? 5000),
    y: Number(yStr ?? 5000),
    label: labelPart?.trim() || undefined,
    advanceOnClick: true,
  };
}

function parseRectArg(
  raw: string,
  kind: 'highlight' | 'redaction',
  existing: readonly StepAnnotation[]
): StepAnnotation {
  const [coordsPart, extraPart] = raw.split(':');
  const [xStr, yStr, wStr, hStr] = (coordsPart ?? '').split(',');
  const x = Number(xStr ?? 1000);
  const y = Number(yStr ?? 1000);
  const w = Number(wStr ?? 2000);
  const h = Number(hStr ?? 1000);
  if (kind === 'redaction') {
    const mode: RedactionMode =
      extraPart === 'solid' || extraPart === 'blur' || extraPart === 'pixelate'
        ? extraPart
        : 'pixelate';
    return {
      id: nextAnnotationId(existing, 'red'),
      type: 'redaction',
      x,
      y,
      w,
      h,
      mode,
      strength: 7,
    };
  }
  const color: AnnotationColor = normalizeAnnotationColor(extraPart) ?? 'accent';
  return {
    id: nextAnnotationId(existing, 'hl'),
    type: 'highlight',
    x,
    y,
    w,
    h,
    color,
  };
}

function parseArrowArg(raw: string, existing: readonly StepAnnotation[]): StepAnnotation {
  const [coordsPart, colorPart] = raw.split(':');
  const [x1Str, y1Str, x2Str, y2Str] = (coordsPart ?? '').split(',');
  const color: AnnotationColor = normalizeAnnotationColor(colorPart) ?? 'accent';
  return {
    id: nextAnnotationId(existing, 'ar'),
    type: 'arrow',
    x1: Number(x1Str ?? 2000),
    y1: Number(y1Str ?? 2000),
    x2: Number(x2Str ?? 5000),
    y2: Number(y2Str ?? 5000),
    color,
  };
}

function parseCalloutArg(raw: string): StepCallout {
  const trimmed = raw.trim();
  const colonIdx = trimmed.indexOf(':');
  let tone: CalloutTone = 'info';
  let text = trimmed;
  if (colonIdx > 0) {
    const maybeTone = trimmed.slice(0, colonIdx).trim().toLowerCase();
    if (maybeTone === 'info' || maybeTone === 'tip' || maybeTone === 'warning') {
      tone = maybeTone;
      text = trimmed.slice(colonIdx + 1).trim();
    }
  } else if (colonIdx === 0) {
    text = trimmed.slice(1).trim();
  }
  if (!text) {
    throw new Error('Invalid --callout value. Expected <tone:text> or <text>.');
  }
  return { tone, text };
}

function printHelp(): void {
  const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.5.2';
  console.log(`Step Guide Studio CLI v${version}

Usage:
  stepguide create <file.stepguide> --title "<Title>" [--subtitle "..."] [--author "..."] [--theme paper-light] [--frame none|browser|window|minimal] [--mode tour|guide]
  stepguide inspect <file.stepguide> [--compact | --full | --no-compact] [--step <id>]
  stepguide add-step <file.stepguide> --title "<Title>" [--kind image|note|code|diagram]
            [--image ./shot.png] [--inline] [--note "<Markdown>"] [--note-file ./note.md]
            [--callout info|tip|warning:text]
            [--hotspot x,y[:label]] [--highlight x,y,w,h[:color]]
            [--arrow x1,y1,x2,y2[:color]] [--redact x,y,w,h[:pixelate|solid|blur]]
            [--code "<Snippet>"] [--code-file ./snippet.sh] [--lang bash] [--caption "..."]
            [--svg "<svg>...</svg>"] [--svg-file ./diagram.svg]
  stepguide edit <file.stepguide> --ops <ops.json>
  stepguide import-images <dir-or-zip> --guide <file.stepguide> [--create] [--overwrite] [--title "<Title>"] [--theme paper-light] [--inline] [--svg-as-image] [--manifest <manifest.json>]
  stepguide validate <file.stepguide> [--fix] [--lint]
  stepguide export-html <file.stepguide> -o <out.html> [--mode tour|guide] [--password <pw>] [--var KEY=VALUE]... [--watermark "<Text>"] [--compliance-receipt <out.json>] [--bake] [--allow-unbaked]
  stepguide export-docx <file.stepguide> -o <out.docx> [--var KEY=VALUE]... [--watermark "<Text>"] [--compliance-receipt <out.json>] [--bake] [--allow-unbaked]
  stepguide export-pptx <file.stepguide> -o <out.pptx> [--var KEY=VALUE]... [--watermark "<Text>"] [--compliance-receipt <out.json>] [--bake] [--allow-unbaked]
  stepguide export-md <file.stepguide> -o <out.md> [--assets-dir ./assets] [--inline] [--var KEY=VALUE]... [--bake] [--allow-unbaked]
  stepguide demo <demo-configure-2fa|demo-checkout-bug|demo-client-onboarding> -o <out.stepguide>
`);
}

export async function runCli(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') {
    printHelp();
    return 0;
  }

  try {
    if (command === 'create') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          title: { type: 'string' },
          subtitle: { type: 'string' },
          author: { type: 'string' },
          theme: { type: 'string' },
          frame: { type: 'string' },
          mode: { type: 'string' },
        },
      });
      const outPath = positionals[0];
      if (!outPath) throw new Error('Missing output .stepguide path.');
      if (
        values.frame &&
        values.frame !== 'none' &&
        values.frame !== 'browser' &&
        values.frame !== 'window' &&
        values.frame !== 'minimal'
      ) {
        throw new Error(
          `Invalid --frame "${values.frame}". Expected none, browser, window, or minimal.`
        );
      }
      if (values.mode && values.mode !== 'tour' && values.mode !== 'guide') {
        throw new Error(`Invalid --mode "${values.mode}". Expected tour or guide.`);
      }
      const guide = createEmptyGuide({
        title: values.title || 'Untitled Step Guide',
        subtitle: values.subtitle,
        author: values.author,
        theme: (values.theme as GuideThemeId) || 'paper-light',
        frameStyle: (values.frame as FrameStyle) || 'browser',
        defaultViewMode: (values.mode as ViewMode) || 'tour',
      });
      saveGuideFile(outPath, guide);
      console.log(JSON.stringify({ ok: true, file: path.resolve(outPath), id: guide.id }));
      return 0;
    }

    if (command === 'inspect') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        allowNegative: true,
        options: {
          compact: { type: 'boolean', default: true },
          full: { type: 'boolean', default: false },
          step: { type: 'string' },
        },
      });
      const filePath = positionals[0];
      if (!filePath) throw new Error('Missing .stepguide file path.');
      const guide = loadGuideFile(filePath);
      const stepId = values.step?.trim() || undefined;
      const useFull = values.full || !values.compact || Boolean(stepId);
      const digest = useFull
        ? createFullDigest(guide, stepId)
        : createCompactDigest(guide);
      console.log(JSON.stringify(digest, null, 2));
      return 0;
    }

    if (command === 'add-step') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          title: { type: 'string' },
          kind: { type: 'string' },
          image: { type: 'string' },
          inline: { type: 'boolean', default: false },
          note: { type: 'string' },
          'note-file': { type: 'string' },
          callout: { type: 'string' },
          code: { type: 'string' },
          'code-file': { type: 'string' },
          lang: { type: 'string' },
          caption: { type: 'string' },
          svg: { type: 'string' },
          'svg-file': { type: 'string' },
          hotspot: { type: 'string', multiple: true },
          highlight: { type: 'string', multiple: true },
          arrow: { type: 'string', multiple: true },
          redact: { type: 'string', multiple: true },
          'file-ref': { type: 'string' },
        },
      });
      const filePath = positionals[0];
      if (!filePath) throw new Error('Missing .stepguide file path.');
      const guide = loadGuideFile(filePath);

      const noteContent = values['note-file']
        ? fs.readFileSync(path.resolve(values['note-file']), 'utf8')
        : values.note;
      const codeContent = values['code-file']
        ? fs.readFileSync(path.resolve(values['code-file']), 'utf8')
        : values.code;
      const svgMarkup =
        values.svg !== undefined
          ? values.svg
          : values['svg-file']
            ? fs.readFileSync(path.resolve(values['svg-file']), 'utf8')
            : undefined;

      const inferredKind: StepKind = values.kind
        ? (values.kind as StepKind)
        : values.image
          ? 'image'
          : codeContent !== undefined
            ? 'code'
            : svgMarkup !== undefined
              ? 'diagram'
              : 'note';

      const annotations: StepAnnotation[] = [];
      for (const h of values.hotspot ?? []) {
        annotations.push(parseHotspotArg(h, annotations));
      }
      for (const hl of values.highlight ?? []) {
        annotations.push(parseRectArg(hl, 'highlight', annotations));
      }
      for (const ar of values.arrow ?? []) {
        annotations.push(parseArrowArg(ar, annotations));
      }
      for (const red of values.redact ?? []) {
        annotations.push(parseRectArg(red, 'redaction', annotations));
      }

      const stepId = nextStepId(guide.steps);
      const step: StepItem = {
        id: stepId,
        kind: inferredKind,
        title: values.title?.trim() || `Step ${guide.steps.length + 1}`,
        bodyMarkdown: noteContent,
        callout: values.callout !== undefined ? parseCalloutArg(values.callout) : undefined,
        annotations,
        metadata: { source: 'agent' },
      };

      if (values.image) {
        const imgAbs = path.resolve(values.image);
        const buf = fs.readFileSync(imgAbs);
        const mimeType = detectMimeFromPath(imgAbs);
        const dims = readImageDimensionsFromBuffer(buf, mimeType);
        const guideDir = path.dirname(path.resolve(filePath));
        const src = values.inline
          ? mimeType === 'image/svg+xml'
            ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
                sanitizeSvgMarkup(buf.toString('utf8')).svg
              )}`
            : `data:${mimeType};base64,${buf.toString('base64')}`
          : `./${path.relative(guideDir, imgAbs).replace(/\\/g, '/')}`;

        step.media = {
          src,
          mimeType,
          width: dims.width,
          height: dims.height,
          alt: step.title,
        };
      }

      if (codeContent !== undefined) {
        step.codeBlock = {
          language: values.lang || 'bash',
          code: codeContent,
          caption: values.caption,
        };
      }

      if (svgMarkup !== undefined) {
        step.diagramSvg = sanitizeSvgMarkup(svgMarkup).svg;
      }

      if (values['file-ref']?.trim()) {
        const rawRef = values['file-ref'].trim();
        const m = rawRef.match(/^(.+?)(?::(\d+)(?:-(\d+))?)?$/);
        if (m && m[1]) {
          step.metadata = {
            ...step.metadata,
            fileRef: {
              path: m[1].trim(),
              ...(m[2] ? { startLine: Number(m[2]) } : {}),
              ...(m[3] ? { endLine: Number(m[3]) } : {}),
            },
          };
        }
      }

      guide.steps.push(step);
      saveGuideFile(filePath, guide);
      console.log(JSON.stringify({ ok: true, stepId, totalSteps: guide.steps.length }));
      return 0;
    }

    if (command === 'mcp') {
      const { values } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          root: { type: 'string' },
        },
      });
      const rootDir = values.root ? path.resolve(values.root) : process.cwd();
      runStdioMcpServer(rootDir);
      return -1;
    }

    if (command === 'bake') {
      const { positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {},
      });
      const filePath = positionals[0];
      if (!filePath) throw new Error('Usage: stepguide bake <file.stepguide>');
      const rawGuide = loadGuideFile(filePath);
      const resolvedGuide = resolveSidecarMediaForExport(
        rawGuide,
        path.dirname(path.resolve(filePath))
      );
      const baked = bakeStepGuideRedactionsInNode(resolvedGuide);
      saveGuideFile(filePath, baked.guide);
      console.log(
        JSON.stringify({
          ok: true,
          bakedStepIds: baked.bakedStepIds,
          skippedStepIds: baked.skippedStepIds,
        })
      );
      return 0;
    }

    if (command === 'edit') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          ops: { type: 'string' },
        },
      });
      const filePath = positionals[0];
      if (!filePath || !values.ops) {
        throw new Error('Usage: stepguide edit <file.stepguide> --ops <ops.json>');
      }
      const absGuide = path.resolve(filePath);
      const guide = loadGuideFile(absGuide);
      const rawOps = JSON.parse(fs.readFileSync(path.resolve(values.ops), 'utf8')) as unknown;
      if (!Array.isArray(rawOps)) {
        throw new Error('Operations JSON must be an array.');
      }
      const updated = applyLmEditOps(
        guide,
        rawOps as LmEditOp[],
        new Date().toISOString(),
        path.dirname(absGuide)
      );
      saveGuideFile(absGuide, updated);
      console.log(JSON.stringify({ ok: true, stepCount: updated.steps.length }));
      return 0;
    }

    if (command === 'validate') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          fix: { type: 'boolean', default: false },
          lint: { type: 'boolean', default: false },
        },
      });
      const filePath = positionals[0];
      if (!filePath) throw new Error('Missing .stepguide file path.');
      const absGuide = path.resolve(filePath);
      const raw = JSON.parse(fs.readFileSync(absGuide, 'utf8')) as unknown;
      const result = validateStepGuide(raw, { fix: values.fix });
      if (values.fix && result.guide) {
        saveGuideFile(absGuide, result.guide);
      }
      const lintPayload: Record<string, unknown> = {};
      let lintHasError = false;
      if (values.lint) {
        const lintGuide =
          result.guide ?? validateStepGuide(raw, { fix: true }).guide;
        const missingSidecarAssets = lintGuide
          ? findMissingSidecarAssets(lintGuide, path.dirname(absGuide))
          : [];
        const lintReport = lintGuide
          ? lintStepGuide(lintGuide, { rawInput: raw, missingSidecarAssets })
          : { issues: [], counts: { error: 0, warning: 0, info: 0 } };
        lintPayload.lintIssues = lintReport.issues;
        lintPayload.lintCounts = lintReport.counts;
        lintHasError = lintReport.counts.error > 0;
      }
      console.log(
        JSON.stringify(
          {
            valid: result.valid && !lintHasError,
            fixed: Boolean(values.fix && result.guide),
            issues: result.issues,
            ...lintPayload,
          },
          null,
          2
        )
      );
      return result.valid && !lintHasError ? 0 : 1;
    }

    if (command === 'export-html') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          output: { type: 'string', short: 'o' },
          mode: { type: 'string' },
          password: { type: 'string' },
          watermark: { type: 'string' },
          'compliance-receipt': { type: 'string' },
          var: { type: 'string', multiple: true },
          bake: { type: 'boolean', default: false },
          'allow-unbaked': { type: 'boolean', default: false },
        },
      });
      const filePath = positionals[0];
      const outPath = values.output;
      if (!filePath || !outPath) {
        throw new Error('Usage: stepguide export-html <file.stepguide> -o <out.html>');
      }
      const rawGuide = loadGuideFile(filePath);
      const cliVars = parseKeyValueVariables(values.var ?? []);
      const subRes = applyRunbookVariables(rawGuide, cliVars);
      let resolvedGuide = resolveSidecarMediaForExport(
        subRes.guide,
        path.dirname(path.resolve(filePath))
      );
      const preBakeSource = resolvedGuide;
      if (values.bake) {
        resolvedGuide = bakeStepGuideRedactionsInNode(resolvedGuide).guide;
      }
      const viewerJs = resolveDistAsset('viewer.js');
      const viewerCss = resolveDistAsset('viewer.css');
      const watermarkText = values.watermark?.trim() || undefined;
      const html = values.password?.trim()
        ? await exportGuideToEncryptedHtml(resolvedGuide, {
            viewerJs,
            viewerCss,
            defaultViewMode: values.mode as ViewMode | undefined,
            allowUnbakedRedactions: values['allow-unbaked'],
            password: values.password.trim(),
          })
        : exportGuideToInteractiveHtml(resolvedGuide, {
            viewerJs,
            viewerCss,
            defaultViewMode: values.mode as ViewMode | undefined,
            allowUnbakedRedactions: values['allow-unbaked'],
            watermarkText,
          });
      const absOut = path.resolve(outPath);
      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      fs.writeFileSync(absOut, html, 'utf8');
      let receiptPath: string | undefined;
      if (values['compliance-receipt']?.trim()) {
        const format: ComplianceExportFormat = values.password?.trim() ? 'html-encrypted' : 'html';
        const receipt = await buildComplianceReceipt({
          sourceGuide: preBakeSource,
          exportFormat: format,
          outputFilename: path.basename(absOut),
          outputPayload: html,
          watermarkApplied: watermarkText,
          variablesSubstituted: subRes.substitutedNames,
        });
        receiptPath = path.resolve(values['compliance-receipt'].trim());
        fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
        fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
      }
      console.log(
        JSON.stringify({
          ok: true,
          output: absOut,
          encrypted: Boolean(values.password?.trim()),
          bytes: Buffer.byteLength(html, 'utf8'),
          ...(subRes.substitutedNames.length > 0
            ? { variablesSubstituted: subRes.substitutedNames }
            : {}),
          ...(receiptPath ? { complianceReceipt: receiptPath } : {}),
        })
      );
      return 0;
    }

    if (command === 'export-docx') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          output: { type: 'string', short: 'o' },
          watermark: { type: 'string' },
          'compliance-receipt': { type: 'string' },
          var: { type: 'string', multiple: true },
          bake: { type: 'boolean', default: false },
          'allow-unbaked': { type: 'boolean', default: false },
        },
      });
      const filePath = positionals[0];
      const outPath = values.output;
      if (!filePath || !outPath) {
        throw new Error('Usage: stepguide export-docx <file.stepguide> -o <out.docx>');
      }
      const rawGuide = loadGuideFile(filePath);
      const cliVars = parseKeyValueVariables(values.var ?? []);
      const subRes = applyRunbookVariables(rawGuide, cliVars);
      let resolvedGuide = resolveSidecarMediaForExport(
        subRes.guide,
        path.dirname(path.resolve(filePath))
      );
      const preBakeSource = resolvedGuide;
      if (values.bake) {
        resolvedGuide = bakeStepGuideRedactionsInNode(resolvedGuide).guide;
      }
      const watermarkText = values.watermark?.trim() || undefined;
      const bytes = exportGuideToDocxBytes(resolvedGuide, {
        allowUnbakedRedactions: values['allow-unbaked'],
        watermarkText,
      });
      const absOut = path.resolve(outPath);
      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      fs.writeFileSync(absOut, Buffer.from(bytes));
      let receiptPath: string | undefined;
      if (values['compliance-receipt']?.trim()) {
        const receipt = await buildComplianceReceipt({
          sourceGuide: preBakeSource,
          exportFormat: 'docx',
          outputFilename: path.basename(absOut),
          outputPayload: bytes,
          watermarkApplied: watermarkText,
          variablesSubstituted: subRes.substitutedNames,
        });
        receiptPath = path.resolve(values['compliance-receipt'].trim());
        fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
        fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
      }
      console.log(
        JSON.stringify({
          ok: true,
          output: absOut,
          bytes: bytes.byteLength,
          ...(subRes.substitutedNames.length > 0
            ? { variablesSubstituted: subRes.substitutedNames }
            : {}),
          ...(receiptPath ? { complianceReceipt: receiptPath } : {}),
        })
      );
      return 0;
    }

    if (command === 'export-pptx') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          output: { type: 'string', short: 'o' },
          watermark: { type: 'string' },
          'compliance-receipt': { type: 'string' },
          var: { type: 'string', multiple: true },
          bake: { type: 'boolean', default: false },
          'allow-unbaked': { type: 'boolean', default: false },
        },
      });
      const filePath = positionals[0];
      const outPath = values.output;
      if (!filePath || !outPath) {
        throw new Error('Usage: stepguide export-pptx <file.stepguide> -o <out.pptx>');
      }
      const rawGuide = loadGuideFile(filePath);
      const cliVars = parseKeyValueVariables(values.var ?? []);
      const subRes = applyRunbookVariables(rawGuide, cliVars);
      let resolvedGuide = resolveSidecarMediaForExport(
        subRes.guide,
        path.dirname(path.resolve(filePath))
      );
      const preBakeSource = resolvedGuide;
      if (values.bake) {
        resolvedGuide = bakeStepGuideRedactionsInNode(resolvedGuide).guide;
      }
      const watermarkText = values.watermark?.trim() || undefined;
      const bytes = exportGuideToPptxBytes(resolvedGuide, {
        allowUnbakedRedactions: values['allow-unbaked'],
        watermarkText,
      });
      const absOut = path.resolve(outPath);
      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      fs.writeFileSync(absOut, Buffer.from(bytes));
      let receiptPath: string | undefined;
      if (values['compliance-receipt']?.trim()) {
        const receipt = await buildComplianceReceipt({
          sourceGuide: preBakeSource,
          exportFormat: 'pptx',
          outputFilename: path.basename(absOut),
          outputPayload: bytes,
          watermarkApplied: watermarkText,
          variablesSubstituted: subRes.substitutedNames,
        });
        receiptPath = path.resolve(values['compliance-receipt'].trim());
        fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
        fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
      }
      console.log(
        JSON.stringify({
          ok: true,
          output: absOut,
          bytes: bytes.byteLength,
          ...(subRes.substitutedNames.length > 0
            ? { variablesSubstituted: subRes.substitutedNames }
            : {}),
          ...(receiptPath ? { complianceReceipt: receiptPath } : {}),
        })
      );
      return 0;
    }

    if (command === 'export-md') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          output: { type: 'string', short: 'o' },
          'assets-dir': { type: 'string' },
          inline: { type: 'boolean', default: false },
          var: { type: 'string', multiple: true },
          bake: { type: 'boolean', default: false },
          'allow-unbaked': { type: 'boolean', default: false },
        },
      });
      const filePath = positionals[0];
      const outPath = values.output;
      if (!filePath || !outPath) {
        throw new Error('Usage: stepguide export-md <file.stepguide> -o <out.md>');
      }
      const rawGuide = loadGuideFile(filePath);
      const cliVars = parseKeyValueVariables(values.var ?? []);
      const subRes = applyRunbookVariables(rawGuide, cliVars);
      let guide = resolveSidecarMediaForExport(
        subRes.guide,
        path.dirname(path.resolve(filePath))
      );
      if (values.bake) {
        guide = bakeStepGuideRedactionsInNode(guide).guide;
      }
      const absOut = path.resolve(outPath);
      const assetsDirName = values['assets-dir'] || './assets';
      const result = exportGuideToMarkdown(guide, {
        assetMode: values.inline ? 'inline' : 'relative',
        assetsDir: assetsDirName,
        allowUnbakedRedactions: values['allow-unbaked'],
      });

      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      fs.writeFileSync(absOut, result.markdown, 'utf8');

      if (!values.inline && result.assets.length > 0) {
        const absAssetsDir = path.resolve(path.dirname(absOut), assetsDirName);
        fs.mkdirSync(absAssetsDir, { recursive: true });
        for (const asset of result.assets) {
          const commaIdx = asset.dataUrl.indexOf(',');
          if (commaIdx < 0) continue;
          const meta = asset.dataUrl.slice(0, commaIdx);
          const payload = asset.dataUrl.slice(commaIdx + 1);
          const buf = meta.includes(';base64')
            ? Buffer.from(payload, 'base64')
            : Buffer.from(decodeURIComponent(payload), 'utf8');
          fs.writeFileSync(path.join(absAssetsDir, asset.filename), buf);
        }
      }

      console.log(
        JSON.stringify({
          ok: true,
          output: absOut,
          assetsWritten: result.assets.length,
        })
      );
      return 0;
    }

    if (command === 'import-images') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          guide: { type: 'string', short: 'g' },
          output: { type: 'string', short: 'o' },
          create: { type: 'boolean', default: false },
          overwrite: { type: 'boolean', default: false },
          title: { type: 'string' },
          theme: { type: 'string' },
          inline: { type: 'boolean', default: false },
          'svg-as-image': { type: 'boolean', default: false },
          manifest: { type: 'string' },
        },
      });
      const sourcePath = positionals[0];
      const guidePath = values.guide || values.output;
      if (!sourcePath || !guidePath) {
        throw new Error(
          'Usage: stepguide import-images <dir-or-zip> --guide <file.stepguide> [--create] [--overwrite] [--title "<Title>"] [--inline] [--svg-as-image] [--manifest <manifest.json>]'
        );
      }

      const absSource = path.resolve(sourcePath);
      const absGuide = path.resolve(guidePath);
      let manifest: ImportManifestEntry[] | undefined;
      if (values.manifest) {
        const parsedManifest = JSON.parse(
          fs.readFileSync(path.resolve(values.manifest), 'utf8')
        ) as unknown;
        if (!Array.isArray(parsedManifest)) {
          throw new Error('Manifest JSON must be an array of { image, title?, bodyMarkdown?, targets?, ... }.');
        }
        manifest = parsedManifest as ImportManifestEntry[];
      }

      const imported = importImagesBundleSync({
        sourceAbsPath: absSource,
        guideAbsPath: absGuide,
        create: Boolean(values.create),
        overwrite: Boolean(values.overwrite),
        title: values.title,
        theme: values.theme as GuideThemeId | undefined,
        inline: Boolean(values.inline),
        svgAsImage: Boolean(values['svg-as-image']),
        manifest,
      });

      saveGuideFile(absGuide, imported.guide);
      console.log(
        JSON.stringify({
          ok: true,
          file: absGuide,
          imported: imported.imageCount + imported.diagramCount,
          images: imported.imageCount,
          diagrams: imported.diagramCount,
          totalSteps: imported.guide.steps.length,
          warnings: imported.warnings,
        })
      );
      return 0;
    }

    if (command === 'demo') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          output: { type: 'string', short: 'o' },
        },
      });
      const demoId = positionals[0] || STARTER_DEMOS[0]!.id;
      const demo = STARTER_DEMOS.find(d => d.id === demoId);
      if (!demo) {
        throw new Error(
          `Unknown demo "${demoId}". Available: ${STARTER_DEMOS.map(d => d.id).join(', ')}`
        );
      }
      const outPath = values.output || `${demo.id}.stepguide`;
      saveGuideFile(outPath, structuredClone(demo));
      console.log(JSON.stringify({ ok: true, demo: demo.id, file: path.resolve(outPath) }));
      return 0;
    }

    throw new Error(`Unknown command "${command}". Run "stepguide --help" for usage.`);
  } catch (err) {
    if (err instanceof UnbakedRedactionError) {
      console.error(`Privacy Error: ${err.message}`);
      return 2;
    }
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

// Direct invocation guard
const isMain =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  void runCli(process.argv.slice(2)).then(code => {
    if (code >= 0) {
      process.exit(code);
    }
  });
}
