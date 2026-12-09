import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  type AnnotationColor,
  type ArrowAnnotation,
  COORD_MAX,
  type FrameStyle,
  type HighlightAnnotation,
  type RedactionAnnotation,
  type StepAnnotation,
  type StepItem,
  type ZoomLoupeAnnotation,
  clampCoord,
  nextAnnotationId,
} from '../core/schema.js';
import {
  ANNOTATION_COLOR_PRESETS,
  annotationMarkerId,
  getContrastTextColor,
  isHexColor,
  resolveAnnotationColor,
} from '../core/themes.js';
import { sanitizeSvgMarkup } from '../core/validate.js';
import { readDiagramFile } from '../media/imageCodec.js';
import { StepWidgetsView } from '../viewer/StepWidgetsView.js';
import { HighlightedCode } from './HighlightedCode.js';
import { SafeMarkdownView } from './SafeMarkdownView.js';

export type EditorTool =
  | 'select'
  | 'hotspot'
  | 'highlight'
  | 'arrow'
  | 'callout'
  | 'zoomLoupe'
  | 'redaction';

export type StageZoomLevel = 'fit' | '100' | '150';

export interface StageCanvasProps {
  step: StepItem;
  stepNumber: number;
  frameStyle: FrameStyle;
  activeTool: EditorTool;
  activeColor: AnnotationColor;
  selectedAnnotationId: string | null;
  canCaptureTab?: boolean;
  onSelectAnnotation: (id: string | null) => void;
  onUpdateStep: (updater: (step: StepItem) => StepItem) => void;
  onUpdateStepTransient?: (updater: (step: StepItem) => StepItem) => void;
  onInteractionStart?: () => void;
  onInteractionEnd?: (didChange: boolean) => void;
  onTriggerUploadImage: () => void;
  onTriggerCaptureTab: () => void;
}

interface DragDraft {
  kind: 'highlight' | 'redaction' | 'arrow' | 'zoomLoupe';
  startX: number;
  startY: number;
  currX: number;
  currY: number;
}

type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se' | 'start' | 'end';

type ResizableAnnotation =
  | HighlightAnnotation
  | RedactionAnnotation
  | ZoomLoupeAnnotation
  | ArrowAnnotation;

type ActiveDrag =
  | {
      mode: 'create';
      pointerId: number;
      kind: 'highlight' | 'redaction' | 'arrow' | 'zoomLoupe';
      startX: number;
      startY: number;
      currX: number;
      currY: number;
    }
  | {
      mode: 'move';
      pointerId: number;
      annotationId: string;
      originX: number;
      originY: number;
      initialAnn: StepAnnotation;
      didMove: boolean;
    }
  | {
      mode: 'resize';
      pointerId: number;
      annotationId: string;
      handle: ResizeHandle;
      initialAnn: ResizableAnnotation;
      didMove: boolean;
    };

const MIN_BOX_PERMILLE = 80;
const MIN_ARROW_PERMILLE = 80;

function colorToken(color?: AnnotationColor): string {
  return resolveAnnotationColor(color);
}

function hotspotColorVars(color?: AnnotationColor): Record<string, string> {
  if (!color) return {};
  const resolved = resolveAnnotationColor(color);
  const contrast = isHexColor(color)
    ? getContrastTextColor(color)
    : color === 'accent'
      ? 'var(--sg-accent-contrast)'
      : color === 'green'
        ? 'var(--sg-green-contrast)'
        : '#ffffff';
  return {
    '--sg-hotspot': resolved,
    '--sg-hotspot-contrast': contrast,
  };
}

function pct(permille: number): string {
  return `${(permille / COORD_MAX) * 100}%`;
}

function calloutBannerLabel(tone: 'info' | 'tip' | 'warning'): string {
  if (tone === 'warning') return 'Warning';
  if (tone === 'tip') return 'Tip';
  return 'Note';
}

function renderStepHeaderAndProse(
  step: StepItem,
  stepNumber: number,
  extraControls?: JSX.Element | null
): JSX.Element {
  return (
    <>
      <div class="sg-step-head sg-step-head-editor">
        <div class="sg-step-head-left">
          <span class="sg-step-pill">Step {stepNumber}</span>
          <h2 class="sg-step-title">{step.title}</h2>
        </div>
        {extraControls}
      </div>
      {step.bodyMarkdown ? (
        <SafeMarkdownView markdown={step.bodyMarkdown} />
      ) : step.kind === 'note' ? (
        <p class="sg-muted-hint">
          Write your step instructions, checklists (- [ ] Item), or tables in the Details panel on the right.
        </p>
      ) : null}
      {step.callout ? (
        <div class={`sg-callout-box sg-callout-${step.callout.tone}`} role="note">
          <strong class="sg-callout-label">{calloutBannerLabel(step.callout.tone)}: </strong>
          <span>{step.callout.text}</span>
        </div>
      ) : null}
    </>
  );
}

