import { isSafeHref } from './safeMarkdown.js';
export { extractTemplatePlaceholders, formatBytes } from './widgetHelpers.js';

export const SCHEMA_VERSION = 1 as const;
export const COORD_MAX = 10000 as const;

export type GuideThemeId =
  | 'paper-light'
  | 'midnight-slate'
  | 'warm-editorial'
  | 'high-contrast';

export type FrameStyle = 'none' | 'browser' | 'window' | 'minimal';
export type ViewMode = 'tour' | 'guide';
export type StepKind = 'image' | 'note' | 'code' | 'diagram';
export type AnnotationColorPreset = 'accent' | 'amber' | 'green' | 'red';
export type AnnotationColor = AnnotationColorPreset | `#${string}`;
export type RedactionMode = 'pixelate' | 'blur' | 'solid';
export type CalloutTone = 'info' | 'tip' | 'warning';
export type StepSource = 'manual' | 'capture' | 'playwright' | 'agent';
export type MediaMimeType =
  | 'image/webp'
  | 'image/png'
  | 'image/jpeg'
  | 'image/svg+xml';

export interface GuideBrand {
  accentColor?: string;
  logoSrc?: string;
  footerText?: string;
  hideAttribution?: boolean;
  ctaLabel?: string;
  ctaUrl?: string;
}

export interface StepMedia {
  src: string;
  mimeType: MediaMimeType;
  width: number;
  height: number;
  alt: string;
  redactionsBaked?: boolean;
  displayScale?: number;
}

export interface StepCodeBlock {
  language: string;
  code: string;
  caption?: string;
}

export interface StepCallout {
  tone: CalloutTone;
  text: string;
}

export interface StepFileRef {
  path: string;
  startLine?: number;
  endLine?: number;
  symbol?: string;
}

export interface StepMetadata {
  url?: string;
  selector?: string;
  source?: StepSource;
  fileRef?: StepFileRef;
}

export interface HotspotAnnotation {
  id: string;
  type: 'hotspot';
  x: number;
  y: number;
  label?: string;
  stepBadge?: string;
  advanceOnClick: boolean;
  color?: AnnotationColor;
}

export interface HighlightAnnotation {
  id: string;
  type: 'highlight';
  x: number;
  y: number;
  w: number;
  h: number;
  color?: AnnotationColor;
}

export interface ArrowAnnotation {
  id: string;
  type: 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: AnnotationColor;
}

export interface CalloutAnnotation {
  id: string;
  type: 'callout';
  x: number;
  y: number;
  text: string;
  color?: AnnotationColor;
}

export interface RedactionAnnotation {
  id: string;
  type: 'redaction';
  x: number;
  y: number;
  w: number;
  h: number;
  mode: RedactionMode;
  strength?: number;
}

export interface ZoomLoupeAnnotation {
  id: string;
  type: 'zoomLoupe';
  x: number;
  y: number;
  w: number;
  h: number;
  zoomFactor: number;
}

export type StepAnnotation =
  | HotspotAnnotation
  | HighlightAnnotation
  | ArrowAnnotation
  | CalloutAnnotation
  | RedactionAnnotation
  | ZoomLoupeAnnotation;

export interface StepChoice {
  id: string;
  label: string;
  targetStepId: string;
}

export interface AttachmentWidget {
  id: string;
  type: 'attachment';
  filename: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  description?: string;
}

export interface ChecklistWidgetItem {
  id: string;
  text: string;
  checked?: boolean;
}

export interface ChecklistWidget {
  id: string;
  type: 'checklist';
  heading?: string;
  items: ChecklistWidgetItem[];
}

export interface TemplateTextWidget {
  id: string;
  type: 'templateText';
  title: string;
  body: string;
  placeholders?: string[];
}

export interface QuizWidgetOption {
  id: string;
  label: string;
}

export interface QuizWidget {
  id: string;
  type: 'quiz';
  question: string;
  options: QuizWidgetOption[];
  correctOptionId: string;
  explanation?: string;
}

export interface AccordionWidgetItem {
  id: string;
  title: string;
  bodyMarkdown: string;
}

export interface AccordionWidget {
  id: string;
  type: 'accordion';
  items: AccordionWidgetItem[];
}

export interface LinksWidgetItem {
  id: string;
  label: string;
  url: string;
}

export interface LinksWidget {
  id: string;
  type: 'links';
  heading?: string;
  items: LinksWidgetItem[];
}

