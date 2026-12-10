import fs from 'node:fs';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import {
  type FrameStyle,
  type GuideThemeId,
  type MediaMimeType,
  type StepAnnotation,
  type StepCallout,
  type StepChoice,
  type StepFileRef,
  type StepGuideV1,
  type ViewMode,
  createEmptyGuide,
  nextStepId,
} from '../core/schema.js';
import { sanitizeSvgMarkup, validateStepGuide } from '../core/validate.js';
import {
  type CoordinateUnit,
  type RedactBoxShorthand,
  type TargetShorthand,
  type ViewportSize,
  expandTargetAndRedactShorthands,
  normalizeRawAnnotations,
  normalizeRawWidgets,
} from '../vscode/lmOps.js';
import { compareNaturalPaths, filenameToStepTitle } from './imageCodec.js';
import { readImageDimensionsFromBuffer } from './imageDimensions.js';
import { detectBundleAssetMime, readImageBundleFromZipSync } from './zipReader.js';

export interface ImportManifestEntry {
  image: string;
  title?: string;
  bodyMarkdown?: string;
  callout?: StepCallout;
  unit?: CoordinateUnit;
  viewport?: ViewportSize;
  annotations?: Array<Record<string, unknown>>;
  targets?: TargetShorthand[];
  redactBoxes?: RedactBoxShorthand[];
  choices?: StepChoice[];
  widgets?: Array<Record<string, unknown>>;
  fileRef?: StepFileRef;
}

export interface NodeBundleImportOptions {
  sourceAbsPath: string;
  guideAbsPath: string;
  create?: boolean;
  overwrite?: boolean;
  title?: string;
  subtitle?: string;
  author?: string;
  theme?: GuideThemeId;
  frameStyle?: FrameStyle;
  defaultViewMode?: ViewMode;
  inline?: boolean;
  svgAsImage?: boolean;
  manifest?: readonly ImportManifestEntry[];
}

export interface NodeBundleImportResult {
  guide: StepGuideV1;
  imageCount: number;
  diagramCount: number;
  addedStepIds: string[];
  warnings: string[];
  isZip: boolean;
}

const MANIFEST_ALLOWED_FIELDS = new Set([
  'image',
  'title',
  'bodyMarkdown',
  'callout',
  'unit',
  'viewport',
  'annotations',
  'targets',
  'redactBoxes',
  'choices',
  'widgets',
  'fileRef',
]);

function normalizeManifestLookupKey(raw: string): string {
  return raw.trim().replace(/\\/g, '/').replace(/^\.\//, '');
}

function buildManifestLookup(
  manifest: readonly ImportManifestEntry[] | undefined
): {
  findForAsset: (filename: string) => ImportManifestEntry | undefined;
  getUnmatchedImages: () => string[];
} {
  if (!manifest || manifest.length === 0) {
    return {
      findForAsset: () => undefined,
      getUnmatchedImages: () => [],
    };
  }

  const exactMap = new Map<string, ImportManifestEntry>();
  const baseMap = new Map<string, ImportManifestEntry>();
  const lowerBaseMap = new Map<string, ImportManifestEntry>();
  const matchedEntries = new Set<ImportManifestEntry>();

  for (let i = 0; i < manifest.length; i += 1) {
    const entry = manifest[i] as unknown as Record<string, unknown>;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`manifest[${i}] must be a JSON object.`);
    }
    for (const key of Object.keys(entry)) {
      if (!MANIFEST_ALLOWED_FIELDS.has(key)) {
        const hint = key === 'body' ? '; did you mean "bodyMarkdown"?' : '';
        throw new Error(
          `Unknown field "${key}" on manifest[${i}]${hint} Valid fields: ${Array.from(MANIFEST_ALLOWED_FIELDS).join(', ')}.`
        );
      }
    }
    if (typeof entry.image !== 'string' || !entry.image.trim()) {
      throw new Error(`manifest[${i}].image must be a non-empty filename string.`);
    }
    const typed = entry as unknown as ImportManifestEntry;
    const norm = normalizeManifestLookupKey(typed.image);
    const base = path.posix.basename(norm);
    exactMap.set(norm, typed);
    baseMap.set(base, typed);
    lowerBaseMap.set(base.toLowerCase(), typed);
  }

  return {
    findForAsset(filename: string) {
      const norm = normalizeManifestLookupKey(filename);
      const base = path.posix.basename(norm);
      const found =
        exactMap.get(norm) ??
        baseMap.get(base) ??
        lowerBaseMap.get(base.toLowerCase());
      if (found) matchedEntries.add(found);
      return found;
    },
    getUnmatchedImages() {
      return manifest.filter(e => !matchedEntries.has(e)).map(e => e.image);
    },
  };
}