function moveAnnotationByDelta(
  ann: StepAnnotation,
  dx: number,
  dy: number
): StepAnnotation {
  switch (ann.type) {
    case 'hotspot':
    case 'callout':
      return {
        ...ann,
        x: clampCoord(ann.x + dx),
        y: clampCoord(ann.y + dy),
      };
    case 'highlight':
    case 'redaction':
    case 'zoomLoupe': {
      const nextX = Math.max(0, Math.min(COORD_MAX - ann.w, Math.round(ann.x + dx)));
      const nextY = Math.max(0, Math.min(COORD_MAX - ann.h, Math.round(ann.y + dy)));
      return { ...ann, x: nextX, y: nextY };
    }
    case 'arrow': {
      const minDx = -Math.min(ann.x1, ann.x2);
      const maxDx = COORD_MAX - Math.max(ann.x1, ann.x2);
      const minDy = -Math.min(ann.y1, ann.y2);
      const maxDy = COORD_MAX - Math.max(ann.y1, ann.y2);
      const cDx = Math.max(minDx, Math.min(maxDx, dx));
      const cDy = Math.max(minDy, Math.min(maxDy, dy));
      return {
        ...ann,
        x1: Math.round(ann.x1 + cDx),
        y1: Math.round(ann.y1 + cDy),
        x2: Math.round(ann.x2 + cDx),
        y2: Math.round(ann.y2 + cDy),
      };
    }
  }
}

function resizeAnnotationToPoint(
  initial: ResizableAnnotation,
  handle: ResizeHandle,
  pt: { x: number; y: number }
): ResizableAnnotation {
  if (initial.type === 'arrow') {
    if (handle === 'start') {
      if (Math.hypot(initial.x2 - pt.x, initial.y2 - pt.y) < MIN_ARROW_PERMILLE) {
        return initial;
      }
      return { ...initial, x1: pt.x, y1: pt.y };
    }
    if (handle === 'end') {
      if (Math.hypot(pt.x - initial.x1, pt.y - initial.y1) < MIN_ARROW_PERMILLE) {
        return initial;
      }
      return { ...initial, x2: pt.x, y2: pt.y };
    }
    return initial;
  }

  let left = initial.x;
  let top = initial.y;
  let right = initial.x + initial.w;
  let bottom = initial.y + initial.h;

  if (handle === 'nw' || handle === 'sw') {
    left = Math.max(0, Math.min(pt.x, right - MIN_BOX_PERMILLE));
  }
  if (handle === 'ne' || handle === 'se') {
    right = Math.min(COORD_MAX, Math.max(pt.x, left + MIN_BOX_PERMILLE));
  }
  if (handle === 'nw' || handle === 'ne') {
    top = Math.max(0, Math.min(pt.y, bottom - MIN_BOX_PERMILLE));
  }
  if (handle === 'sw' || handle === 'se') {
    bottom = Math.min(COORD_MAX, Math.max(pt.y, top + MIN_BOX_PERMILLE));
  }

  return {
    ...initial,
    x: Math.round(left),
    y: Math.round(top),
    w: Math.round(right - left),
    h: Math.round(bottom - top),
  };
}

