import fs from 'node:fs';
import path from 'node:path';
import type { MediaMimeType, StepGuideV1, StepItem } from '../core/schema.js';
import { sanitizeSvgMarkup } from '../core/validate.js';

export interface SidecarMediaEntry {
  originalSrc: string;
  dataUrl: string;
}

export interface SidecarMediaMap {
  byStepId: Map<string, SidecarMediaEntry>;
  byDataUrl: Map<string, string>;
  attachmentsByKey?: Map<string, SidecarMediaEntry>;
  brandLogo?: SidecarMediaEntry;
}

export interface HydrateSidecarOptions {
  strict?: boolean;
  allowedRootDir?: string;
}

export interface HydrateSidecarResult {
  guide: StepGuideV1;
  sidecarMap: SidecarMediaMap;
  missingAssets: string[];
}

const SUPPORTED_IMAGE_EXTENSIONS = new Set([
  '.png',
  '.webp',
  '.jpg',
  '.jpeg',
  '.svg',
]);

export function createEmptySidecarMap(): SidecarMediaMap {
  return {
    byStepId: new Map<string, SidecarMediaEntry>(),
    byDataUrl: new Map<string, string>(),
    attachmentsByKey: new Map<string, SidecarMediaEntry>(),
  };
}

export function detectMimeFromPath(filePath: string): MediaMimeType {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.webp') return 'image/webp';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.svg') return 'image/svg+xml';
  return 'image/png';
}

export function isRelativeSidecarPath(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (/^(?:data:|https?:|blob:|vscode-webview-resource:|vscode-resource:)/i.test(trimmed)) {
    return false;
  }
  if (path.isAbsolute(trimmed)) {
    return false;
  }
  return true;
}