export type StepWidget =
  | AttachmentWidget
  | ChecklistWidget
  | TemplateTextWidget
  | QuizWidget
  | AccordionWidget
  | LinksWidget;

export type StepWidgetType = StepWidget['type'];

export const ATTACHMENT_WARN_BYTES = 2 * 1024 * 1024;

export interface StepItem {
  id: string;
  kind: StepKind;
  title: string;
  bodyMarkdown?: string;
  callout?: StepCallout;
  media?: StepMedia;
  codeBlock?: StepCodeBlock;
  diagramSvg?: string;
  annotations: StepAnnotation[];
  choices?: StepChoice[];
  widgets?: StepWidget[];
  metadata?: StepMetadata;
}

export interface StepGuideV1 {
  schemaVersion: typeof SCHEMA_VERSION;
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  createdAt: string;
  updatedAt: string;
  theme: GuideThemeId;
  frameStyle: FrameStyle;
  defaultViewMode: ViewMode;
  brand?: GuideBrand;
  steps: StepItem[];
}

export function clampCoord(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(COORD_MAX, Math.round(value)));
}

export function clampDimension(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.round(value));
}

export function clampDisplayScale(value: number | undefined): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const rounded = Math.round(value);
  if (rounded >= 100) return undefined;
  return Math.max(25, Math.min(100, rounded));
}

export function toPermille(px: number, totalPx: number): number {
  if (!Number.isFinite(px) || !Number.isFinite(totalPx) || totalPx <= 0) {
    return 0;
  }
  return clampCoord((px / totalPx) * COORD_MAX);
}

export function fromPermille(permille: number, totalPx: number): number {
  if (!Number.isFinite(permille) || !Number.isFinite(totalPx) || totalPx <= 0) {
    return 0;
  }
  return (clampCoord(permille) / COORD_MAX) * totalPx;
}

export function slugifyId(input: string, fallback = 'guide'): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

export function nextStepId(existingSteps: readonly Pick<StepItem, 'id'>[]): string {
  const used = new Set(existingSteps.map(s => s.id));
  let index = existingSteps.length + 1;
  while (used.has(`step-${String(index).padStart(2, '0')}`)) {
    index += 1;
  }
  return `step-${String(index).padStart(2, '0')}`;
}

export function nextAnnotationId(
  existing: readonly Pick<StepAnnotation, 'id'>[],
  prefix = 'ann'
): string {
  const used = new Set(existing.map(a => a.id));
  let index = existing.length + 1;
  while (used.has(`${prefix}-${String(index).padStart(2, '0')}`)) {
    index += 1;
  }
  return `${prefix}-${String(index).padStart(2, '0')}`;
}

export function nextWidgetId(
  existing: readonly Pick<StepWidget, 'id'>[],
  prefix = 'wdg'
): string {
  const used = new Set(existing.map(w => w.id));
  let index = existing.length + 1;
  while (used.has(`${prefix}-${String(index).padStart(2, '0')}`)) {
    index += 1;
  }
  return `${prefix}-${String(index).padStart(2, '0')}`;
}

export function sanitizeAttachmentFilename(filename: string): string {
  const cleaned = filename
    .trim()
    .replace(/[\u0000-\u001F\u007F]+/g, '')
    .split(/[\\/]+/)
    .pop() ?? '';
  const base = cleaned
    .replace(/\.{2,}/g, '.')
    .replace(/^[.-]+|[.-]+$/g, '');
  return base || 'attachment.bin';
}

export function createEmptyGuide(options?: {
  id?: string;
  title?: string;
  subtitle?: string;
  author?: string;
  theme?: GuideThemeId;
  frameStyle?: FrameStyle;
  defaultViewMode?: ViewMode;
  now?: string;
}): StepGuideV1 {
  const now = options?.now ?? new Date().toISOString();
  const title = options?.title?.trim() || 'Untitled Step Guide';
  const guide: StepGuideV1 = {
    schemaVersion: SCHEMA_VERSION,
    id: options?.id?.trim() || slugifyId(title, 'guide'),
    title,
    createdAt: now,
    updatedAt: now,
    theme: options?.theme ?? 'paper-light',
    frameStyle: options?.frameStyle ?? 'browser',
    defaultViewMode: options?.defaultViewMode ?? 'tour',
    steps: [],
  };
  if (options?.subtitle?.trim()) {
    guide.subtitle = options.subtitle.trim();
  }
  if (options?.author?.trim()) {
    guide.author = options.author.trim();
  }
  return guide;
}

