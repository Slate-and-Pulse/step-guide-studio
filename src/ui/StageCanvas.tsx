import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  type AnnotationColor,
  type ArrowAnnotation,
  type CalloutTone,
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
import { InlineStepWidgetsEditor } from './InlineStepWidgetsEditor.js';
import { MarkdownFieldEditor } from './MarkdownFieldEditor.js';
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
  onUpdateStepDebounced?: (updater: (step: StepItem) => StepItem) => void;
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

const CODE_LANGUAGES = [
  'bash',
  'sh',
  'powershell',
  'json',
  'yaml',
  'typescript',
  'javascript',
  'python',
  'sql',
  'diff',
  'html',
  'css',
];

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
  onUpdateStepDebounced,
  onUpdateStepTransient,
  onInteractionStart,
  onInteractionEnd,
  onTriggerUploadImage,
  onTriggerCaptureTab,
}: StageCanvasProps): JSX.Element {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const frameShellRef = useRef<HTMLDivElement | null>(null);
  const frameResizeRef = useRef<{
    pointerId: number;
    didChange: boolean;
  } | null>(null);
  const dragRef = useRef<ActiveDrag | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const diagramInputRef = useRef<HTMLInputElement | null>(null);
  const mdEditorWrapRef = useRef<HTMLDivElement | null>(null);
  const calloutInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [dragDraft, setDragDraft] = useState<DragDraft | null>(null);
  const [stageZoom, setStageZoom] = useState<StageZoomLevel>('fit');
  const [inlineEdit, setInlineEdit] = useState<{ id: string; value: string } | null>(null);
  const [editingProse, setEditingProse] = useState<boolean>(false);
  const [focusCalloutPending, setFocusCalloutPending] = useState<boolean>(false);
  const [diagramUploadError, setDiagramUploadError] = useState<string | null>(null);

  const updateStepTyping = onUpdateStepDebounced ?? onUpdateStep;
  const applyTransientUpdate = onUpdateStepTransient ?? onUpdateStep;

  useEffect(() => {
    setInlineEdit(null);
    setEditingProse(false);
    setDiagramUploadError(null);
  }, [step.id]);

  useLayoutEffect(() => {
    if (!focusCalloutPending) return;
    if (calloutInputRef.current) {
      calloutInputRef.current.focus();
      calloutInputRef.current.select();
      setFocusCalloutPending(false);
    }
  }, [focusCalloutPending, step.callout]);

  useEffect(() => {
    if (!editingProse) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const target = e.target as Node | null;
      if (target && mdEditorWrapRef.current && !mdEditorWrapRef.current.contains(target)) {
        setEditingProse(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDownOutside);
    return () => document.removeEventListener('pointerdown', onPointerDownOutside);
  }, [editingProse]);

  useEffect(() => {
    if (inlineEdit && inlineInputRef.current) {
      inlineInputRef.current.focus();
      inlineInputRef.current.select();
    }
  }, [inlineEdit?.id]);

  const handleAddCallout = () => {
    onUpdateStep(prev => ({
      ...prev,
      callout: prev.callout ?? {
        tone: 'tip',
        text: 'Important detail for this step.',
      },
    }));
    setFocusCalloutPending(true);
  };

  const renderStepHeaderAndProse = (extraControls?: JSX.Element | null): JSX.Element => (
    <>
      <div class="sg-step-head sg-step-head-editor">
        <div class="sg-step-head-left">
          <span class="sg-step-pill">Step {stepNumber}</span>
          <input
            type="text"
            class="sg-stage-title-input"
            aria-label="Step title"
            value={step.title}
            placeholder="Step title..."
            onInput={e => {
              const title = (e.currentTarget as HTMLInputElement).value;
              updateStepTyping(prev => ({ ...prev, title }));
            }}
            onKeyDown={e => {
              if (e.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter') {
                e.preventDefault();
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
          />
        </div>
        {extraControls}
      </div>

      {editingProse ? (
        <div ref={mdEditorWrapRef} class="sg-stage-md-wrap">
          <MarkdownFieldEditor
            label="Step instructions"
            hideLabel={true}
            autoFocus={true}
            className="sg-stage-md-editor"
            value={step.bodyMarkdown ?? ''}
            placeholder="Write step instructions. Supports **bold**, lists, tables, and - [ ] checklists."
            rows={4}
            onDone={() => setEditingProse(false)}
            onChange={bodyMarkdown => updateStepTyping(prev => ({ ...prev, bodyMarkdown }))}
          />
        </div>
      ) : step.bodyMarkdown?.trim() ? (
        <div
          class="sg-stage-prose-view"
          onClick={e => {
            const target = e.target as HTMLElement | null;
            if (target?.closest('a, button, input, textarea, select')) return;
            setEditingProse(true);
          }}
        >
          <SafeMarkdownView markdown={step.bodyMarkdown} />
          <button
            type="button"
            class="sg-btn sg-btn-ghost sg-btn-xs sg-stage-prose-edit-btn"
            aria-label="Edit step instructions"
            onClick={e => {
              e.stopPropagation();
              setEditingProse(true);
            }}
          >
            Edit text
          </button>
        </div>
      ) : (
        <button
          type="button"
          class="sg-stage-prose-placeholder"
          aria-label="Edit step instructions"
          onClick={() => setEditingProse(true)}
        >
          Add step instructions (Markdown, lists, tables, and checklists supported)...
        </button>
      )}

      {step.callout ? (
        <div
          class={`sg-callout-box sg-callout-${step.callout.tone} sg-callout-stage-edit`}
          role="note"
          data-testid="stage-callout-editor"
        >
          <select
            class="sg-callout-tone-select"
            aria-label="Callout tone"
            value={step.callout.tone}
            onChange={e => {
              const tone = (e.currentTarget as HTMLSelectElement).value as CalloutTone;
              onUpdateStep(prev =>
                prev.callout ? { ...prev, callout: { ...prev.callout, tone } } : prev
              );
            }}
          >
            <option value="info">Note</option>
            <option value="tip">Tip</option>
            <option value="warning">Warning</option>
          </select>
          <textarea
            ref={calloutInputRef}
            class="sg-callout-inline-input"
            aria-label="Callout text"
            rows={1}
            value={step.callout.text}
            placeholder="Write callout note..."
            onInput={e => {
              const text = (e.currentTarget as HTMLTextAreaElement).value;
              updateStepTyping(prev =>
                prev.callout ? { ...prev, callout: { ...prev.callout, text } } : prev
              );
            }}
            onKeyDown={e => {
              if (e.isComposing || e.keyCode === 229) return;
              if (e.key === 'Escape') {
                e.preventDefault();
                (e.currentTarget as HTMLTextAreaElement).blur();
              }
            }}
          />
          <button
            type="button"
            class="sg-icon-btn sg-icon-btn-danger sg-callout-remove-btn"
            aria-label="Remove callout banner"
            title="Remove callout banner"
            onClick={() => onUpdateStep(prev => ({ ...prev, callout: undefined }))}
          >
            ×
          </button>
        </div>
      ) : null}
    </>
  );

  const renderInlineWidgetsAndChoices = (): JSX.Element => (
    <>
      <InlineStepWidgetsEditor
        step={step}
        onUpdateStep={onUpdateStep}
        onUpdateStepTyping={updateStepTyping}
        onAddCallout={handleAddCallout}
      />
      {step.choices && step.choices.length > 0 ? (
        <div class="sg-stage-choices-preview" aria-label="Branching choices preview">
          <span class="sg-stage-choices-label">Branching choices (active in Preview):</span>
          <div class="sg-choice-row">
            {step.choices.map(ch => (
              <span key={ch.id} class="sg-choice-btn sg-choice-btn-preview">
                {ch.label} →
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );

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
          {renderStepHeaderAndProse()}
          {renderInlineWidgetsAndChoices()}
        </article>
      </div>
    );
  }

  if (step.kind === 'code') {
    const langListId = `sg-code-langs-${step.id}`;
    return (
      <div class="sg-stage-card-wrap">
        <article class="sg-tour-card sg-editor-preview-card">
          {renderStepHeaderAndProse()}
          <div class="sg-stage-code sg-stage-code-editable">
            <div class="sg-code-header sg-code-header-edit">
              <input
                type="text"
                list={langListId}
                class="sg-code-lang-input"
                aria-label="Code language"
                value={step.codeBlock?.language ?? 'bash'}
                placeholder="bash"
                onInput={e => {
                  const language = (e.currentTarget as HTMLInputElement).value;
                  updateStepTyping(prev => ({
                    ...prev,
                    codeBlock: {
                      language,
                      code: prev.codeBlock?.code ?? '',
                      caption: prev.codeBlock?.caption,
                    },
                  }));
                }}
              />
              <datalist id={langListId}>
                {CODE_LANGUAGES.map(lang => (
                  <option key={lang} value={lang} />
                ))}
              </datalist>
              <input
                type="text"
                class="sg-code-caption-input"
                aria-label="Code caption"
                value={step.codeBlock?.caption ?? ''}
                placeholder="Optional caption..."
                onInput={e => {
                  const caption = (e.currentTarget as HTMLInputElement).value;
                  updateStepTyping(prev => ({
                    ...prev,
                    codeBlock: {
                      language: prev.codeBlock?.language ?? 'bash',
                      code: prev.codeBlock?.code ?? '',
                      caption,
                    },
                  }));
                }}
              />
            </div>
            <textarea
              class="sg-code-stage-textarea"
              aria-label="Code snippet"
              spellcheck={false}
              rows={5}
              value={step.codeBlock?.code ?? ''}
              placeholder="# Type or paste commands or code here..."
              onInput={e => {
                const code = (e.currentTarget as HTMLTextAreaElement).value;
                updateStepTyping(prev => ({
                  ...prev,
                  codeBlock: {
                    language: prev.codeBlock?.language ?? 'bash',
                    code,
                    caption: prev.codeBlock?.caption,
                  },
                }));
              }}
            />
          </div>
          {renderInlineWidgetsAndChoices()}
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
                Upload an SVG or image file below, drag and drop it here, or paste SVG code in the Inspector panel on the right.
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
          {renderInlineWidgetsAndChoices()}
        </article>
      </div>
    );
  }

  if (!step.media) {
    return (
      <div class="sg-stage-card-wrap">
        <article class="sg-tour-card sg-editor-preview-card">
          {renderStepHeaderAndProse()}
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
          {renderInlineWidgetsAndChoices()}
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

  const currentDisplayScale =
    typeof step.media.displayScale === 'number' &&
    step.media.displayScale >= 25 &&
    step.media.displayScale < 100
      ? Math.round(step.media.displayScale)
      : 100;

  const setMediaDisplayScale = (nextScale: number, transient = false) => {
    const clamped = Math.max(25, Math.min(100, Math.round(nextScale)));
    const apply = transient ? applyTransientUpdate : onUpdateStep;
    apply(prev => {
      if (!prev.media) return prev;
      const nextMedia = { ...prev.media };
      if (clamped >= 100) delete nextMedia.displayScale;
      else nextMedia.displayScale = clamped;
      return { ...prev, media: nextMedia };
    });
  };

  const sizeOptions = Array.from(new Set([100, 80, 60, 40, currentDisplayScale])).sort(
    (a, b) => b - a
  );

  const zoomControls = (
    <div class="sg-stage-head-controls">
      <select
        class="sg-stage-size-select"
        aria-label="Image display size"
        title="Control image display width in guide and exports"
        value={String(currentDisplayScale)}
        onChange={e => {
          const val = Number((e.currentTarget as HTMLSelectElement).value);
          if (Number.isFinite(val)) {
            setStageZoom('fit');
            setMediaDisplayScale(val, false);
          }
        }}
      >
        {sizeOptions.map(pctVal => (
          <option key={pctVal} value={String(pctVal)}>
            {pctVal === 100 ? 'Size: Full' : `Size: ${pctVal}%`}
          </option>
        ))}
      </select>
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
    </div>
  );

  const isScaledInFit = stageZoom === 'fit' && currentDisplayScale < 100;
  const zoomedStageStyle: JSX.CSSProperties | undefined =
    stageZoom === 'fit'
      ? isScaledInFit
        ? {
            width: `${currentDisplayScale}%`,
            maxWidth: `${currentDisplayScale}%`,
            marginInline: 'auto',
          }
        : undefined
      : {
          width: `${Math.round(mediaW * (stageZoom === '150' ? 1.5 : 1))}px`,
          maxWidth: 'none',
        };

  const handleFrameResizePointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || stageZoom !== 'fit') return;
    e.stopPropagation();
    const handleEl = e.currentTarget as HTMLElement;
    try {
      handleEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer environments
    }
    onInteractionStart?.();
    frameResizeRef.current = { pointerId: e.pointerId, didChange: false };
  };

  const handleFrameResizePointerMove = (e: PointerEvent) => {
    const active = frameResizeRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    const shell = frameShellRef.current;
    if (!shell) return;
    const rect = shell.getBoundingClientRect();
    if (rect.width <= 0) return;
    const centerX = rect.left + rect.width / 2;
    const targetPct = Math.round(((Math.max(0, e.clientX - centerX) * 2) / rect.width) * 100);
    const clamped = Math.max(25, Math.min(100, targetPct));
    if (clamped !== currentDisplayScale) {
      active.didChange = true;
      setMediaDisplayScale(clamped, true);
    }
  };

  const finishFrameResize = (e: PointerEvent) => {
    const active = frameResizeRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    frameResizeRef.current = null;
    const handleEl = e.currentTarget as HTMLElement;
    try {
      if (handleEl.hasPointerCapture?.(e.pointerId)) {
        handleEl.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    onInteractionEnd?.(active.didChange);
  };

  return (
    <div class="sg-stage-card-wrap">
      <article class="sg-tour-card sg-editor-preview-card">
        {renderStepHeaderAndProse(zoomControls)}

        <div
          ref={frameShellRef}
          class={
            stageZoom === 'fit'
              ? 'sg-stage-scroll-shell'
              : 'sg-stage-scroll-shell sg-stage-scroll-zoomed'
          }
        >
          <div
            class={`sg-frame sg-frame-${frameStyle}${isScaledInFit ? ' sg-frame-scaled' : ''} sg-editor-frame-resizable`}
            style={zoomedStageStyle}
          >
            {stageZoom === 'fit' ? (
              <div
                role="slider"
                tabIndex={0}
                class="sg-frame-resize-handle"
                aria-label="Drag to resize image display width"
                aria-valuemin={25}
                aria-valuemax={100}
                aria-valuenow={currentDisplayScale}
                title={`Drag to resize image width (${currentDisplayScale}%)`}
                onPointerDown={handleFrameResizePointerDown}
                onPointerMove={handleFrameResizePointerMove}
                onPointerUp={finishFrameResize}
                onPointerCancel={finishFrameResize}
                onKeyDown={e => {
                  if (e.isComposing || e.keyCode === 229) return;
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    setMediaDisplayScale(currentDisplayScale - 5, false);
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    setMediaDisplayScale(currentDisplayScale + 5, false);
                  }
                }}
              />
            ) : null}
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
        {renderInlineWidgetsAndChoices()}
      </article>
    </div>
  );
}
