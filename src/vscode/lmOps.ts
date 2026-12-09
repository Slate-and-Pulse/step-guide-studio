import fs from 'node:fs';
import path from 'node:path';
import {
  type FrameStyle,
  type GuideThemeId,
  type StepAnnotation,
  type StepChoice,
  type StepFileRef,
  type StepGuideV1,
  type StepItem,
  type StepKind,
  type StepMedia,
  type StepWidget,
  type ViewMode,
  nextAnnotationId,
  nextStepId,
  nextWidgetId,
} from '../core/schema.js';
import { validateStepGuide } from '../core/validate.js';
import { readImageDimensionsFromBuffer } from '../media/imageDimensions.js';
import { detectMimeFromPath, isPathInsideRoot } from './sidecarBridge.js';

export interface LmEditOp {
  op:
    | 'updateMeta'
    | 'addStep'
    | 'updateStep'
    | 'deleteStep'
    | 'reorderSteps'
    | 'addAnnotation'
    | 'deleteAnnotation'
    | 'addWidget'
    | 'deleteWidget';
  id?: string;
  stepId?: string;
  annotationId?: string;
  widgetId?: string;
  title?: string;
  subtitle?: string | null;
  author?: string | null;
  theme?: GuideThemeId;
  frameStyle?: FrameStyle;
  defaultViewMode?: ViewMode;
  brand?: StepGuideV1['brand'] | null;
  kind?: StepKind;
  bodyMarkdown?: string | null;
  index?: number;
  order?: string[];
  callout?: StepItem['callout'] | null;
  codeBlock?: StepItem['codeBlock'] | null;
  diagramSvg?: string | null;
  imagePath?: string | null;
  media?: StepMedia | null;
  fileRef?: StepFileRef | null;
  metadata?: StepItem['metadata'] | null;
  annotations?: StepAnnotation[];
  annotation?: Record<string, unknown>;
  choices?: StepChoice[] | null;
  widgets?: StepWidget[] | null;
  widget?: Record<string, unknown>;
}

/**
 * Builds a StepMedia object from a guide-relative, workspace-relative, or absolute
 * image path, reading actual natural PNG/WebP/JPEG/SVG dimensions from disk when
 * available and normalizing sidecar paths relative to `guideDir`.
 */
export function buildStepMediaFromPath(
  imagePath: string,
  guideDir: string,
  alt: string,
  workspaceRoot?: string
): StepMedia {
  const mimeType = detectMimeFromPath(imagePath);
  const candidates: string[] = path.isAbsolute(imagePath)
    ? [path.resolve(imagePath)]
    : [
        path.resolve(guideDir, imagePath),
        ...(workspaceRoot ? [path.resolve(workspaceRoot, imagePath)] : []),
      ];

  let foundAbsPath: string | undefined;
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      foundAbsPath = candidate;
      break;
    }
  }

  let width = 1280;
  let height = 720;
  if (foundAbsPath) {
    try {
      const dims = readImageDimensionsFromBuffer(fs.readFileSync(foundAbsPath), mimeType);
      width = dims.width;
      height = dims.height;
    } catch {
      // Fall back to default dimensions
    }
  }

  let src = imagePath.replace(/\\/g, '/');
  if (foundAbsPath) {
    const rel = path.relative(guideDir, foundAbsPath).replace(/\\/g, '/');
    src = rel.startsWith('.') ? rel : `./${rel}`;
  } else if (path.isAbsolute(imagePath)) {
    const rel = path.relative(guideDir, imagePath).replace(/\\/g, '/');
    src = rel.startsWith('.') ? rel : `./${rel}`;
  }

  return {
    src,
    mimeType,
    width,
    height,
    alt: alt.trim() || 'Screenshot',
  };
}

export function normalizeRawAnnotations(
  rawAnnotations: readonly Record<string, unknown>[]
): StepAnnotation[] {
  const out: StepAnnotation[] = [];
  for (const raw of rawAnnotations) {
    if (!raw || typeof raw !== 'object') continue;
    const prefix =
      raw.type === 'hotspot'
        ? 'hs'
        : raw.type === 'highlight'
          ? 'hl'
          : raw.type === 'arrow'
            ? 'ar'
            : raw.type === 'callout'
              ? 'co'
              : raw.type === 'zoomLoupe'
                ? 'zl'
                : 'rd';
    const annId =
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : nextAnnotationId(out, prefix);
    out.push({
      ...(raw as unknown as StepAnnotation),
      id: annId,
    });
  }
  return out;
}

export function normalizeRawWidgets(
  rawWidgets: readonly Record<string, unknown>[],
  existing: readonly Pick<StepWidget, 'id'>[] = []
): StepWidget[] {
  const out: StepWidget[] = [];
  const used: Array<Pick<StepWidget, 'id'>> = [...existing];
  for (const raw of rawWidgets) {
    if (!raw || typeof raw !== 'object') continue;
    const wid =
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : nextWidgetId(used, 'wdg');
    const normalized = {
      ...(raw as unknown as StepWidget),
      id: wid,
    };
    out.push(normalized);
    used.push({ id: wid });
  }
  return out;
}