export function canonicalizeAnnotation(ann: StepAnnotation): StepAnnotation {
  switch (ann.type) {
    case 'hotspot': {
      const out: HotspotAnnotation = {
        id: ann.id,
        type: 'hotspot',
        x: clampCoord(ann.x),
        y: clampCoord(ann.y),
        advanceOnClick: Boolean(ann.advanceOnClick),
      };
      if (ann.label !== undefined && ann.label.trim() !== '') {
        out.label = ann.label.trim();
      }
      if (ann.stepBadge !== undefined && ann.stepBadge.trim() !== '') {
        out.stepBadge = ann.stepBadge.trim();
      }
      if (ann.color) {
        out.color = ann.color.startsWith('#')
          ? (ann.color.toLowerCase() as AnnotationColor)
          : ann.color;
      }
      return out;
    }
    case 'highlight': {
      const x = clampCoord(ann.x);
      const y = clampCoord(ann.y);
      const w = Math.min(COORD_MAX - x, Math.max(1, clampCoord(ann.w)));
      const h = Math.min(COORD_MAX - y, Math.max(1, clampCoord(ann.h)));
      const out: HighlightAnnotation = {
        id: ann.id,
        type: 'highlight',
        x,
        y,
        w,
        h,
      };
      if (ann.color) {
        out.color = ann.color.startsWith('#')
          ? (ann.color.toLowerCase() as AnnotationColor)
          : ann.color;
      }
      return out;
    }
    case 'arrow': {
      const out: ArrowAnnotation = {
        id: ann.id,
        type: 'arrow',
        x1: clampCoord(ann.x1),
        y1: clampCoord(ann.y1),
        x2: clampCoord(ann.x2),
        y2: clampCoord(ann.y2),
      };
      if (ann.color) {
        out.color = ann.color.startsWith('#')
          ? (ann.color.toLowerCase() as AnnotationColor)
          : ann.color;
      }
      return out;
    }
    case 'callout': {
      const out: CalloutAnnotation = {
        id: ann.id,
        type: 'callout',
        x: clampCoord(ann.x),
        y: clampCoord(ann.y),
        text: ann.text.trim(),
      };
      if (ann.color) {
        out.color = ann.color.startsWith('#')
          ? (ann.color.toLowerCase() as AnnotationColor)
          : ann.color;
      }
      return out;
    }
    case 'redaction': {
      const x = clampCoord(ann.x);
      const y = clampCoord(ann.y);
      const w = Math.min(COORD_MAX - x, Math.max(1, clampCoord(ann.w)));
      const h = Math.min(COORD_MAX - y, Math.max(1, clampCoord(ann.h)));
      const out: RedactionAnnotation = {
        id: ann.id,
        type: 'redaction',
        x,
        y,
        w,
        h,
        mode: ann.mode,
      };
      if (ann.strength !== undefined && Number.isFinite(ann.strength)) {
        out.strength = Math.max(1, Math.min(10, Math.round(ann.strength)));
      }
      return out;
    }
    case 'zoomLoupe': {
      const x = clampCoord(ann.x);
      const y = clampCoord(ann.y);
      const w = Math.min(COORD_MAX - x, Math.max(1, clampCoord(ann.w)));
      const h = Math.min(COORD_MAX - y, Math.max(1, clampCoord(ann.h)));
      const zoomFactor = Number.isFinite(ann.zoomFactor)
        ? Math.max(1.25, Math.min(4, Math.round(ann.zoomFactor * 4) / 4))
        : 2;
      return {
        id: ann.id,
        type: 'zoomLoupe',
        x,
        y,
        w,
        h,
        zoomFactor,
      };
    }
  }
}