export function isPathInsideRoot(rootDir: string, targetPath: string): boolean {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetPath);
  const rel = path.relative(resolvedRoot, resolvedTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function readSidecarFileAsDataUrl(
  originalSrc: string,
  guideDir: string,
  declaredMimeType: MediaMimeType | undefined,
  options?: HydrateSidecarOptions
): { dataUrl: string; mimeType: MediaMimeType } | { error: string } {
  const absPath = path.resolve(guideDir, originalSrc);
  const ext = path.extname(absPath).toLowerCase();
  if (ext && !SUPPORTED_IMAGE_EXTENSIONS.has(ext)) {
    return { error: `Unsupported sidecar image extension: ${originalSrc}` };
  }

  if (options?.allowedRootDir && !isPathInsideRoot(options.allowedRootDir, absPath)) {
    return { error: `Sidecar path escapes workspace root: ${originalSrc}` };
  }

  if (!fs.existsSync(absPath)) {
    return { error: `Referenced media file not found: ${originalSrc}` };
  }

  if (options?.allowedRootDir) {
    try {
      const realRoot = fs.realpathSync(options.allowedRootDir);
      const realTarget = fs.realpathSync(absPath);
      if (!isPathInsideRoot(realRoot, realTarget)) {
        return { error: `Sidecar symlink escapes workspace root: ${originalSrc}` };
      }
    } catch {
      return { error: `Unable to resolve sidecar media path: ${originalSrc}` };
    }
  }

  const buf = fs.readFileSync(absPath);
  const mimeType = declaredMimeType ?? detectMimeFromPath(absPath);
  const dataUrl =
    mimeType === 'image/svg+xml'
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
          sanitizeSvgMarkup(buf.toString('utf8')).svg
        )}`
      : `data:${mimeType};base64,${buf.toString('base64')}`;

  return { dataUrl, mimeType };
}

function readSidecarAttachmentAsDataUrl(
  originalSrc: string,
  guideDir: string,
  declaredMimeType: string | undefined,
  options?: HydrateSidecarOptions
): { dataUrl: string; mimeType: string; sizeBytes: number } | { error: string } {
  const absPath = path.resolve(guideDir, originalSrc);

  if (options?.allowedRootDir && !isPathInsideRoot(options.allowedRootDir, absPath)) {
    return { error: `Sidecar attachment path escapes workspace root: ${originalSrc}` };
  }

  if (!fs.existsSync(absPath)) {
    return { error: `Referenced attachment file not found: ${originalSrc}` };
  }

  if (options?.allowedRootDir) {
    try {
      const realRoot = fs.realpathSync(options.allowedRootDir);
      const realTarget = fs.realpathSync(absPath);
      if (!isPathInsideRoot(realRoot, realTarget)) {
        return { error: `Sidecar attachment symlink escapes workspace root: ${originalSrc}` };
      }
    } catch {
      return { error: `Unable to resolve sidecar attachment path: ${originalSrc}` };
    }
  }

  const buf = fs.readFileSync(absPath);
  const mimeType = declaredMimeType?.trim() || 'application/octet-stream';
  const dataUrl = `data:${mimeType};base64,${buf.toString('base64')}`;
  return { dataUrl, mimeType, sizeBytes: buf.byteLength };
}

/**
 * Resolves relative sidecar asset paths (e.g. "./assets/step-01.png") to
 * inline data: URIs so the browser-based webview editor can render and bake
 * them without arbitrary filesystem access.
 */
export function hydrateSidecarMedia(
  guide: StepGuideV1,
  guideDir: string,
  options?: HydrateSidecarOptions
): HydrateSidecarResult {
  const sidecarMap = createEmptySidecarMap();
  const missingAssets: string[] = [];

  const hydratedSteps: StepItem[] = guide.steps.map(step => {
    let nextStep = step;

    if (step.media && isRelativeSidecarPath(step.media.src)) {
      const originalSrc = step.media.src;
      const loaded = readSidecarFileAsDataUrl(
        originalSrc,
        guideDir,
        step.media.mimeType,
        options
      );
      if ('error' in loaded) {
        if (options?.strict) {
          throw new Error(loaded.error);
        }
        missingAssets.push(originalSrc);
      } else {
        sidecarMap.byStepId.set(step.id, {
          originalSrc,
          dataUrl: loaded.dataUrl,
        });
        if (!sidecarMap.byDataUrl.has(loaded.dataUrl)) {
          sidecarMap.byDataUrl.set(loaded.dataUrl, originalSrc);
        }
        nextStep = {
          ...nextStep,
          media: {
            ...step.media,
            src: loaded.dataUrl,
            mimeType: loaded.mimeType,
          },
        };
      }
    }

    if (step.widgets && step.widgets.length > 0) {
      let widgetsChanged = false;
      const nextWidgets = step.widgets.map(widget => {
        if (widget.type !== 'attachment' || !isRelativeSidecarPath(widget.dataUrl)) {
          return widget;
        }
        const originalSrc = widget.dataUrl;
        const loaded = readSidecarAttachmentAsDataUrl(
          originalSrc,
          guideDir,
          widget.mimeType,
          options
        );
        if ('error' in loaded) {
          if (options?.strict) {
            throw new Error(loaded.error);
          }
          missingAssets.push(originalSrc);
          return widget;
        }
        widgetsChanged = true;
        sidecarMap.attachmentsByKey?.set(`${step.id}:${widget.id}`, {
          originalSrc,
          dataUrl: loaded.dataUrl,
        });
        if (!sidecarMap.byDataUrl.has(loaded.dataUrl)) {
          sidecarMap.byDataUrl.set(loaded.dataUrl, originalSrc);
        }
        return {
          ...widget,
          dataUrl: loaded.dataUrl,
          mimeType: loaded.mimeType,
          sizeBytes: widget.sizeBytes > 0 ? widget.sizeBytes : loaded.sizeBytes,
        };
      });
      if (widgetsChanged) {
        nextStep = { ...nextStep, widgets: nextWidgets };
      }
    }

    return nextStep;
  });

  let nextBrand = guide.brand;
  if (guide.brand?.logoSrc && isRelativeSidecarPath(guide.brand.logoSrc)) {
    const originalLogo = guide.brand.logoSrc;
    const loadedLogo = readSidecarFileAsDataUrl(originalLogo, guideDir, undefined, options);
    if ('error' in loadedLogo) {
      if (options?.strict) {
        throw new Error(loadedLogo.error);
      }
      missingAssets.push(originalLogo);
    } else {
      sidecarMap.brandLogo = {
        originalSrc: originalLogo,
        dataUrl: loadedLogo.dataUrl,
      };
      nextBrand = {
        ...guide.brand,
        logoSrc: loadedLogo.dataUrl,
      };
    }
  }

  const hydratedGuide: StepGuideV1 = {
    ...guide,
    steps: hydratedSteps,
    ...(nextBrand ? { brand: nextBrand } : {}),
  };

  return {
    guide: hydratedGuide,
    sidecarMap,
    missingAssets,
  };
}

/**
 * Restores unchanged hydrated data: URIs back to their original sidecar
 * relative paths on save so .stepguide files remain compact and Git-friendly.
 * If an image was replaced or destructively baked (changed data: URI), the
 * updated data: URI is preserved as-is.
 */
export function restoreSidecarMedia(
  guide: StepGuideV1,
  sidecarMap: SidecarMediaMap
): StepGuideV1 {
  const restoredSteps: StepItem[] = guide.steps.map(step => {
    let nextStep = step;

    if (step.media) {
      const byStep = sidecarMap.byStepId.get(step.id);
      if (byStep && byStep.dataUrl === step.media.src) {
        nextStep = {
          ...nextStep,
          media: {
            ...step.media,
            src: byStep.originalSrc,
          },
        };
      } else {
        const byUrl = sidecarMap.byDataUrl.get(step.media.src);
        if (byUrl) {
          nextStep = {
            ...nextStep,
            media: {
              ...step.media,
              src: byUrl,
            },
          };
        }
      }
    }

    if (step.widgets && step.widgets.length > 0) {
      let widgetsChanged = false;
      const nextWidgets = step.widgets.map(widget => {
        if (widget.type !== 'attachment') return widget;
        const byKey = sidecarMap.attachmentsByKey?.get(`${step.id}:${widget.id}`);
        if (byKey && byKey.dataUrl === widget.dataUrl) {
          widgetsChanged = true;
          return { ...widget, dataUrl: byKey.originalSrc };
        }
        const byUrl = sidecarMap.byDataUrl.get(widget.dataUrl);
        if (byUrl) {
          widgetsChanged = true;
          return { ...widget, dataUrl: byUrl };
        }
        return widget;
      });
      if (widgetsChanged) {
        nextStep = { ...nextStep, widgets: nextWidgets };
      }
    }

    return nextStep;
  });

  let nextBrand = guide.brand;
  if (
    guide.brand?.logoSrc &&
    sidecarMap.brandLogo &&
    sidecarMap.brandLogo.dataUrl === guide.brand.logoSrc
  ) {
    nextBrand = {
      ...guide.brand,
      logoSrc: sidecarMap.brandLogo.originalSrc,
    };
  }

  return {
    ...guide,
    steps: restoredSteps,
    ...(nextBrand ? { brand: nextBrand } : {}),
  };
}

export function decodeDataUrlToBuffer(
  dataUrl: string
): { mimeType: string; buffer: Buffer } | null {
  if (!dataUrl.startsWith('data:')) {
    return null;
  }
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) {
    return null;
  }
  const meta = dataUrl.slice(5, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const isBase64 = meta.includes(';base64');
  const mimeType = meta.split(';')[0] || 'application/octet-stream';
  const buffer = isBase64
    ? Buffer.from(payload, 'base64')
    : Buffer.from(decodeURIComponent(payload), 'utf8');
  return { mimeType, buffer };
}