/**
 * Pure batch edit engine shared by the VS Code Language Model Tool (`stepguide_edit`),
 * the stdio MCP server (`stepguide mcp`), and unit tests. Validates and normalizes the guide.
 */
export function applyLmEditOps(
  guide: StepGuideV1,
  ops: readonly LmEditOp[],
  now = new Date().toISOString(),
  guideDir?: string,
  workspaceRoot?: string
): StepGuideV1 {
  const next: StepGuideV1 = structuredClone(guide);
  next.updatedAt = now;

  for (const op of ops) {
    if (!op || typeof op.op !== 'string') continue;

    switch (op.op) {
      case 'updateMeta': {
        if (typeof op.title === 'string' && op.title.trim()) {
          next.title = op.title.trim();
        }
        if (op.subtitle === null) delete next.subtitle;
        else if (typeof op.subtitle === 'string') next.subtitle = op.subtitle.trim();
        if (op.author === null) delete next.author;
        else if (typeof op.author === 'string') next.author = op.author.trim();
        if (op.theme) next.theme = op.theme;
        if (op.frameStyle) next.frameStyle = op.frameStyle;
        if (op.defaultViewMode) next.defaultViewMode = op.defaultViewMode;
        if (op.brand === null) delete next.brand;
        else if (op.brand && typeof op.brand === 'object') {
          next.brand = { ...next.brand, ...op.brand };
        }
        break;
      }

      case 'addStep': {
        const id =
          typeof op.id === 'string' && op.id.trim()
            ? op.id.trim()
            : nextStepId(next.steps);
        const stepTitle =
          typeof op.title === 'string' && op.title.trim()
            ? op.title.trim()
            : `Step ${next.steps.length + 1}`;
        const resolvedMedia =
          op.media ??
          (typeof op.imagePath === 'string' && op.imagePath.trim()
            ? buildStepMediaFromPath(
                op.imagePath.trim(),
                guideDir ?? process.cwd(),
                stepTitle,
                workspaceRoot
              )
            : undefined);
        const kind: StepKind =
          op.kind ??
          (resolvedMedia
            ? 'image'
            : op.codeBlock
              ? 'code'
              : op.diagramSvg
                ? 'diagram'
                : 'note');
        const nextMeta: StepItem['metadata'] = {
          ...(op.metadata ?? { source: 'agent' }),
          ...(op.fileRef ? { fileRef: op.fileRef } : {}),
        };
        const step: StepItem = {
          id,
          kind,
          title: stepTitle,
          ...(typeof op.bodyMarkdown === 'string' ? { bodyMarkdown: op.bodyMarkdown } : {}),
          ...(op.callout ? { callout: op.callout } : {}),
          ...(resolvedMedia ? { media: resolvedMedia } : {}),
          ...(op.codeBlock ? { codeBlock: op.codeBlock } : {}),
          ...(typeof op.diagramSvg === 'string' ? { diagramSvg: op.diagramSvg } : {}),
          annotations: Array.isArray(op.annotations)
            ? normalizeRawAnnotations(
                op.annotations as unknown as Record<string, unknown>[]
              )
            : [],
          ...(Array.isArray(op.choices) && op.choices.length > 0
            ? { choices: op.choices }
            : {}),
          ...(Array.isArray(op.widgets) && op.widgets.length > 0
            ? {
                widgets: normalizeRawWidgets(
                  op.widgets as unknown as Record<string, unknown>[]
                ),
              }
            : {}),
          metadata: nextMeta,
        };
        if (typeof op.index === 'number' && Number.isFinite(op.index)) {
          const insertAt = Math.max(0, Math.min(next.steps.length, Math.trunc(op.index)));
          next.steps.splice(insertAt, 0, step);
        } else {
          next.steps.push(step);
        }
        break;
      }

      case 'updateStep': {
        const targetId = op.id ?? op.stepId;
        const step = next.steps.find(s => s.id === targetId);
        if (!step) break;
        if (op.kind) step.kind = op.kind;
        if (typeof op.title === 'string' && op.title.trim()) step.title = op.title.trim();
        if (op.bodyMarkdown === null) delete step.bodyMarkdown;
        else if (typeof op.bodyMarkdown === 'string') step.bodyMarkdown = op.bodyMarkdown;
        if (op.callout === null) delete step.callout;
        else if (op.callout) step.callout = op.callout;
        if (op.media === null || op.imagePath === null) delete step.media;
        else if (op.media) step.media = op.media;
        else if (typeof op.imagePath === 'string' && op.imagePath.trim()) {
          step.media = buildStepMediaFromPath(
            op.imagePath.trim(),
            guideDir ?? process.cwd(),
            step.title,
            workspaceRoot
          );
        }
        if (op.codeBlock === null) delete step.codeBlock;
        else if (op.codeBlock) step.codeBlock = op.codeBlock;
        if (op.diagramSvg === null) delete step.diagramSvg;
        else if (typeof op.diagramSvg === 'string') step.diagramSvg = op.diagramSvg;
        if (op.metadata === null) delete step.metadata;
        else if (op.metadata) step.metadata = { ...step.metadata, ...op.metadata };
        if (op.fileRef === null && step.metadata) {
          delete step.metadata.fileRef;
        } else if (op.fileRef) {
          step.metadata = { ...step.metadata, fileRef: op.fileRef };
        }
        if (Array.isArray(op.annotations)) {
          step.annotations = normalizeRawAnnotations(
            op.annotations as unknown as Record<string, unknown>[]
          );
        }
        if (op.choices === null) delete step.choices;
        else if (Array.isArray(op.choices)) {
          step.choices = op.choices.length > 0 ? op.choices : undefined;
        }
        if (op.widgets === null) delete step.widgets;
        else if (Array.isArray(op.widgets)) {
          const normalized = normalizeRawWidgets(
            op.widgets as unknown as Record<string, unknown>[]
          );
          step.widgets = normalized.length > 0 ? normalized : undefined;
        }
        break;
      }

      case 'deleteStep': {
        const targetId = op.id ?? op.stepId;
        next.steps = next.steps.filter(s => s.id !== targetId);
        break;
      }

      case 'reorderSteps': {
        if (!Array.isArray(op.order)) break;
        const byId = new Map(next.steps.map(s => [s.id, s]));
        const reordered: StepItem[] = [];
        const seen = new Set<string>();
        for (const id of op.order) {
          if (typeof id !== 'string' || seen.has(id)) continue;
          const found = byId.get(id);
          if (found) {
            reordered.push(found);
            seen.add(id);
          }
        }
        for (const step of next.steps) {
          if (!seen.has(step.id)) {
            reordered.push(step);
          }
        }
        next.steps = reordered;
        break;
      }

      case 'addAnnotation': {
        const targetId = op.stepId ?? op.id;
        const step = next.steps.find(s => s.id === targetId);
        if (!step || !op.annotation || typeof op.annotation !== 'object') break;
        const raw = op.annotation;
        const prefix =
          raw.type === 'hotspot'
            ? 'hs'
            : raw.type === 'highlight'
              ? 'hl'
              : raw.type === 'arrow'
                ? 'ar'
                : raw.type === 'callout'
                  ? 'co'
                  : raw.type === 'zoomLoupe'
                    ? 'zl'
                    : 'rd';
        const annId =
          typeof raw.id === 'string' && raw.id.trim()
            ? raw.id.trim()
            : nextAnnotationId(step.annotations, prefix);
        step.annotations.push({
          ...(raw as unknown as StepAnnotation),
          id: annId,
        });
        break;
      }

      case 'deleteAnnotation': {
        const targetId = op.stepId ?? op.id;
        const step = next.steps.find(s => s.id === targetId);
        if (!step || typeof op.annotationId !== 'string') break;
        step.annotations = step.annotations.filter(a => a.id !== op.annotationId);
        break;
      }

      case 'addWidget': {
        const targetId = op.stepId ?? op.id;
        const step = next.steps.find(s => s.id === targetId);
        if (!step || !op.widget || typeof op.widget !== 'object') break;
        const existing = step.widgets ?? [];
        const [added] = normalizeRawWidgets([op.widget], existing);
        if (added) {
          step.widgets = [...existing, added];
        }
        break;
      }

      case 'deleteWidget': {
        const targetId = op.stepId ?? op.id;
        const step = next.steps.find(s => s.id === targetId);
        if (!step || typeof op.widgetId !== 'string') break;
        const remaining = (step.widgets ?? []).filter(w => w.id !== op.widgetId);
        step.widgets = remaining.length > 0 ? remaining : undefined;
        break;
      }
    }
  }

  const validated = validateStepGuide(next, { fix: true });
  if (!validated.guide || !validated.valid) {
    const details = validated.issues
      .map(i => `[${i.severity}] ${i.code} at ${i.path}: ${i.message}`)
      .join('; ');
    throw new Error(`Guide validation failed after edit: ${details || 'invalid structure'}`);
  }
  return validated.guide;
}

/**
 * Resolves a workspace-relative or absolute file path while ensuring it stays
 * inside one of the open workspace folders.
 */
export function resolveWorkspaceFilePath(
  inputPath: string,
  workspaceRoots: readonly string[]
): { absPath: string; rootDir: string } {
  if (!inputPath || !inputPath.trim()) {
    throw new Error('A filePath is required.');
  }
  if (workspaceRoots.length === 0) {
    throw new Error('Open a workspace folder in VS Code to use Step Guide tools.');
  }

  const trimmed = inputPath.trim();
  if (path.isAbsolute(trimmed)) {
    const normalized = path.resolve(trimmed);
    for (const root of workspaceRoots) {
      if (isPathInsideRoot(root, normalized)) {
        return { absPath: normalized, rootDir: path.resolve(root) };
      }
    }
    throw new Error(`Path escapes the open workspace folders: ${inputPath}`);
  }

  const primaryRoot = path.resolve(workspaceRoots[0]!);
  const candidate = path.resolve(primaryRoot, trimmed);
  if (!isPathInsideRoot(primaryRoot, candidate)) {
    throw new Error(`Path escapes the open workspace folder: ${inputPath}`);
  }
  return { absPath: candidate, rootDir: primaryRoot };
}
