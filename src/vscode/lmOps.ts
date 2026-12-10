import fs from 'node:fs';
import path from 'node:path';
import {
  type AnnotationColor,
  type FrameStyle,
  type GuideThemeId,
  type RedactionMode,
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
  toPermille,
} from '../core/schema.js';
import { validateStepGuide } from '../core/validate.js';
import { readImageDimensionsFromBuffer } from '../media/imageDimensions.js';
import { detectMimeFromPath, isPathInsideRoot } from './sidecarBridge.js';

export type CoordinateUnit = 'permille' | 'px';

export interface ViewportSize {
  width: number;
  height: number;
}

export interface TargetBoxInput {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TargetShorthand {
  box: TargetBoxInput;
  unit?: CoordinateUnit;
  viewport?: ViewportSize;
  label?: string;
  badge?: string;
  color?: AnnotationColor;
  advanceOnClick?: boolean;
}

export interface RedactBoxShorthand {
  box?: TargetBoxInput;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  unit?: CoordinateUnit;
  viewport?: ViewportSize;
  mode?: RedactionMode;
  strength?: number;
}

export interface AgentStepInput {
  id?: string;
  stepId?: string;
  kind?: StepKind;
  title: string;
  bodyMarkdown?: string;
  imagePath?: string;
  media?: StepMedia;
  callout?: StepItem['callout'];
  codeBlock?: StepItem['codeBlock'];
  diagramSvg?: string;
  fileRef?: StepFileRef;
  metadata?: StepItem['metadata'];
  unit?: CoordinateUnit;
  viewport?: ViewportSize;
  annotations?: Array<Record<string, unknown>>;
  targets?: TargetShorthand[];
  redactBoxes?: RedactBoxShorthand[];
  choices?: StepChoice[];
  widgets?: Array<Record<string, unknown>>;
}

export type LmEditOpName =
  | 'updateMeta'
  | 'addStep'
  | 'updateStep'
  | 'duplicateStep'
  | 'deleteStep'
  | 'reorderSteps'
  | 'addAnnotation'
  | 'deleteAnnotation'
  | 'addWidget'
  | 'deleteWidget';

export interface LmEditOp {
  op: LmEditOpName;
  id?: string;
  stepId?: string;
  newStepId?: string;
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
  unit?: CoordinateUnit;
  viewport?: ViewportSize;
  annotations?: Array<StepAnnotation | Record<string, unknown>>;
  annotation?: Record<string, unknown>;
  targets?: TargetShorthand[];
  redactBoxes?: RedactBoxShorthand[];
  choices?: StepChoice[] | null;
  widgets?: Array<StepWidget | Record<string, unknown>> | null;
  widget?: Record<string, unknown>;
  copyAnnotations?: boolean;
  copyWidgets?: boolean;
}

const VALID_OPS: readonly LmEditOpName[] = [
  'updateMeta',
  'addStep',
  'updateStep',
  'duplicateStep',
  'deleteStep',
  'reorderSteps',
  'addAnnotation',
  'deleteAnnotation',
  'addWidget',
  'deleteWidget',
];

const OP_ALLOWED_FIELDS: Record<LmEditOpName, ReadonlySet<string>> = {
  updateMeta: new Set([
    'op',
    'title',
    'subtitle',
    'author',
    'theme',
    'frameStyle',
    'defaultViewMode',
    'brand',
  ]),
  addStep: new Set([
    'op',
    'id',
    'stepId',
    'index',
    'kind',
    'title',
    'bodyMarkdown',
    'callout',
    'imagePath',
    'media',
    'codeBlock',
    'diagramSvg',
    'fileRef',
    'metadata',
    'unit',
    'viewport',
    'annotations',
    'targets',
    'redactBoxes',
    'choices',
    'widgets',
  ]),
  updateStep: new Set([
    'op',
    'id',
    'stepId',
    'kind',
    'title',
    'bodyMarkdown',
    'callout',
    'imagePath',
    'media',
    'codeBlock',
    'diagramSvg',
    'fileRef',
    'metadata',
    'unit',
    'viewport',
    'annotations',
    'targets',
    'redactBoxes',
    'choices',
    'widgets',
  ]),
  duplicateStep: new Set([
    'op',
    'id',
    'stepId',
    'newStepId',
    'title',
    'index',
    'copyAnnotations',
    'copyWidgets',
  ]),
  deleteStep: new Set(['op', 'id', 'stepId']),
  reorderSteps: new Set(['op', 'order']),
  addAnnotation: new Set(['op', 'id', 'stepId', 'unit', 'viewport', 'annotation']),
  deleteAnnotation: new Set(['op', 'id', 'stepId', 'annotationId']),
  addWidget: new Set(['op', 'id', 'stepId', 'widget']),
  deleteWidget: new Set(['op', 'id', 'stepId', 'widgetId']),
};

const CREATE_STEP_ALLOWED_FIELDS: ReadonlySet<string> = new Set([
  'id',
  'stepId',
  'kind',
  'title',
  'bodyMarkdown',
  'callout',
  'imagePath',
  'media',
  'codeBlock',
  'diagramSvg',
  'fileRef',
  'metadata',
  'unit',
  'viewport',
  'annotations',
  'targets',
  'redactBoxes',
  'choices',
  'widgets',
]);

const ANNOTATION_ALLOWED_FIELDS: Record<string, ReadonlySet<string>> = {
  hotspot: new Set(['id', 'type', 'x', 'y', 'label', 'stepBadge', 'advanceOnClick', 'color', 'unit', 'viewport']),
  highlight: new Set(['id', 'type', 'x', 'y', 'w', 'h', 'color', 'unit', 'viewport']),
  arrow: new Set(['id', 'type', 'x1', 'y1', 'x2', 'y2', 'color', 'unit', 'viewport']),
  callout: new Set(['id', 'type', 'x', 'y', 'text', 'color', 'unit', 'viewport']),
  redaction: new Set(['id', 'type', 'x', 'y', 'w', 'h', 'mode', 'strength', 'unit', 'viewport']),
  zoomLoupe: new Set(['id', 'type', 'x', 'y', 'w', 'h', 'zoomFactor', 'unit', 'viewport']),
};

const TARGET_ALLOWED_FIELDS: ReadonlySet<string> = new Set([
  'box',
  'unit',
  'viewport',
  'label',
  'badge',
  'color',
  'advanceOnClick',
]);

const TARGET_BOX_ALLOWED_FIELDS: ReadonlySet<string> = new Set(['x', 'y', 'w', 'h']);

const REDACT_BOX_ALLOWED_FIELDS: ReadonlySet<string> = new Set([
  'box',
  'x',
  'y',
  'w',
  'h',
  'unit',
  'viewport',
  'mode',
  'strength',
]);

const WIDGET_ALLOWED_FIELDS: Record<string, ReadonlySet<string>> = {
  attachment: new Set(['id', 'type', 'filename', 'mimeType', 'sizeBytes', 'dataUrl', 'description']),
  checklist: new Set(['id', 'type', 'heading', 'items']),
  templateText: new Set(['id', 'type', 'title', 'body', 'placeholders']),
  quiz: new Set(['id', 'type', 'question', 'options', 'correctOptionId', 'explanation']),
  accordion: new Set(['id', 'type', 'items']),
  links: new Set(['id', 'type', 'heading', 'items']),
};

const COMMON_FIELD_HINTS: Record<string, string> = {
  body: 'bodyMarkdown',
  markdown: 'bodyMarkdown',
  description: 'bodyMarkdown',
  content: 'bodyMarkdown',
  note: 'bodyMarkdown',
  notes: 'bodyMarkdown',
  image: 'imagePath',
  src: 'imagePath',
  screenshot: 'imagePath',
  code: 'codeBlock',
  svg: 'diagramSvg',
  diagram: 'diagramSvg',
  width: 'w',
  height: 'h',
  left: 'x',
  top: 'y',
  badge: 'stepBadge',
  step: 'stepId',
  targetStep: 'stepId',
  targetId: 'stepId',
  annId: 'annotationId',
  zoom: 'zoomFactor',
  advance: 'advanceOnClick',
  redact: 'redactBoxes',
  redactions: 'redactBoxes',
  viewMode: 'defaultViewMode',
  frame: 'frameStyle',
};

function assertAllowedFields(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  contextLabel: string,
  extraHints?: Record<string, string>
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      const hint = extraHints?.[key] ?? COMMON_FIELD_HINTS[key];
      const suggestion =
        hint && allowed.has(hint)
          ? `; did you mean "${hint}"?`
          : '';
      const validList = Array.from(allowed).join(', ');
      throw new Error(
        `Unknown field "${key}" on ${contextLabel}${suggestion} Valid fields: ${validList}.`
      );
    }
  }
}