export function canonicalizeWidget(widget: StepWidget): StepWidget | null {
  const id = widget.id.trim() || 'wdg-01';
  switch (widget.type) {
    case 'attachment': {
      const dataUrl = widget.dataUrl.trim();
      if (!dataUrl) return null;
      const out: AttachmentWidget = {
        id,
        type: 'attachment',
        filename: sanitizeAttachmentFilename(widget.filename),
        mimeType: widget.mimeType.trim() || 'application/octet-stream',
        sizeBytes:
          typeof widget.sizeBytes === 'number' && Number.isFinite(widget.sizeBytes)
            ? Math.max(0, Math.round(widget.sizeBytes))
            : 0,
        dataUrl,
      };
      if (widget.description?.trim()) {
        out.description = widget.description.trim();
      }
      return out;
    }
    case 'checklist': {
      const items = widget.items
        .filter(item => item && item.text.trim() !== '')
        .map((item, idx) => {
          const clean: ChecklistWidgetItem = {
            id: item.id.trim() || `chk-${String(idx + 1).padStart(2, '0')}`,
            text: item.text.trim(),
          };
          if (item.checked) {
            clean.checked = true;
          }
          return clean;
        });
      if (items.length === 0) return null;
      const out: ChecklistWidget = {
        id,
        type: 'checklist',
        items,
      };
      if (widget.heading?.trim()) {
        out.heading = widget.heading.trim();
      }
      return out;
    }
    case 'templateText': {
      const title = widget.title.trim() || 'Message Template';
      const body = widget.body;
      if (!body.trim()) return null;
      const out: TemplateTextWidget = {
        id,
        type: 'templateText',
        title,
        body,
      };
      const rawPlaceholders = widget.placeholders ?? [];
      const seen = new Set<string>();
      const cleanPlaceholders: string[] = [];
      for (const p of rawPlaceholders) {
        const trimmed = p.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          cleanPlaceholders.push(trimmed);
        }
      }
      if (cleanPlaceholders.length > 0) {
        out.placeholders = cleanPlaceholders;
      }
      return out;
    }
    case 'quiz': {
      const question = widget.question.trim();
      const options = widget.options
        .filter(opt => opt && opt.label.trim() !== '')
        .map((opt, idx) => ({
          id: opt.id.trim() || `opt-${String(idx + 1).padStart(2, '0')}`,
          label: opt.label.trim(),
        }));
      if (!question || options.length === 0) return null;
      const hasCorrect = options.some(o => o.id === widget.correctOptionId);
      const out: QuizWidget = {
        id,
        type: 'quiz',
        question,
        options,
        correctOptionId: hasCorrect ? widget.correctOptionId : options[0]!.id,
      };
      if (widget.explanation?.trim()) {
        out.explanation = widget.explanation.trim();
      }
      return out;
    }
    case 'accordion': {
      const items = widget.items
        .filter(item => item && item.title.trim() !== '')
        .map((item, idx) => ({
          id: item.id.trim() || `acc-${String(idx + 1).padStart(2, '0')}`,
          title: item.title.trim(),
          bodyMarkdown: item.bodyMarkdown.trim(),
        }));
      if (items.length === 0) return null;
      return {
        id,
        type: 'accordion',
        items,
      };
    }
    case 'links': {
      const items = widget.items
        .filter(item => item && item.label.trim() !== '' && isSafeHref(item.url))
        .map((item, idx) => ({
          id: item.id.trim() || `lnk-${String(idx + 1).padStart(2, '0')}`,
          label: item.label.trim(),
          url: item.url.trim(),
        }));
      if (items.length === 0) return null;
      const out: LinksWidget = {
        id,
        type: 'links',
        items,
      };
      if (widget.heading?.trim()) {
        out.heading = widget.heading.trim();
      }
      return out;
    }
  }
}