export function importImagesBundleSync(
  options: NodeBundleImportOptions
): NodeBundleImportResult {
  const { sourceAbsPath, guideAbsPath } = options;
  if (!fs.existsSync(sourceAbsPath)) {
    throw new Error(`Source path not found: ${sourceAbsPath}`);
  }

  const stat = fs.statSync(sourceAbsPath);
  const isZip = stat.isFile() && /\.zip$/i.test(sourceAbsPath);
  if (!stat.isDirectory() && !isZip) {
    throw new Error(
      `Unsupported source "${sourceAbsPath}". Expected a directory of images/SVGs or a .zip archive.`
    );
  }

  const manifestLookup = buildManifestLookup(options.manifest);

  const svgAsImage = Boolean(options.svgAsImage);
  type AssetRecord = {
    filename: string;
    title: string;
    mimeType: MediaMimeType;
    kind: 'image' | 'diagram';
    data: Uint8Array;
    diskPath?: string;
  };

  const assets: AssetRecord[] = [];
  const warnings: string[] = [];

  if (isZip) {
    const zipBytes = new Uint8Array(fs.readFileSync(sourceAbsPath));
    const bundle = readImageBundleFromZipSync(zipBytes, {
      svgAsImage,
      inflateRawSync: (compressed, maxBytes) =>
        new Uint8Array(inflateRawSync(compressed, { maxOutputLength: maxBytes })),
    });
    warnings.push(...bundle.warnings);
    for (const item of bundle.assets) {
      assets.push({
        filename: item.filename,
        title: item.title,
        mimeType: item.mimeType,
        kind: item.kind,
        data: item.data,
      });
    }
  } else {
    const dirEntries = fs
      .readdirSync(sourceAbsPath, { withFileTypes: true })
      .filter(entry => entry.isFile() && !entry.name.startsWith('.'))
      .map(entry => entry.name)
      .filter(name => detectBundleAssetMime(name) !== null)
      .sort(compareNaturalPaths);

    for (let i = 0; i < dirEntries.length; i += 1) {
      const name = dirEntries[i]!;
      const full = path.join(sourceAbsPath, name);
      const mimeType = detectBundleAssetMime(name) ?? 'image/png';
      const isSvg = mimeType === 'image/svg+xml';
      assets.push({
        filename: name,
        title: filenameToStepTitle(name, i + 1),
        mimeType,
        kind: isSvg && !svgAsImage ? 'diagram' : 'image',
        data: new Uint8Array(fs.readFileSync(full)),
        diskPath: full,
      });
    }
  }

  if (assets.length === 0) {
    throw new Error(
      `No supported images or SVGs (.png, .jpg, .jpeg, .webp, .svg) found in "${sourceAbsPath}".`
    );
  }

  let guide: StepGuideV1;
  const guideExists = fs.existsSync(guideAbsPath);
  if (options.create) {
    if (guideExists && !options.overwrite) {
      throw new Error(
        `File already exists at ${guideAbsPath}. Pass overwrite: true to replace it, or omit create: true to append steps.`
      );
    }
    const defaultTitle =
      options.title?.trim() || filenameToStepTitle(path.basename(sourceAbsPath), 1);
    guide = createEmptyGuide({
      title: defaultTitle,
      subtitle: options.subtitle,
      author: options.author,
      theme: options.theme ?? 'paper-light',
      frameStyle: options.frameStyle ?? 'browser',
      defaultViewMode: options.defaultViewMode ?? 'tour',
    });
  } else if (!guideExists) {
    throw new Error(
      `Guide file not found: ${guideAbsPath}. Pass create: true to create a new .stepguide file.`
    );
  } else {
    const parsed: unknown = JSON.parse(fs.readFileSync(guideAbsPath, 'utf8'));
    const validated = validateStepGuide(parsed, { fix: true });
    if (!validated.guide) {
      throw new Error(`Invalid .stepguide file: ${guideAbsPath}`);
    }
    guide = validated.guide;
  }

  // Replace a single untouched placeholder step cleanly
  if (
    guide.steps.length === 1 &&
    !guide.steps[0]!.media &&
    !guide.steps[0]!.diagramSvg?.trim() &&
    !guide.steps[0]!.codeBlock?.code?.trim() &&
    !guide.steps[0]!.bodyMarkdown?.trim() &&
    guide.steps[0]!.annotations.length === 0 &&
    (!guide.steps[0]!.widgets || guide.steps[0]!.widgets.length === 0)
  ) {
    guide.steps = [];
  }

  const guideDir = path.dirname(guideAbsPath);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let imageCount = 0;
  let diagramCount = 0;
  const addedStepIds: string[] = [];

  for (const asset of assets) {
    const id = nextStepId(guide.steps);
    const meta = manifestLookup.findForAsset(asset.filename);
    const stepTitle = meta?.title?.trim() || asset.title;

    if (asset.kind === 'diagram') {
      const safeSvg = sanitizeSvgMarkup(decoder.decode(asset.data)).svg;
      if (!/<svg\b/i.test(safeSvg)) {
        warnings.push(`Skipped invalid SVG "${asset.filename}".`);
        continue;
      }
      diagramCount += 1;
      addedStepIds.push(id);
      guide.steps.push({
        id,
        kind: 'diagram',
        title: stepTitle,
        ...(typeof meta?.bodyMarkdown === 'string' ? { bodyMarkdown: meta.bodyMarkdown } : {}),
        ...(meta?.callout ? { callout: meta.callout } : {}),
        diagramSvg: safeSvg,
        annotations: [],
        ...(Array.isArray(meta?.choices) && meta.choices.length > 0
          ? { choices: meta.choices }
          : {}),
        ...(Array.isArray(meta?.widgets) && meta.widgets.length > 0
          ? { widgets: normalizeRawWidgets(meta.widgets) }
          : {}),
        metadata: {
          source: 'agent',
          ...(meta?.fileRef ? { fileRef: meta.fileRef } : {}),
        },
      });
    } else {
      const buf = Buffer.from(asset.data);
      const dims = readImageDimensionsFromBuffer(buf, asset.mimeType);
      let src: string;
      if (isZip || options.inline || !asset.diskPath) {
        if (asset.mimeType === 'image/svg+xml') {
          const safeSvg = sanitizeSvgMarkup(buf.toString('utf8')).svg;
          src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`;
        } else {
          src = `data:${asset.mimeType};base64,${buf.toString('base64')}`;
        }
      } else {
        const rel = path.relative(guideDir, asset.diskPath).split(path.sep).join('/');
        src = rel.startsWith('.') ? rel : `./${rel}`;
      }

      const annotations: StepAnnotation[] = [];
      if (meta) {
        const annOpts = {
          mediaDims: { width: dims.width, height: dims.height },
          defaultUnit: meta.unit,
          defaultViewport: meta.viewport,
          contextLabel: `manifest("${asset.filename}")`,
        };
        if (Array.isArray(meta.annotations)) {
          annotations.push(...normalizeRawAnnotations(meta.annotations, annOpts));
        }
        if (meta.targets || meta.redactBoxes) {
          annotations.push(
            ...expandTargetAndRedactShorthands(meta.targets, meta.redactBoxes, {
              ...annOpts,
              existing: annotations,
            })
          );
        }
      }

      imageCount += 1;
      addedStepIds.push(id);
      guide.steps.push({
        id,
        kind: 'image',
        title: stepTitle,
        ...(typeof meta?.bodyMarkdown === 'string' ? { bodyMarkdown: meta.bodyMarkdown } : {}),
        ...(meta?.callout ? { callout: meta.callout } : {}),
        media: {
          src,
          mimeType: asset.mimeType,
          width: dims.width,
          height: dims.height,
          alt: stepTitle,
        },
        annotations,
        ...(Array.isArray(meta?.choices) && meta.choices.length > 0
          ? { choices: meta.choices }
          : {}),
        ...(Array.isArray(meta?.widgets) && meta.widgets.length > 0
          ? { widgets: normalizeRawWidgets(meta.widgets) }
          : {}),
        metadata: {
          source: 'agent',
          ...(meta?.fileRef ? { fileRef: meta.fileRef } : {}),
        },
      });
    }
  }

  for (const unmatched of manifestLookup.getUnmatchedImages()) {
    warnings.push(`Manifest entry "${unmatched}" did not match any imported image.`);
  }

  guide.updatedAt = new Date().toISOString();
  const validated = validateStepGuide(guide, { fix: true });
  if (!validated.guide || !validated.valid) {
    throw new Error('Imported guide failed validation.');
  }

  return {
    guide: validated.guide,
    imageCount,
    diagramCount,
    addedStepIds,
    warnings,
    isZip,
  };
}
