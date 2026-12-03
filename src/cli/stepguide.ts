import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { STARTER_DEMOS } from '../core/demos.js';
import {
  type AnnotationColor,
  type GuideThemeId,
  type MediaMimeType,
  type RedactionMode,
  type StepAnnotation,
  type StepGuideV1,
  type StepItem,
  type StepKind,
  type ViewMode,
  createEmptyGuide,
  nextAnnotationId,
  nextStepId,
  serializeStepGuide,
} from '../core/schema.js';
import { createCompactDigest, sanitizeSvgMarkup, validateStepGuide } from '../core/validate.js';
import {
  UnbakedRedactionError,
  exportGuideToInteractiveHtml,
} from '../export/htmlExporter.js';
import { exportGuideToMarkdown } from '../export/markdownExporter.js';

declare const __APP_VERSION__: string | undefined;

function detectMimeFromPath(filePath: string): MediaMimeType {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.webp') return 'image/webp';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.svg') return 'image/svg+xml';
  return 'image/png';
}

/**
 * Lightweight zero-dependency PNG/WebP/JPEG header dimension reader.
 */
export function readImageDimensionsFromBuffer(
  buf: Buffer,
  mimeType: MediaMimeType
): { width: number; height: number } {
  if (mimeType === 'image/png' && buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return {
      width: Math.max(1, buf.readUInt32BE(16)),
      height: Math.max(1, buf.readUInt32BE(20)),
    };
  }
  if (
    mimeType === 'image/webp' &&
    buf.length >= 30 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buf.length >= 30) {
      const w = 1 + (buf[24]! | (buf[25]! << 8) | (buf[26]! << 16));
      const h = 1 + (buf[27]! | (buf[28]! << 8) | (buf[29]! << 16));
      return { width: Math.max(1, w), height: Math.max(1, h) };
    }
    if (chunk === 'VP8 ' && buf.length >= 30) {
      const w = buf.readUInt16LE(26) & 0x3fff;
      const h = buf.readUInt16LE(28) & 0x3fff;
      return { width: Math.max(1, w), height: Math.max(1, h) };
    }
  }
  if (mimeType === 'image/svg+xml') {
    const text = buf.toString('utf8', 0, Math.min(buf.length, 2048));
    const vb = /viewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i.exec(text);
    if (vb && vb[1] && vb[2]) {
      return {
        width: Math.max(1, Math.round(Number(vb[1]))),
        height: Math.max(1, Math.round(Number(vb[2]))),
      };
    }
  }
  return { width: 1280, height: 720 };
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
  const color: AnnotationColor =
    extraPart === 'amber' || extraPart === 'green' || extraPart === 'red'
      ? extraPart
      : 'accent';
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
  const color: AnnotationColor =
    colorPart === 'amber' || colorPart === 'green' || colorPart === 'red'
      ? colorPart
      : 'accent';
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

function printHelp(): void {
  const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.1.0';
  console.log(`Step Guide Studio CLI v${version}

Usage:
  stepguide create <file.stepguide> --title "<Title>" [--subtitle "..."] [--theme paper-light] [--mode tour|guide]
  stepguide inspect <file.stepguide> [--compact]
  stepguide add-step <file.stepguide> --title "<Title>" [--kind image|note|code|diagram]
            [--image ./shot.png] [--inline] [--note "<Markdown>"]
            [--hotspot x,y[:label]] [--highlight x,y,w,h[:color]]
            [--arrow x1,y1,x2,y2[:color]] [--redact x,y,w,h[:pixelate|solid|blur]]
            [--code "<Snippet>"] [--lang bash] [--svg-file ./diagram.svg]
  stepguide edit <file.stepguide> --ops <ops.json>
  stepguide validate <file.stepguide> [--fix]
  stepguide export-html <file.stepguide> -o <out.html> [--mode tour|guide] [--allow-unbaked]
  stepguide export-md <file.stepguide> -o <out.md> [--assets-dir ./assets] [--inline] [--allow-unbaked]
  stepguide demo <demo-configure-2fa|demo-checkout-bug|demo-client-onboarding> -o <out.stepguide>
`);
}

function applyBatchOps(
  guide: StepGuideV1,
  ops: Array<Record<string, unknown>>
): StepGuideV1 {
  const next: StepGuideV1 = structuredClone(guide);
  for (const op of ops) {
    const type = op.op;
    if (type === 'updateMeta') {
      if (typeof op.title === 'string') next.title = op.title;
      if (typeof op.subtitle === 'string') next.subtitle = op.subtitle;
      if (typeof op.author === 'string') next.author = op.author;
      if (typeof op.theme === 'string') next.theme = op.theme as GuideThemeId;
    } else if (type === 'addStep') {
      const id =
        typeof op.id === 'string' && op.id.trim() ? op.id.trim() : nextStepId(next.steps);
      const kind: StepKind =
        op.kind === 'image' || op.kind === 'code' || op.kind === 'diagram'
          ? op.kind
          : 'note';
      next.steps.push({
        id,
        kind,
        title: typeof op.title === 'string' ? op.title : `Step ${next.steps.length + 1}`,
        bodyMarkdown: typeof op.bodyMarkdown === 'string' ? op.bodyMarkdown : undefined,
        annotations: Array.isArray(op.annotations)
          ? (op.annotations as StepAnnotation[])
          : [],
        codeBlock:
          op.codeBlock && typeof op.codeBlock === 'object'
            ? (op.codeBlock as StepItem['codeBlock'])
            : undefined,
        diagramSvg: typeof op.diagramSvg === 'string' ? op.diagramSvg : undefined,
        metadata: { source: 'agent' },
      });
    } else if (type === 'updateStep' && typeof op.id === 'string') {
      const target = next.steps.find(s => s.id === op.id);
      if (target) {
        if (typeof op.title === 'string') target.title = op.title;
        if (typeof op.bodyMarkdown === 'string') target.bodyMarkdown = op.bodyMarkdown;
      }
    } else if (type === 'deleteStep' && typeof op.id === 'string') {
      next.steps = next.steps.filter(s => s.id !== op.id);
    } else if (type === 'addAnnotation' && typeof op.stepId === 'string' && op.annotation) {
      const target = next.steps.find(s => s.id === op.stepId);
      if (target && typeof op.annotation === 'object') {
        target.annotations.push(op.annotation as StepAnnotation);
      }
    }
  }
  const validated = validateStepGuide(next, { fix: true });
  if (!validated.guide) {
    throw new Error('Batch edit produced an invalid guide.');
  }
  return validated.guide;
}