function assertFiniteNumber(val: unknown, fieldName: string, contextLabel: string): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(
      `Field "${fieldName}" on ${contextLabel} must be a finite number (got ${JSON.stringify(val)}).`
    );
  }
  return val;
}

function validateViewport(
  raw: unknown,
  contextLabel: string
): ViewportSize | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`Field "viewport" on ${contextLabel} must be an object { width, height }.`);
  }
  const vp = raw as Record<string, unknown>;
  assertAllowedFields(vp, new Set(['width', 'height']), `${contextLabel}.viewport`, {
    w: 'width',
    h: 'height',
  });
  const width = assertFiniteNumber(vp.width, 'width', `${contextLabel}.viewport`);
  const height = assertFiniteNumber(vp.height, 'height', `${contextLabel}.viewport`);
  if (width <= 0 || height <= 0) {
    throw new Error(`Field "viewport" on ${contextLabel} must have positive width and height.`);
  }
  return { width, height };
}

function validateUnit(raw: unknown, contextLabel: string): CoordinateUnit | undefined {
  if (raw === undefined) return undefined;
  if (raw === 'permille' || raw === 'px') return raw;
  throw new Error(
    `Invalid unit "${String(raw)}" on ${contextLabel}. Expected "permille" or "px".`
  );
}

function resolvePixelReference(
  localViewport: ViewportSize | undefined,
  defaultViewport: ViewportSize | undefined,
  mediaDims: ViewportSize | undefined,
  contextLabel: string
): ViewportSize {
  const ref = localViewport ?? defaultViewport ?? mediaDims;
  if (!ref || ref.width <= 0 || ref.height <= 0) {
    throw new Error(
      `${contextLabel} uses unit: "px", but no image dimensions or viewport were available. Attach an imagePath/media or provide viewport: { width, height }.`
    );
  }
  return ref;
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

export interface NormalizeAnnotationOptions {
  mediaDims?: ViewportSize;
  defaultUnit?: CoordinateUnit;
  defaultViewport?: ViewportSize;
  existing?: readonly Pick<StepAnnotation, 'id'>[];
  contextLabel?: string;
}

function annotationPrefix(type: string): string {
  switch (type) {
    case 'hotspot':
      return 'hs';
    case 'highlight':
      return 'hl';
    case 'arrow':
      return 'ar';
    case 'callout':
      return 'co';
    case 'zoomLoupe':
      return 'zl';
    default:
      return 'rd';
  }
}

export function normalizeRawAnnotation(
  raw: Record<string, unknown>,
  used: Array<Pick<StepAnnotation, 'id'>>,
  options?: NormalizeAnnotationOptions
): StepAnnotation {
  const ctx = options?.contextLabel ?? 'annotation';
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${ctx} must be a JSON object.`);
  }
  const type = raw.type;
  if (typeof type !== 'string' || !ANNOTATION_ALLOWED_FIELDS[type]) {
    throw new Error(
      `Invalid or missing annotation type "${String(type)}" on ${ctx}. Valid types: hotspot, highlight, arrow, callout, redaction, zoomLoupe.`
    );
  }

  const extraHints: Record<string, string> =
    type === 'hotspot'
      ? { text: 'label', badge: 'stepBadge' }
      : type === 'callout'
        ? { label: 'text' }
        : {};
  assertAllowedFields(raw, ANNOTATION_ALLOWED_FIELDS[type]!, `${type} annotation`, extraHints);

  const localUnit = validateUnit(raw.unit, `${type} annotation`);
  const localViewport = validateViewport(raw.viewport, `${type} annotation`);
  const unit: CoordinateUnit = localUnit ?? options?.defaultUnit ?? 'permille';
  const ref =
    unit === 'px'
      ? resolvePixelReference(
          localViewport,
          options?.defaultViewport,
          options?.mediaDims,
          `${type} annotation`
        )
      : undefined;

  const convX = (val: number) => (ref ? toPermille(val, ref.width) : val);
  const convY = (val: number) => (ref ? toPermille(val, ref.height) : val);

  const annId =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : nextAnnotationId(used, annotationPrefix(type));

  let result: StepAnnotation;
  switch (type) {
    case 'hotspot': {
      const x = convX(assertFiniteNumber(raw.x, 'x', 'hotspot annotation'));
      const y = convY(assertFiniteNumber(raw.y, 'y', 'hotspot annotation'));
      result = {
        id: annId,
        type: 'hotspot',
        x,
        y,
        advanceOnClick: raw.advanceOnClick === undefined ? true : Boolean(raw.advanceOnClick),
        ...(typeof raw.label === 'string' && raw.label.trim() ? { label: raw.label.trim() } : {}),
        ...(typeof raw.stepBadge === 'string' && raw.stepBadge.trim()
          ? { stepBadge: raw.stepBadge.trim() }
          : {}),
        ...(typeof raw.color === 'string' ? { color: raw.color as AnnotationColor } : {}),
      };
      break;
    }
    case 'highlight': {
      const x = convX(assertFiniteNumber(raw.x, 'x', 'highlight annotation'));
      const y = convY(assertFiniteNumber(raw.y, 'y', 'highlight annotation'));
      const w = convX(assertFiniteNumber(raw.w, 'w', 'highlight annotation'));
      const h = convY(assertFiniteNumber(raw.h, 'h', 'highlight annotation'));
      result = {
        id: annId,
        type: 'highlight',
        x,
        y,
        w,
        h,
        ...(typeof raw.color === 'string' ? { color: raw.color as AnnotationColor } : {}),
      };
      break;
    }
    case 'arrow': {
      const x1 = convX(assertFiniteNumber(raw.x1, 'x1', 'arrow annotation'));
      const y1 = convY(assertFiniteNumber(raw.y1, 'y1', 'arrow annotation'));
      const x2 = convX(assertFiniteNumber(raw.x2, 'x2', 'arrow annotation'));
      const y2 = convY(assertFiniteNumber(raw.y2, 'y2', 'arrow annotation'));
      result = {
        id: annId,
        type: 'arrow',
        x1,
        y1,
        x2,
        y2,
        ...(typeof raw.color === 'string' ? { color: raw.color as AnnotationColor } : {}),
      };
      break;
    }
    case 'callout': {
      const x = convX(assertFiniteNumber(raw.x, 'x', 'callout annotation'));
      const y = convY(assertFiniteNumber(raw.y, 'y', 'callout annotation'));
      if (typeof raw.text !== 'string' || !raw.text.trim()) {
        throw new Error('Field "text" on callout annotation must be a non-empty string.');
      }
      result = {
        id: annId,
        type: 'callout',
        x,
        y,
        text: raw.text.trim(),
        ...(typeof raw.color === 'string' ? { color: raw.color as AnnotationColor } : {}),
      };
      break;
    }
    case 'redaction': {
      const x = convX(assertFiniteNumber(raw.x, 'x', 'redaction annotation'));
      const y = convY(assertFiniteNumber(raw.y, 'y', 'redaction annotation'));
      const w = convX(assertFiniteNumber(raw.w, 'w', 'redaction annotation'));
      const h = convY(assertFiniteNumber(raw.h, 'h', 'redaction annotation'));
      const mode: RedactionMode =
        raw.mode === 'blur' || raw.mode === 'solid' || raw.mode === 'pixelate'
          ? raw.mode
          : raw.mode === undefined
            ? 'pixelate'
            : (() => {
                throw new Error(
                  `Invalid mode "${String(raw.mode)}" on redaction annotation. Expected "pixelate", "blur", or "solid".`
                );
              })();
      result = {
        id: annId,
        type: 'redaction',
        x,
        y,
        w,
        h,
        mode,
        ...(typeof raw.strength === 'number' && Number.isFinite(raw.strength)
          ? { strength: raw.strength }
          : {}),
      };
      break;
    }
    case 'zoomLoupe': {
      const x = convX(assertFiniteNumber(raw.x, 'x', 'zoomLoupe annotation'));
      const y = convY(assertFiniteNumber(raw.y, 'y', 'zoomLoupe annotation'));
      const w = convX(assertFiniteNumber(raw.w, 'w', 'zoomLoupe annotation'));
      const h = convY(assertFiniteNumber(raw.h, 'h', 'zoomLoupe annotation'));
      const zoomFactor =
        raw.zoomFactor === undefined
          ? 2
          : assertFiniteNumber(raw.zoomFactor, 'zoomFactor', 'zoomLoupe annotation');
      result = {
        id: annId,
        type: 'zoomLoupe',
        x,
        y,
        w,
        h,
        zoomFactor,
      };
      break;
    }
    default:
      throw new Error(`Unsupported annotation type "${type}".`);
  }

  used.push({ id: annId });
  return result;
}

export function normalizeRawAnnotations(
  rawAnnotations: readonly Record<string, unknown>[],
  options?: NormalizeAnnotationOptions
): StepAnnotation[] {
  const out: StepAnnotation[] = [];
  const used: Array<Pick<StepAnnotation, 'id'>> = [...(options?.existing ?? [])];
  for (let i = 0; i < rawAnnotations.length; i += 1) {
    const raw = rawAnnotations[i];
    out.push(
      normalizeRawAnnotation(raw as Record<string, unknown>, used, {
        ...options,
        contextLabel: `${options?.contextLabel ?? 'annotations'}[${i}]`,
      })
    );
  }
  return out;
}

/**
 * Expands `targets` shorthand (auto-creating a highlight + centered numbered hotspot)
 * and `redactBoxes` shorthand (auto-creating redaction rectangles), supporting
 * both permille (0..10000) and `unit: "px"` pixel coordinates.
 */
export function expandTargetAndRedactShorthands(
  targets: readonly TargetShorthand[] | undefined,
  redactBoxes: readonly RedactBoxShorthand[] | undefined,
  options?: NormalizeAnnotationOptions
): StepAnnotation[] {
  const out: StepAnnotation[] = [];
  const used: Array<Pick<StepAnnotation, 'id'>> = [...(options?.existing ?? [])];

  if (targets !== undefined) {
    if (!Array.isArray(targets)) {
      throw new Error('Field "targets" must be an array of { box: { x, y, w, h }, label?, badge?, unit?, viewport? }.');
    }
    for (let i = 0; i < targets.length; i += 1) {
      const raw = targets[i] as unknown as Record<string, unknown>;
      const ctx = `targets[${i}]`;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error(`${ctx} must be an object.`);
      }
      assertAllowedFields(raw, TARGET_ALLOWED_FIELDS, ctx, { stepBadge: 'badge', text: 'label' });
      const box = raw.box as unknown as Record<string, unknown>;
      if (!box || typeof box !== 'object' || Array.isArray(box)) {
        throw new Error(`${ctx}.box is required and must be { x, y, w, h }.`);
      }
      assertAllowedFields(box, TARGET_BOX_ALLOWED_FIELDS, `${ctx}.box`, {
        width: 'w',
        height: 'h',
        left: 'x',
        top: 'y',
      });

      const localUnit = validateUnit(raw.unit, ctx);
      const localViewport = validateViewport(raw.viewport, ctx);
      const unit: CoordinateUnit = localUnit ?? options?.defaultUnit ?? 'permille';
      const ref =
        unit === 'px'
          ? resolvePixelReference(localViewport, options?.defaultViewport, options?.mediaDims, ctx)
          : undefined;

      const convX = (v: number) => (ref ? toPermille(v, ref.width) : v);
      const convY = (v: number) => (ref ? toPermille(v, ref.height) : v);

      const x = convX(assertFiniteNumber(box.x, 'x', `${ctx}.box`));
      const y = convY(assertFiniteNumber(box.y, 'y', `${ctx}.box`));
      const w = convX(assertFiniteNumber(box.w, 'w', `${ctx}.box`));
      const h = convY(assertFiniteNumber(box.h, 'h', `${ctx}.box`));
      const color = typeof raw.color === 'string' ? (raw.color as AnnotationColor) : undefined;

      const hlId = nextAnnotationId(used, 'hl');
      used.push({ id: hlId });
      out.push({
        id: hlId,
        type: 'highlight',
        x,
        y,
        w,
        h,
        ...(color ? { color } : {}),
      });

      const hsId = nextAnnotationId(used, 'hs');
      used.push({ id: hsId });
      const badge =
        typeof raw.badge === 'string' && raw.badge.trim()
          ? raw.badge.trim()
          : String(i + 1);
      out.push({
        id: hsId,
        type: 'hotspot',
        x: Math.round(x + w / 2),
        y: Math.round(y + h / 2),
        stepBadge: badge,
        advanceOnClick: raw.advanceOnClick === undefined ? true : Boolean(raw.advanceOnClick),
        ...(typeof raw.label === 'string' && raw.label.trim() ? { label: raw.label.trim() } : {}),
        ...(color ? { color } : {}),
      });
    }
  }

  if (redactBoxes !== undefined) {
    if (!Array.isArray(redactBoxes)) {
      throw new Error('Field "redactBoxes" must be an array of { x, y, w, h, mode?, strength?, unit?, viewport? }.');
    }
    for (let i = 0; i < redactBoxes.length; i += 1) {
      const raw = redactBoxes[i] as unknown as Record<string, unknown>;
      const ctx = `redactBoxes[${i}]`;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error(`${ctx} must be an object.`);
      }
      assertAllowedFields(raw, REDACT_BOX_ALLOWED_FIELDS, ctx, {
        width: 'w',
        height: 'h',
        left: 'x',
        top: 'y',
      });

      let coordsObj: Record<string, unknown> = raw;
      if (raw.box !== undefined) {
        if (!raw.box || typeof raw.box !== 'object' || Array.isArray(raw.box)) {
          throw new Error(`${ctx}.box must be an object { x, y, w, h }.`);
        }
        coordsObj = raw.box as Record<string, unknown>;
        assertAllowedFields(coordsObj, TARGET_BOX_ALLOWED_FIELDS, `${ctx}.box`, {
          width: 'w',
          height: 'h',
          left: 'x',
          top: 'y',
        });
      }

      const annInput: Record<string, unknown> = {
        type: 'redaction',
        x: coordsObj.x,
        y: coordsObj.y,
        w: coordsObj.w,
        h: coordsObj.h,
        mode: raw.mode ?? 'pixelate',
        ...(raw.strength !== undefined ? { strength: raw.strength } : { strength: 6 }),
        ...(raw.unit !== undefined ? { unit: raw.unit } : {}),
        ...(raw.viewport !== undefined ? { viewport: raw.viewport } : {}),
      };
      out.push(
        normalizeRawAnnotation(annInput, used, {
          ...options,
          contextLabel: ctx,
        })
      );
    }
  }

  return out;
}

export function normalizeRawWidgets(
  rawWidgets: readonly Record<string, unknown>[],
  existing: readonly Pick<StepWidget, 'id'>[] = []
): StepWidget[] {
  const out: StepWidget[] = [];
  const used: Array<Pick<StepWidget, 'id'>> = [...existing];
  for (let i = 0; i < rawWidgets.length; i += 1) {
    const raw = rawWidgets[i];
    const ctx = `widgets[${i}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`${ctx} must be a JSON object.`);
    }
    const type = raw.type;
    if (typeof type !== 'string' || !WIDGET_ALLOWED_FIELDS[type]) {
      throw new Error(
        `Invalid or missing widget type "${String(type)}" on ${ctx}. Valid types: attachment, checklist, templateText, quiz, accordion, links.`
      );
    }
    assertAllowedFields(raw, WIDGET_ALLOWED_FIELDS[type]!, `${type} widget`);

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
 * Builds a validated StepItem from an agent step input (`stepguide_create` or `addStep`),
 * supporting strict field validation, `unit: "px"`, `viewport`, `targets`, and `redactBoxes`.
 */
export function buildStepFromAgentInput(
  rawStep: Record<string, unknown>,
  existingSteps: readonly StepItem[],
  guideDir: string,
  workspaceRoot?: string,
  contextLabel = 'step'
): StepItem {
  if (!rawStep || typeof rawStep !== 'object' || Array.isArray(rawStep)) {
    throw new Error(`${contextLabel} must be a JSON object.`);
  }
  assertAllowedFields(rawStep, CREATE_STEP_ALLOWED_FIELDS, contextLabel);

  const rawId =
    typeof rawStep.stepId === 'string' && rawStep.stepId.trim()
      ? rawStep.stepId.trim()
      : typeof rawStep.id === 'string' && rawStep.id.trim()
        ? rawStep.id.trim()
        : undefined;
  const id = rawId || nextStepId(existingSteps);

  const stepTitle =
    typeof rawStep.title === 'string' && rawStep.title.trim()
      ? rawStep.title.trim()
      : `Step ${existingSteps.length + 1}`;

  const imagePath =
    typeof rawStep.imagePath === 'string' && rawStep.imagePath.trim()
      ? rawStep.imagePath.trim()
      : undefined;
  const resolvedMedia: StepMedia | undefined =
    (rawStep.media as StepMedia | undefined) ??
    (imagePath
      ? buildStepMediaFromPath(imagePath, guideDir, stepTitle, workspaceRoot)
      : undefined);

  const kind: StepKind =
    (rawStep.kind as StepKind | undefined) ??
    (resolvedMedia
      ? 'image'
      : rawStep.codeBlock
        ? 'code'
        : rawStep.diagramSvg
          ? 'diagram'
          : 'note');

  const stepUnit = validateUnit(rawStep.unit, contextLabel);
  const stepViewport = validateViewport(rawStep.viewport, contextLabel);
  const mediaDims = resolvedMedia
    ? { width: resolvedMedia.width, height: resolvedMedia.height }
    : undefined;

  const annOpts: NormalizeAnnotationOptions = {
    mediaDims,
    defaultUnit: stepUnit,
    defaultViewport: stepViewport,
    contextLabel: `${contextLabel}.annotations`,
  };

  const annotations: StepAnnotation[] = [];
  if (rawStep.annotations !== undefined) {
    if (!Array.isArray(rawStep.annotations)) {
      throw new Error(`Field "annotations" on ${contextLabel} must be an array.`);
    }
    annotations.push(
      ...normalizeRawAnnotations(rawStep.annotations as Record<string, unknown>[], annOpts)
    );
  }
  if (rawStep.targets !== undefined || rawStep.redactBoxes !== undefined) {
    annotations.push(
      ...expandTargetAndRedactShorthands(
        rawStep.targets as TargetShorthand[] | undefined,
        rawStep.redactBoxes as RedactBoxShorthand[] | undefined,
        {
          ...annOpts,
          existing: annotations,
        }
      )
    );
  }

  const fileRef =
    rawStep.fileRef && typeof rawStep.fileRef === 'object'
      ? (rawStep.fileRef as StepFileRef)
      : undefined;
  const nextMeta: StepItem['metadata'] = {
    ...((rawStep.metadata as StepItem['metadata'] | undefined) ?? { source: 'agent' }),
    ...(fileRef ? { fileRef } : {}),
  };

  return {
    id,
    kind,
    title: stepTitle,
    ...(typeof rawStep.bodyMarkdown === 'string' ? { bodyMarkdown: rawStep.bodyMarkdown } : {}),
    ...(rawStep.callout && typeof rawStep.callout === 'object'
      ? { callout: rawStep.callout as StepItem['callout'] }
      : {}),
    ...(resolvedMedia ? { media: resolvedMedia } : {}),
    ...(rawStep.codeBlock && typeof rawStep.codeBlock === 'object'
      ? { codeBlock: rawStep.codeBlock as StepItem['codeBlock'] }
      : {}),
    ...(typeof rawStep.diagramSvg === 'string' ? { diagramSvg: rawStep.diagramSvg } : {}),
    annotations,
    ...(Array.isArray(rawStep.choices) && rawStep.choices.length > 0
      ? { choices: rawStep.choices as StepChoice[] }
      : {}),
    ...(Array.isArray(rawStep.widgets) && rawStep.widgets.length > 0
      ? { widgets: normalizeRawWidgets(rawStep.widgets as Record<string, unknown>[]) }
      : {}),
    metadata: nextMeta,
  };
}

function findStepOrThrow(guide: StepGuideV1, rawTargetId: unknown, opLabel: string): StepItem {
  const targetId = typeof rawTargetId === 'string' ? rawTargetId.trim() : '';
  if (!targetId) {
    const available = guide.steps.map(s => s.id).join(', ') || '(none)';
    throw new Error(
      `Missing required "stepId" on ${opLabel}. Available step IDs: ${available}.`
    );
  }
  const found = guide.steps.find(s => s.id === targetId);
  if (!found) {
    const available = guide.steps.map(s => s.id).join(', ') || '(none)';
    throw new Error(
      `Unknown stepId "${targetId}" on ${opLabel}. Available step IDs: ${available}.`
    );
  }
  return found;
}

/**
 * Pure batch edit engine shared by the VS Code Language Model Tool (`stepguide_edit`),
 * the stdio MCP server (`stepguide mcp`), the CLI (`stepguide edit`), and unit tests.
 * Strictly rejects unknown ops/fields and missing step IDs instead of silently dropping edits.
 */
export function applyLmEditOps(
  guide: StepGuideV1,
  ops: readonly LmEditOp[],
  now = new Date().toISOString(),
  guideDir?: string,
  workspaceRoot?: string
): StepGuideV1 {
  if (!Array.isArray(ops)) {
    throw new Error('Parameter "operations" must be an array of edit operation objects.');
  }
  const next: StepGuideV1 = structuredClone(guide);
  next.updatedAt = now;

  for (let opIdx = 0; opIdx < ops.length; opIdx += 1) {
    const op = ops[opIdx];
    const opCtx = `operations[${opIdx}]`;
    if (!op || typeof op !== 'object' || Array.isArray(op)) {
      throw new Error(`${opCtx} must be an object with an "op" field.`);
    }
    const opName = op.op as string;
    if (typeof opName !== 'string' || !VALID_OPS.includes(opName as LmEditOpName)) {
      throw new Error(
        `Unknown op "${String(opName)}" at ${opCtx}. Valid ops: ${VALID_OPS.join(', ')}.`
      );
    }

    const allowed = OP_ALLOWED_FIELDS[opName as LmEditOpName];
    assertAllowedFields(
      op as unknown as Record<string, unknown>,
      allowed,
      `${opName} (${opCtx})`
    );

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
        const rawStepObj: Record<string, unknown> = { ...(op as unknown as Record<string, unknown>) };
        delete rawStepObj.op;
        delete rawStepObj.index;
        const step = buildStepFromAgentInput(
          rawStepObj,
          next.steps,
          guideDir ?? process.cwd(),
          workspaceRoot,
          `addStep (${opCtx})`
        );
        if (typeof op.index === 'number' && Number.isFinite(op.index)) {
          const insertAt = Math.max(0, Math.min(next.steps.length, Math.trunc(op.index)));
          next.steps.splice(insertAt, 0, step);
        } else {
          next.steps.push(step);
        }
        break;
      }

      case 'updateStep': {
        const targetId = op.stepId ?? op.id;
        const step = findStepOrThrow(next, targetId, `updateStep (${opCtx})`);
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

        const stepUnit = validateUnit(op.unit, `updateStep (${opCtx})`);
        const stepViewport = validateViewport(op.viewport, `updateStep (${opCtx})`);
        const mediaDims = step.media
          ? { width: step.media.width, height: step.media.height }
          : undefined;
        const annOpts: NormalizeAnnotationOptions = {
          mediaDims,
          defaultUnit: stepUnit,
          defaultViewport: stepViewport,
          contextLabel: `updateStep (${opCtx})`,
        };

        if (op.annotations !== undefined) {
          if (!Array.isArray(op.annotations)) {
            throw new Error(`Field "annotations" on updateStep (${opCtx}) must be an array.`);
          }
          step.annotations = normalizeRawAnnotations(
            op.annotations as Record<string, unknown>[],
            annOpts
          );
        }
        if (op.targets !== undefined || op.redactBoxes !== undefined) {
          const expanded = expandTargetAndRedactShorthands(op.targets, op.redactBoxes, {
            ...annOpts,
            existing: step.annotations,
          });
          step.annotations = [...step.annotations, ...expanded];
        }

        if (op.choices === null) delete step.choices;
        else if (Array.isArray(op.choices)) {
          step.choices = op.choices.length > 0 ? op.choices : undefined;
        }
        if (op.widgets === null) delete step.widgets;
        else if (Array.isArray(op.widgets)) {
          const normalized = normalizeRawWidgets(
            op.widgets as Record<string, unknown>[]
          );
          step.widgets = normalized.length > 0 ? normalized : undefined;
        }
        break;
      }

      case 'duplicateStep': {
        const targetId = op.stepId ?? op.id;
        const source = findStepOrThrow(next, targetId, `duplicateStep (${opCtx})`);
        const sourceIdx = next.steps.findIndex(s => s.id === source.id);
        const clone: StepItem = structuredClone(source);
        const newId =
          typeof op.newStepId === 'string' && op.newStepId.trim()
            ? op.newStepId.trim()
            : nextStepId(next.steps);
        if (next.steps.some(s => s.id === newId)) {
          throw new Error(
            `Cannot duplicateStep to existing newStepId "${newId}" at ${opCtx}.`
          );
        }
        clone.id = newId;
        if (typeof op.title === 'string' && op.title.trim()) {
          clone.title = op.title.trim();
        } else {
          clone.title = `${source.title} (Copy)`;
        }
        if (op.copyAnnotations === false) {
          clone.annotations = [];
        }
        if (op.copyWidgets === false) {
          delete clone.widgets;
        }
        const insertAt =
          typeof op.index === 'number' && Number.isFinite(op.index)
            ? Math.max(0, Math.min(next.steps.length, Math.trunc(op.index)))
            : sourceIdx + 1;
        next.steps.splice(insertAt, 0, clone);
        break;
      }

      case 'deleteStep': {
        const targetId = op.stepId ?? op.id;
        const found = findStepOrThrow(next, targetId, `deleteStep (${opCtx})`);
        next.steps = next.steps.filter(s => s.id !== found.id);
        break;
      }

      case 'reorderSteps': {
        if (!Array.isArray(op.order)) {
          throw new Error(`Field "order" on reorderSteps (${opCtx}) must be an array of step IDs.`);
        }
        const byId = new Map(next.steps.map(s => [s.id, s]));
        const reordered: StepItem[] = [];
        const seen = new Set<string>();
        for (const id of op.order) {
          if (typeof id !== 'string') {
            throw new Error(`Invalid non-string step ID in reorderSteps.order at ${opCtx}.`);
          }
          if (seen.has(id)) continue;
          const found = byId.get(id);
          if (!found) {
            const available = next.steps.map(s => s.id).join(', ') || '(none)';
            throw new Error(
              `Unknown stepId "${id}" in reorderSteps.order (${opCtx}). Available step IDs: ${available}.`
            );
          }
          reordered.push(found);
          seen.add(id);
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
        const step = findStepOrThrow(next, targetId, `addAnnotation (${opCtx})`);
        if (!op.annotation || typeof op.annotation !== 'object' || Array.isArray(op.annotation)) {
          throw new Error(
            `Missing or invalid "annotation" object on addAnnotation (${opCtx}).`
          );
        }
        const stepUnit = validateUnit(op.unit, `addAnnotation (${opCtx})`);
        const stepViewport = validateViewport(op.viewport, `addAnnotation (${opCtx})`);
        const used: Array<Pick<StepAnnotation, 'id'>> = [...step.annotations];
        const added = normalizeRawAnnotation(op.annotation, used, {
          mediaDims: step.media ? { width: step.media.width, height: step.media.height } : undefined,
          defaultUnit: stepUnit,
          defaultViewport: stepViewport,
          contextLabel: `addAnnotation (${opCtx})`,
        });
        step.annotations.push(added);
        break;
      }

      case 'deleteAnnotation': {
        const targetId = op.stepId ?? op.id;
        const step = findStepOrThrow(next, targetId, `deleteAnnotation (${opCtx})`);
        if (typeof op.annotationId !== 'string' || !op.annotationId.trim()) {
          throw new Error(`Missing required "annotationId" on deleteAnnotation (${opCtx}).`);
        }
        const annId = op.annotationId.trim();
        const beforeCount = step.annotations.length;
        step.annotations = step.annotations.filter(a => a.id !== annId);
        if (step.annotations.length === beforeCount) {
          const available = step.annotations.map(a => a.id).join(', ') || '(none)';
          throw new Error(
            `Unknown annotationId "${annId}" on step "${step.id}" in deleteAnnotation (${opCtx}). Available annotation IDs: ${available}.`
          );
        }
        break;
      }

      case 'addWidget': {
        const targetId = op.stepId ?? op.id;
        const step = findStepOrThrow(next, targetId, `addWidget (${opCtx})`);
        if (!op.widget || typeof op.widget !== 'object' || Array.isArray(op.widget)) {
          throw new Error(`Missing or invalid "widget" object on addWidget (${opCtx}).`);
        }
        const existing = step.widgets ?? [];
        const [added] = normalizeRawWidgets([op.widget], existing);
        if (added) {
          step.widgets = [...existing, added];
        }
        break;
      }

      case 'deleteWidget': {
        const targetId = op.stepId ?? op.id;
        const step = findStepOrThrow(next, targetId, `deleteWidget (${opCtx})`);
        if (typeof op.widgetId !== 'string' || !op.widgetId.trim()) {
          throw new Error(`Missing required "widgetId" on deleteWidget (${opCtx}).`);
        }
        const wid = op.widgetId.trim();
        const existing = step.widgets ?? [];
        const remaining = existing.filter(w => w.id !== wid);
        if (remaining.length === existing.length) {
          const available = existing.map(w => w.id).join(', ') || '(none)';
          throw new Error(
            `Unknown widgetId "${wid}" on step "${step.id}" in deleteWidget (${opCtx}). Available widget IDs: ${available}.`
          );
        }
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
 * Computes which step IDs were added, modified, or removed between two guides
 * for compact `returnDigest: false` responses.
 */
export function collectChangedStepIds(
  before: StepGuideV1,
  after: StepGuideV1
): { added: string[]; modified: string[]; removed: string[] } {
  const beforeMap = new Map(before.steps.map(s => [s.id, JSON.stringify(s)]));
  const afterMap = new Map(after.steps.map(s => [s.id, JSON.stringify(s)]));
  const added: string[] = [];
  const modified: string[] = [];
  const removed: string[] = [];

  for (const [id, serialized] of afterMap.entries()) {
    const prev = beforeMap.get(id);
    if (prev === undefined) added.push(id);
    else if (prev !== serialized) modified.push(id);
  }
  for (const id of beforeMap.keys()) {
    if (!afterMap.has(id)) removed.push(id);
  }
  return { added, modified, removed };
}

/**
 * Checks disk existence for relative sidecar image references in a guide.
 */
export function findMissingSidecarAssets(
  guide: StepGuideV1,
  guideDir: string
): Array<{ stepId: string; src: string }> {
  const missing: Array<{ stepId: string; src: string }> = [];
  for (const step of guide.steps) {
    const src = step.media?.src?.trim();
    if (!src || src.startsWith('data:') || /^https?:\/\//i.test(src)) continue;
    const candidate = path.resolve(guideDir, src);
    if (!fs.existsSync(candidate)) {
      missing.push({ stepId: step.id, src });
    }
  }
  return missing;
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