export function StageCanvas({
  step,
  stepNumber,
  frameStyle,
  activeTool,
  activeColor,
  selectedAnnotationId,
  canCaptureTab = true,
  onSelectAnnotation,
  onUpdateStep,
  onUpdateStepTransient,
  onInteractionStart,
  onInteractionEnd,
  onTriggerUploadImage,
  onTriggerCaptureTab,
}: StageCanvasProps): JSX.Element {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<ActiveDrag | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const diagramInputRef = useRef<HTMLInputElement | null>(null);
  const [dragDraft, setDragDraft] = useState<DragDraft | null>(null);
  const [stageZoom, setStageZoom] = useState<StageZoomLevel>('fit');
  const [inlineEdit, setInlineEdit] = useState<{ id: string; value: string } | null>(null);
  const [diagramUploadError, setDiagramUploadError] = useState<string | null>(null);

  useEffect(() => {
    setInlineEdit(null);
    setDiagramUploadError(null);
  }, [step.id]);

  useEffect(() => {
    if (inlineEdit && inlineInputRef.current) {
      inlineInputRef.current.focus();
      inlineInputRef.current.select();
    }
  }, [inlineEdit?.id]);

  const applyTransientUpdate = onUpdateStepTransient ?? onUpdateStep;

  const commitInlineEdit = () => {
    if (!inlineEdit) return;
    const { id, value } = inlineEdit;
    const trimmed = value.trim();
    onUpdateStep(prev => ({
      ...prev,
      annotations: prev.annotations.map(ann => {
        if (ann.id !== id) return ann;
        if (ann.type === 'callout') {
          return { ...ann, text: trimmed || ann.text };
        }
        if (ann.type === 'hotspot') {
          return { ...ann, label: trimmed };
        }
        return ann;
      }),
    }));
    setInlineEdit(null);
  };

  const clientToPermille = (clientX: number, clientY: number): { x: number; y: number } => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: clampCoord(((clientX - rect.left) / rect.width) * COORD_MAX),
      y: clampCoord(((clientY - rect.top) / rect.height) * COORD_MAX),
    };
  };

  const captureStagePointer = (pointerId: number) => {
    const el = stageRef.current;
    if (!el) return;
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // Ignore if pointerId is not active in synthetic environments
    }
  };

  const releaseStagePointer = (pointerId: number) => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (el.hasPointerCapture?.(pointerId)) {
        el.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore
    }
  };

  if (step.kind === 'note') {
    return (
      <div class="sg-stage-card-wrap">
        <article class="sg-tour-card sg-editor-preview-card">
          {renderStepHeaderAndProse(step, stepNumber)}
          <StepWidgetsView step={step} interactive={true} />
        </article>
      </div>
    );
  }

  if (step.kind === 'code') {
    return (
      <div class="sg-stage-card-wrap">
        <article class="sg-tour-card sg-editor-preview-card">
          {renderStepHeaderAndProse(step, stepNumber)}
          <div class="sg-stage-code">
            <div class="sg-code-header">
              <span class="sg-code-lang">{step.codeBlock?.language || 'bash'}</span>
              {step.codeBlock?.caption ? (
                <span class="sg-code-caption">{step.codeBlock.caption}</span>
              ) : null}
            </div>
            <pre class="sg-code-pre">
              <HighlightedCode
                code={step.codeBlock?.code || '# Edit command in the Inspector panel'}
                language={step.codeBlock?.language || 'bash'}
              />
            </pre>
          </div>
          <StepWidgetsView step={step} interactive={true} />
        </article>
      </div>
    );
  }

  if (step.kind === 'diagram') {
    const safeSvg = step.diagramSvg ? sanitizeSvgMarkup(step.diagramSvg).svg : '';
    const svgUri = safeSvg
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`
      : '';
    const handleDiagramUpload = async (file: File | undefined) => {
      if (!file) return;
      setDiagramUploadError(null);
      try {
        const res = await readDiagramFile(file);
        if (res.kind === 'svg') {
          onUpdateStep(prev => ({
            ...prev,
            kind: 'diagram',
            diagramSvg: res.diagramSvg,
          }));
        } else {
          onUpdateStep(prev => ({
            ...prev,
            kind: 'image',
            media: res.media,
            diagramSvg: undefined,
          }));
        }
      } catch (err) {
        setDiagramUploadError(
          err instanceof Error ? err.message : 'Failed to load diagram file.'
        );
      }
    };
    return (
      <div class="sg-stage-card-wrap">
        <article class="sg-tour-card sg-editor-preview-card">
          <input
            ref={diagramInputRef}
            type="file"
            accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp"
            class="visually-hidden"
            aria-label="Choose SVG diagram file"
            onChange={e => {
              const input = e.currentTarget as HTMLInputElement;
              const file = input.files?.[0];
              input.value = '';
              void handleDiagramUpload(file);
            }}
          />
          {renderStepHeaderAndProse(
            step,
            stepNumber,
            svgUri ? (
              <button
                type="button"
                class="sg-btn sg-btn-secondary sg-btn-xs"
                onClick={() => diagramInputRef.current?.click()}
              >
                Upload SVG File
              </button>
            ) : null
          )}
          {diagramUploadError ? (
            <p class="sg-widget-error" role="alert">
              {diagramUploadError}
            </p>
          ) : null}
          {svgUri ? (
            <div class={`sg-diagram-body sg-frame sg-frame-${frameStyle}`}>
              <img src={svgUri} alt={step.title} class="sg-diagram-img" />
            </div>
          ) : (
            <div
              class="sg-dropzone-empty"
              onDragOver={e => e.preventDefault()}
              onDrop={e => {
                e.preventDefault();
                e.stopPropagation();
                void handleDiagramUpload(e.dataTransfer?.files?.[0]);
              }}
            >
              <h3>Add a diagram graphic</h3>
              <p>
                Upload an SVG or image file below, drag and drop it here, or paste SVG code in the Details panel on the right.
              </p>
              <div class="sg-dropzone-actions">
                <button
                  type="button"
                  class="sg-btn sg-btn-primary"
                  onClick={() => diagramInputRef.current?.click()}
                >
                  Upload SVG File
                </button>
              </div>
            </div>
          )}
          <StepWidgetsView step={step} interactive={true} />
        </article>
      </div>
    );
  }

  if (!step.media) {
    return (
      <div class="sg-stage-card-wrap">
        <article class="sg-tour-card sg-editor-preview-card">
          {renderStepHeaderAndProse(step, stepNumber)}
          <div class="sg-dropzone-empty">
            <h3>Add a screenshot for Step {stepNumber}</h3>
            <p>
              Press <kbd>Ctrl+V</kbd> / <kbd>Cmd+V</kbd> to paste from your clipboard, drag and drop an image anywhere here, or pick a file below.
            </p>
            <div class="sg-dropzone-actions">
              <button type="button" class="sg-btn sg-btn-primary" onClick={onTriggerUploadImage}>
                Choose Image File
              </button>
              {canCaptureTab ? (
                <button type="button" class="sg-btn" onClick={onTriggerCaptureTab}>
                  Capture Browser Tab
                </button>
              ) : null}
            </div>
          </div>
          <StepWidgetsView step={step} interactive={true} />
        </article>
      </div>
    );
  }

  const startMoveDrag = (e: PointerEvent, ann: StepAnnotation) => {
    if (activeTool !== 'select' || inlineEdit?.id === ann.id) return;
    e.stopPropagation();
    onSelectAnnotation(ann.id);
    if (e.button !== 0) return;
    const pt = clientToPermille(e.clientX, e.clientY);
    onInteractionStart?.();
    captureStagePointer(e.pointerId);
    dragRef.current = {
      mode: 'move',
      pointerId: e.pointerId,
      annotationId: ann.id,
      originX: pt.x,
      originY: pt.y,
      initialAnn: ann,
      didMove: false,
    };
  };

  const startResizeDrag = (
    e: PointerEvent,
    ann: ResizableAnnotation,
    handle: ResizeHandle
  ) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    onSelectAnnotation(ann.id);
    onInteractionStart?.();
    captureStagePointer(e.pointerId);
    dragRef.current = {
      mode: 'resize',
      pointerId: e.pointerId,
      annotationId: ann.id,
      handle,
      initialAnn: ann,
      didMove: false,
    };
  };

  const handlePointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if (inlineEdit) {
      commitInlineEdit();
      return;
    }
    const pt = clientToPermille(e.clientX, e.clientY);

    if (activeTool === 'select') {
      onSelectAnnotation(null);
      return;
    }

    if (activeTool === 'hotspot') {
      const id = nextAnnotationId(step.annotations, 'hs');
      const newAnn: StepAnnotation = {
        id,
        type: 'hotspot',
        x: pt.x,
        y: pt.y,
        label: 'Click here',
        advanceOnClick: true,
      };
      onUpdateStep(prev => ({ ...prev, annotations: [...prev.annotations, newAnn] }));
      onSelectAnnotation(id);
      return;
    }

    if (activeTool === 'callout') {
      const id = nextAnnotationId(step.annotations, 'co');
      const newAnn: StepAnnotation = {
        id,
        type: 'callout',
        x: pt.x,
        y: pt.y,
        text: 'Add callout note',
      };
      onUpdateStep(prev => ({ ...prev, annotations: [...prev.annotations, newAnn] }));
      onSelectAnnotation(id);
      return;
    }

    if (
      activeTool === 'highlight' ||
      activeTool === 'redaction' ||
      activeTool === 'arrow' ||
      activeTool === 'zoomLoupe'
    ) {
      captureStagePointer(e.pointerId);
      dragRef.current = {
        mode: 'create',
        pointerId: e.pointerId,
        kind: activeTool,
        startX: pt.x,
        startY: pt.y,
        currX: pt.x,
        currY: pt.y,
      };
      setDragDraft({
        kind: activeTool,
        startX: pt.x,
        startY: pt.y,
        currX: pt.x,
        currY: pt.y,
      });
    }
  };

  const handlePointerMove = (e: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const pt = clientToPermille(e.clientX, e.clientY);

    if (drag.mode === 'create') {
      drag.currX = pt.x;
      drag.currY = pt.y;
      setDragDraft({
        kind: drag.kind,
        startX: drag.startX,
        startY: drag.startY,
        currX: pt.x,
        currY: pt.y,
      });
      return;
    }

    if (drag.mode === 'move') {
      const dx = pt.x - drag.originX;
      const dy = pt.y - drag.originY;
      if (dx === 0 && dy === 0) return;
      drag.didMove = true;
      const updated = moveAnnotationByDelta(drag.initialAnn, dx, dy);
      applyTransientUpdate(prev => ({
        ...prev,
        annotations: prev.annotations.map(ann =>
          ann.id === drag.annotationId ? updated : ann
        ),
      }));
      return;
    }

    if (drag.mode === 'resize') {
      const resized = resizeAnnotationToPoint(drag.initialAnn, drag.handle, pt);
      if (resized !== drag.initialAnn) {
        drag.didMove = true;
        applyTransientUpdate(prev => ({
          ...prev,
          annotations: prev.annotations.map(ann =>
            ann.id === drag.annotationId ? resized : ann
          ),
        }));
      }
    }
  };

  const finishDrag = (e?: PointerEvent, cancelled = false) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (e && drag.pointerId !== e.pointerId) return;

    dragRef.current = null;
    releaseStagePointer(drag.pointerId);

    if (drag.mode === 'move' || drag.mode === 'resize') {
      onInteractionEnd?.(drag.didMove);
      return;
    }

    setDragDraft(null);
    if (cancelled) return;

    const { kind, startX, startY, currX, currY } = drag;

    if (kind === 'arrow') {
      const dist = Math.hypot(currX - startX, currY - startY);
      if (dist < 120) return;
      const id = nextAnnotationId(step.annotations, 'ar');
      const newAnn: StepAnnotation = {
        id,
        type: 'arrow',
        x1: startX,
        y1: startY,
        x2: currX,
        y2: currY,
        color: activeColor,
      };
      onUpdateStep(prev => ({ ...prev, annotations: [...prev.annotations, newAnn] }));
      onSelectAnnotation(id);
      return;
    }

    const x = Math.min(startX, currX);
    const y = Math.min(startY, currY);
    const w = Math.abs(currX - startX);
    const h = Math.abs(currY - startY);
    if (w < MIN_BOX_PERMILLE || h < MIN_BOX_PERMILLE) return;

    if (kind === 'highlight') {
      const id = nextAnnotationId(step.annotations, 'hl');
      const newAnn: StepAnnotation = {
        id,
        type: 'highlight',
        x,
        y,
        w,
        h,
        color: activeColor,
      };
      onUpdateStep(prev => ({ ...prev, annotations: [...prev.annotations, newAnn] }));
      onSelectAnnotation(id);
    } else if (kind === 'zoomLoupe') {
      const id = nextAnnotationId(step.annotations, 'zl');
      const newAnn: StepAnnotation = {
        id,
        type: 'zoomLoupe',
        x,
        y,
        w,
        h,
        zoomFactor: 2,
      };
      onUpdateStep(prev => ({ ...prev, annotations: [...prev.annotations, newAnn] }));
      onSelectAnnotation(id);
    } else if (kind === 'redaction') {
      const id = nextAnnotationId(step.annotations, 'red');
      const newAnn: StepAnnotation = {
        id,
        type: 'redaction',
        x,
        y,
        w,
        h,
        mode: 'pixelate',
        strength: 7,
      };
      onUpdateStep(prev => ({
        ...prev,
        media: prev.media ? { ...prev.media, redactionsBaked: false } : undefined,
        annotations: [...prev.annotations, newAnn],
      }));
      onSelectAnnotation(id);
    }
  };

  const highlights = step.annotations.filter(a => a.type === 'highlight');
  const arrows = step.annotations.filter(a => a.type === 'arrow');
  const redactions = step.annotations.filter(a => a.type === 'redaction');
  const hotspots = step.annotations.filter(a => a.type === 'hotspot');
  const callouts = step.annotations.filter(a => a.type === 'callout');
  const zoomLoupes = step.annotations.filter(a => a.type === 'zoomLoupe');
  const arrowMarkerColors: AnnotationColor[] = Array.from(
    new Set<AnnotationColor>([
      ...ANNOTATION_COLOR_PRESETS,
      activeColor,
      ...arrows.map(a => a.color ?? 'accent'),
    ])
  );

  const mediaW = step.media.width;
  const mediaH = step.media.height;
  const minDim = Math.min(mediaW, mediaH);
  const sx = (v: number): number => (v / COORD_MAX) * mediaW;
  const sy = (v: number): number => (v / COORD_MAX) * mediaH;
  const hlStroke = Math.max(2, minDim * 0.0045);
  const arrowStroke = Math.max(2.5, minDim * 0.0055);
  const arrowHitStroke = Math.max(24, minDim * 0.024);
  const rectRx = Math.max(4, minDim * 0.009);
  const hatchSize = Math.max(10, minDim * 0.014);
  const handleR = Math.max(5, minDim * 0.011);
  const handleBox = handleR * 1.65;
  const handleStroke = Math.max(1.5, minDim * 0.003);
  const escapedBgSrc = step.media.src.replace(/["\\]/g, '\\$&');

  const stageCursorClass =
    activeTool === 'select'
      ? 'sg-editor-stage sg-cursor-default'
      : 'sg-editor-stage sg-cursor-crosshair sg-stage-drawing';

  const handleShapeKeyDown = (e: KeyboardEvent, id: string) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      onSelectAnnotation(id);
    }
  };

  const renderRectHandles = (
    ann: HighlightAnnotation | RedactionAnnotation | ZoomLoupeAnnotation,
    strokeColor: string
  ): JSX.Element => {
    const x1 = sx(ann.x);
    const y1 = sy(ann.y);
    const x2 = sx(ann.x + ann.w);
    const y2 = sy(ann.y + ann.h);
    const corners: ReadonlyArray<{
      handle: 'nw' | 'ne' | 'sw' | 'se';
      cx: number;
      cy: number;
      cursor: string;
      label: string;
    }> = [
      { handle: 'nw', cx: x1, cy: y1, cursor: 'nwse-resize', label: 'Resize top-left corner' },
      { handle: 'ne', cx: x2, cy: y1, cursor: 'nesw-resize', label: 'Resize top-right corner' },
      { handle: 'sw', cx: x1, cy: y2, cursor: 'nesw-resize', label: 'Resize bottom-left corner' },
      { handle: 'se', cx: x2, cy: y2, cursor: 'nwse-resize', label: 'Resize bottom-right corner' },
    ];
    return (
      <g>
        {corners.map(c => (
          <rect
            key={c.handle}
            x={c.cx - handleBox / 2}
            y={c.cy - handleBox / 2}
            width={handleBox}
            height={handleBox}
            rx={Math.max(2, handleBox * 0.22)}
            fill="#ffffff"
            stroke={strokeColor}
            stroke-width={handleStroke}
            style={{ cursor: c.cursor }}
            data-handle={c.handle}
            aria-label={c.label}
            onPointerDown={e => startResizeDrag(e, ann, c.handle)}
          />
        ))}
      </g>
    );
  };

  const zoomControls = (
    <div class="sg-stage-zoom-group" role="group" aria-label="Canvas zoom">
      {(['fit', '100', '150'] as const).map(level => (
        <button
          key={level}
          type="button"
          class={stageZoom === level ? 'sg-zoom-chip sg-zoom-chip-active' : 'sg-zoom-chip'}
          aria-pressed={stageZoom === level}
          onClick={() => setStageZoom(level)}
        >
          {level === 'fit' ? 'Fit' : `${level}%`}
        </button>
      ))}
    </div>
  );

  const zoomedStageStyle: JSX.CSSProperties | undefined =
    stageZoom === 'fit'
      ? undefined
      : {
          width: `${Math.round(mediaW * (stageZoom === '150' ? 1.5 : 1))}px`,
          maxWidth: 'none',
        };

  return (
    <div class="sg-stage-card-wrap">
      <article class="sg-tour-card sg-editor-preview-card">
        {renderStepHeaderAndProse(step, stepNumber, zoomControls)}

        <div class={stageZoom === 'fit' ? 'sg-stage-scroll-shell' : 'sg-stage-scroll-shell sg-stage-scroll-zoomed'}>
          <div class={`sg-frame sg-frame-${frameStyle}`} style={zoomedStageStyle}>
            {frameStyle === 'browser' || frameStyle === 'window' ? (
              <div class="sg-frame-chrome" aria-hidden="true">
                <div class="sg-frame-dots">
                  <span class="sg-dot sg-dot-red" />
                  <span class="sg-dot sg-dot-amber" />
                  <span class="sg-dot sg-dot-green" />
                </div>
                <div class={frameStyle === 'browser' ? 'sg-frame-url' : 'sg-frame-title'}>
                  {step.metadata?.url || step.title}
                </div>
              </div>
            ) : null}

            <div
              ref={stageRef}
              class={`sg-media-stage ${stageCursorClass}`}
              style={{ aspectRatio: `${mediaW} / ${mediaH}` }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={e => finishDrag(e, false)}
              onPointerCancel={e => finishDrag(e, true)}
              onLostPointerCapture={e => finishDrag(e, false)}
            >
              <img
                src={step.media.src}
                alt={step.media.alt}
                width={mediaW}
                height={mediaH}
                class="sg-stage-img"
                draggable={false}
              />

              <svg
                class="sg-overlay-svg sg-editor-overlay-svg"
                viewBox={`0 0 ${mediaW} ${mediaH}`}
              >
                <defs>
                  <pattern
                    id="sg-redact-hatch"
                    width={hatchSize}
                    height={hatchSize}
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                  >
                    <rect width={hatchSize} height={hatchSize} fill="#111827" fill-opacity="0.88" />
                    <line
                      x1="0"
                      y1="0"
                      x2="0"
                      y2={hatchSize}
                      stroke="#f59e0b"
                      stroke-width={Math.max(2, hatchSize * 0.2)}
                      stroke-opacity="0.48"
                    />
                  </pattern>
                  {arrowMarkerColors.map(c => (
                    <marker
                      key={annotationMarkerId(c)}
                      id={`sg-ed-arrow-${annotationMarkerId(c)}`}
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,1 L7,4 L0,7 Z" fill={colorToken(c)} />
                    </marker>
                  ))}
                </defs>

                {redactions.map(red => {
                  const isSelected = red.id === selectedAnnotationId;
                  const strokeColor = isSelected ? '#facc15' : '#f59e0b';
                  return (
                    <g key={red.id}>
                      <rect
                        x={sx(red.x)}
                        y={sy(red.y)}
                        width={sx(red.w)}
                        height={sy(red.h)}
                        rx={rectRx * 0.75}
                        fill="url(#sg-redact-hatch)"
                        stroke={strokeColor}
                        stroke-width={isSelected ? hlStroke * 1.45 : hlStroke * 0.85}
                        class={
                          activeTool === 'select'
                            ? 'sg-svg-interactive sg-svg-movable'
                            : 'sg-svg-interactive'
                        }
                        tabIndex={0}
                        role="button"
                        aria-label={`Redaction region (${red.mode})`}
                        onKeyDown={e => handleShapeKeyDown(e, red.id)}
                        onPointerDown={e => startMoveDrag(e, red)}
                      />
                      {isSelected ? renderRectHandles(red, strokeColor) : null}
                    </g>
                  );
                })}

                {highlights.map(hl => {
                  const isSelected = hl.id === selectedAnnotationId;
                  const strokeColor = colorToken(hl.color);
                  return (
                    <g key={hl.id}>
                      <rect
                        x={sx(hl.x)}
                        y={sy(hl.y)}
                        width={sx(hl.w)}
                        height={sy(hl.h)}
                        rx={rectRx}
                        fill="none"
                        stroke="rgba(255,255,255,0.78)"
                        stroke-width={isSelected ? hlStroke * 2.15 : hlStroke * 1.75}
                        pointer-events="none"
                      />
                      <rect
                        x={sx(hl.x)}
                        y={sy(hl.y)}
                        width={sx(hl.w)}
                        height={sy(hl.h)}
                        rx={rectRx}
                        fill={strokeColor}
                        fill-opacity={isSelected ? '0.22' : '0.12'}
                        stroke={strokeColor}
                        stroke-width={isSelected ? hlStroke * 1.45 : hlStroke}
                        class={
                          activeTool === 'select'
                            ? 'sg-svg-interactive sg-svg-movable'
                            : 'sg-svg-interactive'
                        }
                        tabIndex={0}
                        role="button"
                        aria-label={`Highlight annotation (${hl.color ?? 'accent'})`}
                        onKeyDown={e => handleShapeKeyDown(e, hl.id)}
                        onPointerDown={e => startMoveDrag(e, hl)}
                      />
                      {isSelected ? renderRectHandles(hl, strokeColor) : null}
                    </g>
                  );
                })}

                {arrows.map(ar => {
                  const colorKey = ar.color ?? 'accent';
                  const isSelected = ar.id === selectedAnnotationId;
                  const strokeColor = colorToken(colorKey);
                  const x1 = sx(ar.x1);
                  const y1 = sy(ar.y1);
                  const x2 = sx(ar.x2);
                  const y2 = sy(ar.y2);
                  return (
                    <g
                      key={ar.id}
                      class={
                        activeTool === 'select'
                          ? 'sg-svg-interactive sg-svg-movable'
                          : 'sg-svg-interactive'
                      }
                      tabIndex={0}
                      role="button"
                      aria-label={`Arrow annotation (${colorKey})`}
                      onKeyDown={e => handleShapeKeyDown(e, ar.id)}
                      onPointerDown={e => startMoveDrag(e, ar)}
                    >
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke="transparent"
                        stroke-width={arrowHitStroke}
                        stroke-linecap="round"
                      />
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke="rgba(255,255,255,0.72)"
                        stroke-width={isSelected ? arrowStroke * 2.1 : arrowStroke * 1.75}
                        stroke-linecap="round"
                        pointer-events="none"
                      />
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={strokeColor}
                        stroke-width={isSelected ? arrowStroke * 1.38 : arrowStroke}
                        stroke-linecap="round"
                        marker-end={`url(#sg-ed-arrow-${annotationMarkerId(colorKey)})`}
                      />
                      {isSelected ? (
                        <>
                          <circle
                            cx={x1}
                            cy={y1}
                            r={handleR}
                            fill="#ffffff"
                            stroke={strokeColor}
                            stroke-width={handleStroke}
                            style={{ cursor: 'move' }}
                            data-handle="start"
                            aria-label="Move arrow start"
                            onPointerDown={e => startResizeDrag(e, ar, 'start')}
                          />
                          <circle
                            cx={x2}
                            cy={y2}
                            r={handleR}
                            fill="#ffffff"
                            stroke={strokeColor}
                            stroke-width={handleStroke}
                            style={{ cursor: 'move' }}
                            data-handle="end"
                            aria-label="Move arrow tip"
                            onPointerDown={e => startResizeDrag(e, ar, 'end')}
                          />
                        </>
                      ) : null}
                    </g>
                  );
                })}

                {/* Resize handles for selected Zoom Loupe */}
                {zoomLoupes
                  .filter(zl => zl.id === selectedAnnotationId)
                  .map(zl => (
                    <g key={`zl-handles-${zl.id}`}>
                      {renderRectHandles(zl, 'var(--sg-accent)')}
                    </g>
                  ))}

                {/* Live drag draft preview */}
                {dragDraft && dragDraft.kind === 'arrow' ? (
                  <line
                    x1={sx(dragDraft.startX)}
                    y1={sy(dragDraft.startY)}
                    x2={sx(dragDraft.currX)}
                    y2={sy(dragDraft.currY)}
                    stroke={colorToken(activeColor)}
                    stroke-width={arrowStroke}
                    stroke-dasharray={`${arrowStroke * 2.2} ${arrowStroke * 1.4}`}
                    marker-end={`url(#sg-ed-arrow-${annotationMarkerId(activeColor)})`}
                  />
                ) : null}

                {dragDraft &&
                (dragDraft.kind === 'highlight' ||
                  dragDraft.kind === 'redaction' ||
                  dragDraft.kind === 'zoomLoupe') ? (
                  <rect
                    x={sx(Math.min(dragDraft.startX, dragDraft.currX))}
                    y={sy(Math.min(dragDraft.startY, dragDraft.currY))}
                    width={sx(Math.abs(dragDraft.currX - dragDraft.startX))}
                    height={sy(Math.abs(dragDraft.currY - dragDraft.startY))}
                    rx={rectRx * 0.8}
                    fill={
                      dragDraft.kind === 'redaction'
                        ? '#111827'
                        : dragDraft.kind === 'zoomLoupe'
                          ? 'var(--sg-accent)'
                          : colorToken(activeColor)
                    }
                    fill-opacity={dragDraft.kind === 'redaction' ? '0.72' : '0.16'}
                    stroke={
                      dragDraft.kind === 'redaction'
                        ? '#f59e0b'
                        : dragDraft.kind === 'zoomLoupe'
                          ? 'var(--sg-accent)'
                          : colorToken(activeColor)
                    }
                    stroke-width={hlStroke}
                    stroke-dasharray={`${hlStroke * 2.6} ${hlStroke * 1.5}`}
                  />
                ) : null}
              </svg>

              {/* Zoom loupe magnified insets */}
              {zoomLoupes.map(zl => {
                const safeW = Math.max(1, zl.w);
                const safeH = Math.max(1, zl.h);
                const zoom = Math.max(1.1, zl.zoomFactor);
                const scaleX = (zoom * COORD_MAX) / safeW;
                const scaleY = (zoom * COORD_MAX) / safeH;
                const cx = (zl.x + safeW / 2) / COORD_MAX;
                const cy = (zl.y + safeH / 2) / COORD_MAX;
                const posX =
                  scaleX > 1
                    ? Math.max(0, Math.min(100, ((cx * scaleX - 0.5) / (scaleX - 1)) * 100))
                    : 50;
                const posY =
                  scaleY > 1
                    ? Math.max(0, Math.min(100, ((cy * scaleY - 0.5) / (scaleY - 1)) * 100))
                    : 50;
                const isSelected = zl.id === selectedAnnotationId;
                return (
                  <div
                    key={zl.id}
                    class={
                      isSelected
                        ? 'sg-zoom-loupe sg-zoom-loupe-editable sg-ann-selected'
                        : 'sg-zoom-loupe sg-zoom-loupe-editable'
                    }
                    style={{
                      left: pct(zl.x),
                      top: pct(zl.y),
                      width: pct(zl.w),
                      height: pct(zl.h),
                      backgroundImage: `url("${escapedBgSrc}")`,
                      backgroundSize: `${scaleX * 100}% ${scaleY * 100}%`,
                      backgroundPosition: `${posX}% ${posY}%`,
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={`Zoom loupe (${zl.zoomFactor}x)`}
                    onKeyDown={e => handleShapeKeyDown(e, zl.id)}
                    onPointerDown={e => startMoveDrag(e, zl)}
                  >
                    <span class="sg-zoom-badge">{zl.zoomFactor}x</span>
                    {isSelected ? (
                      <>
                        {(['nw', 'ne', 'sw', 'se'] as const).map(corner => (
                          <span
                            key={corner}
                            class={`sg-loupe-handle sg-loupe-handle-${corner}`}
                            data-handle={corner}
                            aria-label={`Resize zoom loupe ${corner}`}
                            onPointerDown={e => startResizeDrag(e, zl, corner)}
                          />
                        ))}
                      </>
                    ) : null}
                  </div>
                );
              })}

              {callouts.map(co => {
                const isSelected = co.id === selectedAnnotationId;
                const isInlineEditing = inlineEdit?.id === co.id;
                const coClass = [
                  'sg-callout-badge',
                  'sg-callout-editable',
                  co.x < 1800 ? 'sg-callout-left' : co.x > 8200 ? 'sg-callout-right' : '',
                  co.y < 1400 ? 'sg-callout-top' : co.y > 8600 ? 'sg-callout-bottom' : '',
                  isSelected ? 'sg-ann-selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                if (isInlineEditing) {
                  return (
                    <div
                      key={co.id}
                      class={`${coClass} sg-inline-edit-wrap`}
                      style={{ left: pct(co.x), top: pct(co.y) }}
                      onPointerDown={e => e.stopPropagation()}
                    >
                      <input
                        ref={inlineInputRef}
                        type="text"
                        class="sg-inline-canvas-input"
                        aria-label="Edit callout text"
                        value={inlineEdit.value}
                        onInput={e =>
                          setInlineEdit({
                            id: co.id,
                            value: (e.currentTarget as HTMLInputElement).value,
                          })
                        }
                        onBlur={commitInlineEdit}
                        onKeyDown={e => {
                          if (e.isComposing || e.keyCode === 229) return;
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitInlineEdit();
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setInlineEdit(null);
                          }
                        }}
                      />
                    </div>
                  );
                }
                return (
                  <button
                    key={co.id}
                    type="button"
                    class={coClass}
                    style={{
                      left: pct(co.x),
                      top: pct(co.y),
                      ...(co.color ? { borderColor: colorToken(co.color) } : {}),
                    }}
                    title="Drag to move, double-click to edit text"
                    onPointerDown={e => startMoveDrag(e, co)}
                    onDblClick={e => {
                      e.stopPropagation();
                      onSelectAnnotation(co.id);
                      setInlineEdit({ id: co.id, value: co.text });
                    }}
                  >
                    {co.text}
                  </button>
                );
              })}

              {hotspots.map(hs => {
                const isSelected = hs.id === selectedAnnotationId;
                const isInlineEditing = inlineEdit?.id === hs.id;
                const nearTop = hs.y < 1600;
                const nearRight = hs.x > 7400;
                const nearLeft = hs.x < 2200;
                const tipClass = [
                  'sg-hotspot-tip',
                  nearTop ? 'sg-tip-below' : 'sg-tip-above',
                  nearRight ? 'sg-tip-right' : nearLeft ? 'sg-tip-left' : 'sg-tip-center',
                ].join(' ');
                return (
                  <div
                    key={hs.id}
                    class="sg-hotspot-anchor"
                    style={{
                      left: pct(hs.x),
                      top: pct(hs.y),
                      ...hotspotColorVars(hs.color),
                    }}
                  >
                    <button
                      type="button"
                      class={isSelected ? 'sg-hotspot-btn sg-ann-selected' : 'sg-hotspot-btn'}
                      aria-label={`Hotspot ${hs.stepBadge || stepNumber}: ${hs.label || 'Click target'}`}
                      title="Drag to move, double-click to edit tooltip label"
                      onPointerDown={e => startMoveDrag(e, hs)}
                      onDblClick={e => {
                        e.stopPropagation();
                        onSelectAnnotation(hs.id);
                        setInlineEdit({ id: hs.id, value: hs.label ?? '' });
                      }}
                    >
                      <span class="sg-hotspot-core">{hs.stepBadge || stepNumber}</span>
                    </button>
                    {isInlineEditing ? (
                      <div
                        class={`${tipClass} sg-hotspot-tip-edit`}
                        onPointerDown={e => e.stopPropagation()}
                      >
                        <input
                          ref={inlineInputRef}
                          type="text"
                          class="sg-inline-canvas-input sg-inline-canvas-input-dark"
                          aria-label="Edit hotspot label"
                          value={inlineEdit.value}
                          placeholder="Hotspot tooltip..."
                          onInput={e =>
                            setInlineEdit({
                              id: hs.id,
                              value: (e.currentTarget as HTMLInputElement).value,
                            })
                          }
                          onBlur={commitInlineEdit}
                          onKeyDown={e => {
                            if (e.isComposing || e.keyCode === 229) return;
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitInlineEdit();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setInlineEdit(null);
                            }
                          }}
                        />
                      </div>
                    ) : hs.label ? (
                      <span
                        class={`${tipClass} sg-hotspot-tip-editable`}
                        onDblClick={e => {
                          e.stopPropagation();
                          onSelectAnnotation(hs.id);
                          setInlineEdit({ id: hs.id, value: hs.label ?? '' });
                        }}
                      >
                        {hs.label}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <StepWidgetsView step={step} interactive={true} />
      </article>
    </div>
  );
}
