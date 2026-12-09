import fs from 'node:fs';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import {
  type FrameStyle,
  type GuideThemeId,
  type MediaMimeType,
  type StepGuideV1,
  type ViewMode,
  createEmptyGuide,
  nextStepId,
} from '../core/schema.js';
import { sanitizeSvgMarkup, validateStepGuide } from '../core/validate.js';
import { compareNaturalPaths, filenameToStepTitle } from './imageCodec.js';
import { readImageDimensionsFromBuffer } from './imageDimensions.js';
import { detectBundleAssetMime, readImageBundleFromZipSync } from './zipReader.js';

export interface NodeBundleImportOptions {
  sourceAbsPath: string;
  guideAbsPath: string;
  create?: boolean;
  title?: string;
  subtitle?: string;
  author?: string;
  theme?: GuideThemeId;
  frameStyle?: FrameStyle;
  defaultViewMode?: ViewMode;
  inline?: boolean;
  svgAsImage?: boolean;
}

export interface NodeBundleImportResult {
  guide: StepGuideV1;
  imageCount: number;
  diagramCount: number;
  addedStepIds: string[];
  warnings: string[];
  isZip: boolean;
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
  if (options.create || !fs.existsSync(guideAbsPath)) {
    if (!options.create && !fs.existsSync(guideAbsPath)) {
      throw new Error(
        `Guide file not found: ${guideAbsPath}. Pass create: true to create a new .stepguide file.`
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
        title: asset.title,
        diagramSvg: safeSvg,
        annotations: [],
        metadata: { source: 'agent' },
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
      imageCount += 1;
      addedStepIds.push(id);
      guide.steps.push({
        id,
        kind: 'image',
        title: asset.title,
        media: {
          src,
          mimeType: asset.mimeType,
          width: dims.width,
          height: dims.height,
          alt: asset.title,
        },
        annotations: [],
        metadata: { source: 'agent' },
      });
    }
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