export function canonicalizeStep(step: StepItem): StepItem {
  const sortedAnnotations = [...step.annotations]
    .map(canonicalizeAnnotation)
    .sort((a, b) => a.id.localeCompare(b.id));

  const out: StepItem = {
    id: step.id,
    kind: step.kind,
    title: step.title.trim(),
    annotations: sortedAnnotations,
  };

  if (step.bodyMarkdown !== undefined && step.bodyMarkdown.trim() !== '') {
    out.bodyMarkdown = step.bodyMarkdown;
  }
  if (step.callout && step.callout.text.trim() !== '') {
    out.callout = {
      tone: step.callout.tone,
      text: step.callout.text.trim(),
    };
  }
  if (step.media) {
    const media: StepMedia = {
      src: step.media.src,
      mimeType: step.media.mimeType,
      width: clampDimension(step.media.width),
      height: clampDimension(step.media.height),
      alt: step.media.alt.trim() || step.title.trim() || step.id,
    };
    if (step.media.redactionsBaked) {
      media.redactionsBaked = true;
    }
    const cleanScale = clampDisplayScale(step.media.displayScale);
    if (cleanScale !== undefined) {
      media.displayScale = cleanScale;
    }
    out.media = media;
  }
  if (step.codeBlock) {
    const codeBlock: StepCodeBlock = {
      language: step.codeBlock.language.trim() || 'text',
      code: step.codeBlock.code,
    };
    if (step.codeBlock.caption && step.codeBlock.caption.trim() !== '') {
      codeBlock.caption = step.codeBlock.caption.trim();
    }
    out.codeBlock = codeBlock;
  }
  if (step.diagramSvg !== undefined && step.diagramSvg.trim() !== '') {
    out.diagramSvg = step.diagramSvg;
  }
  if (step.choices && step.choices.length > 0) {
    const cleanChoices = step.choices
      .filter(c => c && c.label.trim() !== '' && c.targetStepId.trim() !== '')
      .map(c => ({
        id: c.id.trim() || slugifyId(c.label, 'choice'),
        label: c.label.trim(),
        targetStepId: c.targetStepId.trim(),
      }));
    if (cleanChoices.length > 0) {
      out.choices = cleanChoices;
    }
  }
  if (step.widgets && step.widgets.length > 0) {
    const cleanWidgets = step.widgets
      .map(canonicalizeWidget)
      .filter((w): w is StepWidget => w !== null);
    if (cleanWidgets.length > 0) {
      out.widgets = cleanWidgets;
    }
  }
  if (step.metadata) {
    const metadata: StepMetadata = {};
    if (step.metadata.url?.trim()) metadata.url = step.metadata.url.trim();
    if (step.metadata.selector?.trim()) metadata.selector = step.metadata.selector.trim();
    if (step.metadata.source) metadata.source = step.metadata.source;
    if (step.metadata.fileRef?.path?.trim()) {
      const ref: StepFileRef = {
        path: step.metadata.fileRef.path.trim().replace(/\\/g, '/'),
      };
      if (
        typeof step.metadata.fileRef.startLine === 'number' &&
        Number.isFinite(step.metadata.fileRef.startLine) &&
        step.metadata.fileRef.startLine >= 1
      ) {
        ref.startLine = Math.round(step.metadata.fileRef.startLine);
      }
      if (
        typeof step.metadata.fileRef.endLine === 'number' &&
        Number.isFinite(step.metadata.fileRef.endLine) &&
        step.metadata.fileRef.endLine >= (ref.startLine ?? 1)
      ) {
        ref.endLine = Math.round(step.metadata.fileRef.endLine);
      }
      if (step.metadata.fileRef.symbol?.trim()) {
        ref.symbol = step.metadata.fileRef.symbol.trim();
      }
      metadata.fileRef = ref;
    }
    if (Object.keys(metadata).length > 0) {
      out.metadata = metadata;
    }
  }
  return out;
}

export function canonicalizeStepGuide(guide: StepGuideV1): StepGuideV1 {
  const out: StepGuideV1 = {
    schemaVersion: SCHEMA_VERSION,
    id: guide.id.trim() || slugifyId(guide.title, 'guide'),
    title: guide.title.trim() || 'Untitled Step Guide',
    createdAt: guide.createdAt,
    updatedAt: guide.updatedAt,
    theme: guide.theme,
    frameStyle: guide.frameStyle,
    defaultViewMode: guide.defaultViewMode,
    steps: guide.steps.map(canonicalizeStep),
  };
  if (guide.subtitle !== undefined && guide.subtitle.trim() !== '') {
    out.subtitle = guide.subtitle.trim();
  }
  if (guide.author !== undefined && guide.author.trim() !== '') {
    out.author = guide.author.trim();
  }
  if (guide.brand) {
    const brand: GuideBrand = {};
    if (guide.brand.accentColor?.trim()) brand.accentColor = guide.brand.accentColor.trim();
    if (guide.brand.logoSrc?.trim()) brand.logoSrc = guide.brand.logoSrc.trim();
    if (guide.brand.footerText?.trim()) brand.footerText = guide.brand.footerText.trim();
    if (guide.brand.hideAttribution) brand.hideAttribution = true;
    if (guide.brand.ctaLabel?.trim()) brand.ctaLabel = guide.brand.ctaLabel.trim();
    if (guide.brand.ctaUrl?.trim()) brand.ctaUrl = guide.brand.ctaUrl.trim();
    if (Object.keys(brand).length > 0) {
      out.brand = brand;
    }
  }
  return out;
}

export function serializeStepGuide(guide: StepGuideV1): string {
  return `${JSON.stringify(canonicalizeStepGuide(guide), null, 2)}\n`;
}