export function runCli(argv: string[]): number {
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
          mode: { type: 'string' },
        },
      });
      const outPath = positionals[0];
      if (!outPath) throw new Error('Missing output .stepguide path.');
      const guide = createEmptyGuide({
        title: values.title || 'Untitled Step Guide',
        subtitle: values.subtitle,
        author: values.author,
        theme: (values.theme as GuideThemeId) || 'paper-light',
        defaultViewMode: (values.mode as ViewMode) || 'tour',
      });
      saveGuideFile(outPath, guide);
      console.log(JSON.stringify({ ok: true, file: path.resolve(outPath), id: guide.id }));
      return 0;
    }

    if (command === 'inspect') {
      const { positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          compact: { type: 'boolean', default: true },
        },
      });
      const filePath = positionals[0];
      if (!filePath) throw new Error('Missing .stepguide file path.');
      const guide = loadGuideFile(filePath);
      const digest = createCompactDigest(guide);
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
          code: { type: 'string' },
          lang: { type: 'string' },
          caption: { type: 'string' },
          'svg-file': { type: 'string' },
          hotspot: { type: 'string', multiple: true },
          highlight: { type: 'string', multiple: true },
          arrow: { type: 'string', multiple: true },
          redact: { type: 'string', multiple: true },
        },
      });
      const filePath = positionals[0];
      if (!filePath) throw new Error('Missing .stepguide file path.');
      const guide = loadGuideFile(filePath);

      const inferredKind: StepKind = values.kind
        ? (values.kind as StepKind)
        : values.image
          ? 'image'
          : values.code
            ? 'code'
            : values['svg-file']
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
        bodyMarkdown: values.note,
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

      if (values.code) {
        step.codeBlock = {
          language: values.lang || 'bash',
          code: values.code,
          caption: values.caption,
        };
      }

      if (values['svg-file']) {
        const rawSvg = fs.readFileSync(path.resolve(values['svg-file']), 'utf8');
        step.diagramSvg = sanitizeSvgMarkup(rawSvg).svg;
      }

      guide.steps.push(step);
      saveGuideFile(filePath, guide);
      console.log(JSON.stringify({ ok: true, stepId, totalSteps: guide.steps.length }));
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
      const guide = loadGuideFile(filePath);
      const rawOps = JSON.parse(fs.readFileSync(path.resolve(values.ops), 'utf8')) as unknown;
      if (!Array.isArray(rawOps)) {
        throw new Error('Operations JSON must be an array.');
      }
      const updated = applyBatchOps(guide, rawOps as Array<Record<string, unknown>>);
      saveGuideFile(filePath, updated);
      console.log(JSON.stringify({ ok: true, stepCount: updated.steps.length }));
      return 0;
    }

    if (command === 'validate') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          fix: { type: 'boolean', default: false },
        },
      });
      const filePath = positionals[0];
      if (!filePath) throw new Error('Missing .stepguide file path.');
      const raw = JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8')) as unknown;
      const result = validateStepGuide(raw, { fix: values.fix });
      if (values.fix && result.guide) {
        saveGuideFile(filePath, result.guide);
      }
      console.log(
        JSON.stringify(
          {
            valid: result.valid,
            fixed: Boolean(values.fix && result.guide),
            issues: result.issues,
          },
          null,
          2
        )
      );
      return result.valid ? 0 : 1;
    }

    if (command === 'export-html') {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          output: { type: 'string', short: 'o' },
          mode: { type: 'string' },
          'allow-unbaked': { type: 'boolean', default: false },
        },
      });
      const filePath = positionals[0];
      const outPath = values.output;
      if (!filePath || !outPath) {
        throw new Error('Usage: stepguide export-html <file.stepguide> -o <out.html>');
      }
      const rawGuide = loadGuideFile(filePath);
      const resolvedGuide = resolveSidecarMediaForExport(
        rawGuide,
        path.dirname(path.resolve(filePath))
      );
      const viewerJs = resolveDistAsset('viewer.js');
      const viewerCss = resolveDistAsset('viewer.css');
      const html = exportGuideToInteractiveHtml(resolvedGuide, {
        viewerJs,
        viewerCss,
        defaultViewMode: values.mode as ViewMode | undefined,
        allowUnbakedRedactions: values['allow-unbaked'],
      });
      const absOut = path.resolve(outPath);
      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      fs.writeFileSync(absOut, html, 'utf8');
      console.log(
        JSON.stringify({ ok: true, output: absOut, bytes: Buffer.byteLength(html, 'utf8') })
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
          'allow-unbaked': { type: 'boolean', default: false },
        },
      });
      const filePath = positionals[0];
      const outPath = values.output;
      if (!filePath || !outPath) {
        throw new Error('Usage: stepguide export-md <file.stepguide> -o <out.md>');
      }
      const guide = loadGuideFile(filePath);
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
  const code = runCli(process.argv.slice(2));
  process.exit(code);
}
