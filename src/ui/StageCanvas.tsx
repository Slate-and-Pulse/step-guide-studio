import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import {
  type AnnotationColor,
  COORD_MAX,
  type FrameStyle,
  type StepAnnotation,
  type StepItem,
  clampCoord,
  nextAnnotationId,
} from '../core/schema.js';
import { sanitizeSvgMarkup } from '../core/validate.js';
import { SafeMarkdownView } from './SafeMarkdownView.js';

export type EditorTool =
  | 'select'
  | 'hotspot'
  | 'highlight'
  | 'arrow'
  | 'callout'
  | 'redaction';

export interface StageCanvasProps {
  step: StepItem;
  stepNumber: number;
  frameStyle: FrameStyle;
  activeTool: EditorTool;
  activeColor: AnnotationColor;
  selectedAnnotationId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onUpdateStep: (updater: (step: StepItem) => StepItem) => void;
  onTriggerUploadImage: () => void;
  onTriggerCaptureTab: () => void;
}

interface DragDraft {
  kind: 'highlight' | 'redaction' | 'arrow';
  startX: number;
  startY: number;
  currX: number;
  currY: number;
}

interface MoveDraft {
  annotationId: string;
  startX: number;
  startY: number;
}

function colorToken(color?: AnnotationColor): string {
  switch (color) {
    case 'amber':
      return 'var(--sg-amber)';
    case 'green':
      return 'var(--sg-green)';
    case 'red':
      return 'var(--sg-red)';
    case 'accent':
    default:
      return 'var(--sg-accent)';
  }
}

function pct(permille: number): string {
  return `${(permille / COORD_MAX) * 100}%`;
}

export function StageCanvas({
  step,
  stepNumber,
  frameStyle,
  activeTool,
  activeColor,
  selectedAnnotationId,
  onSelectAnnotation,
  onUpdateStep,
  onTriggerUploadImage,
  onTriggerCaptureTab,
}: StageCanvasProps): JSX.Element {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [dragDraft, setDragDraft] = useState<DragDraft | null>(null);
  const [moveDraft, setMoveDraft] = useState<MoveDraft | null>(null);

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

  if (step.kind === 'note') {
    return (
      <div class="sg-stage-card-wrap">
        <article class="sg-tour-card sg-editor-preview-card">
          <div class="sg-step-head">
            <span class="sg-step-pill">Step {stepNumber}</span>
            <h2 class="sg-step-title">{step.title}</h2>
          </div>
          {step.bodyMarkdown ? (
            <SafeMarkdownView markdown={step.bodyMarkdown} />
          ) : (
            <p class="sg-muted-hint">
              Add notes, checklists (- [ ] Item), or prerequisites in the Inspector panel on the right.
            </p>
          )}
          {step.callout ? (
            <div class={`sg-callout-box sg-callout-${step.callout.tone}`}>
              <strong>{step.callout.tone.toUpperCase()}: </strong>
              {step.callout.text}
            </div>
          ) : null}
        </article>
      </div>
    );
  }

  if (step.kind === 'code') {
    return (
      <div class="sg-stage-card-wrap">
        <article class="sg-tour-card sg-editor-preview-card">
          <div class="sg-step-head">
            <span class="sg-step-pill">Step {stepNumber}</span>
            <h2 class="sg-step-title">{step.title}</h2>
          </div>
          {step.bodyMarkdown ? <SafeMarkdownView markdown={step.bodyMarkdown} /> : null}
          <div class="sg-stage-code">
            <div class="sg-code-header">
              <span class="sg-code-lang">{step.codeBlock?.language || 'bash'}</span>
              {step.codeBlock?.caption ? (
                <span class="sg-code-caption">{step.codeBlock.caption}</span>
              ) : null}
            </div>
            <pre class="sg-code-pre">
              <code>{step.codeBlock?.code || '# Edit command in the Inspector panel'}</code>
            </pre>
          </div>
        </article>
      </div>
    );
  }

  if (step.kind === 'diagram') {
    const safeSvg = step.diagramSvg ? sanitizeSvgMarkup(step.diagramSvg).svg : '';
    const svgUri = safeSvg
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`
      : '';
    return (
      <div class="sg-stage-card-wrap">
        <article class="sg-tour-card sg-editor-preview-card">
          <div class="sg-step-head">
            <span class="sg-step-pill">Step {stepNumber}</span>
            <h2 class="sg-step-title">{step.title}</h2>
          </div>
          {step.bodyMarkdown ? <SafeMarkdownView markdown={step.bodyMarkdown} /> : null}
          {svgUri ? (
            <div class="sg-diagram-body sg-frame">
              <img src={svgUri} alt={step.title} class="sg-diagram-img" />
            </div>
          ) : (
            <div class="sg-dropzone-empty">
              <p>Paste sanitized SVG markup in the Inspector panel on the right to render a diagram step.</p>
            </div>
          )}
        </article>
      </div>
    );
  }

  if (!step.media) {
    return (
      <div class="sg-stage-card-wrap">
        <div class="sg-dropzone-empty">
          <h2>Add a screenshot for Step {stepNumber}</h2>
          <p>
            Press <kbd>Ctrl+V</kbd> / <kbd>Cmd+V</kbd> to paste from clipboard, drag and drop a PNG/JPG/WebP image anywhere, or pick a source below.
          </p>
          <div class="sg-dropzone-actions">
            <button type="button" class="sg-btn sg-btn-primary" onClick={onTriggerUploadImage}>
              Choose Image File
            </button>
            <button type="button" class="sg-btn" onClick={onTriggerCaptureTab}>
              Capture Browser Tab
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handlePointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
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
        label: `Click here`,
        stepBadge: String(stepNumber),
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

    if (activeTool === 'highlight' || activeTool === 'redaction' || activeTool === 'arrow') {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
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
    if (moveDraft) {
      const pt = clientToPermille(e.clientX, e.clientY);
      onUpdateStep(prev => ({
        ...prev,
        annotations: prev.annotations.map(ann => {
          if (ann.id !== moveDraft.annotationId) return ann;
          if (ann.type === 'hotspot' || ann.type === 'callout') {
            return { ...ann, x: pt.x, y: pt.y };
          }
          return ann;
        }),
      }));
      return;
    }

    if (!dragDraft) return;
    const pt = clientToPermille(e.clientX, e.clientY);
    setDragDraft(prev => (prev ? { ...prev, currX: pt.x, currY: pt.y } : null));
  };

  const handlePointerUp = () => {
    if (moveDraft) {
      setMoveDraft(null);
      return;
    }

    if (!dragDraft) return;
    const { kind, startX, startY, currX, currY } = dragDraft;
    setDragDraft(null);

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
    if (w < 80 || h < 80) return;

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

  const stageCursorClass =
    activeTool === 'select' ? 'sg-editor-stage sg-cursor-default' : 'sg-editor-stage sg-cursor-crosshair';

  return (
    <div class="sg-stage-card-wrap">
      <div class={`sg-frame sg-frame-${frameStyle}`}>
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
          style={{ aspectRatio: `${step.media.width} / ${step.media.height}` }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          <img
            src={step.media.src}
            alt={step.media.alt}
            width={step.media.width}
            height={step.media.height}
            class="sg-stage-img"
            draggable={false}
          />

          <svg
            class="sg-overlay-svg sg-editor-overlay-svg"
            viewBox={`0 0 ${COORD_MAX} ${COORD_MAX}`}
            preserveAspectRatio="none"
          >
            <defs>
              <pattern
                id="sg-redact-hatch"
                width="140"
                height="140"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="140" height="140" fill="#111827" fill-opacity="0.88" />
                <line x1="0" y1="0" x2="0" y2="140" stroke="#f59e0b" stroke-width="26" stroke-opacity="0.45" />
              </pattern>
              {(['accent', 'amber', 'green', 'red'] as const).map(c => (
                <marker
                  key={c}
                  id={`sg-ed-arrow-${c}`}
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
              return (
                <rect
                  key={red.id}
                  x={red.x}
                  y={red.y}
                  width={red.w}
                  height={red.h}
                  rx={50}
                  fill="url(#sg-redact-hatch)"
                  stroke={isSelected ? '#facc15' : '#f59e0b'}
                  stroke-width={isSelected ? '55' : '30'}
                  class="sg-svg-interactive"
                  onPointerDown={e => {
                    e.stopPropagation();
                    onSelectAnnotation(red.id);
                  }}
                />
              );
            })}

            {highlights.map(hl => {
              const isSelected = hl.id === selectedAnnotationId;
              return (
                <rect
                  key={hl.id}
                  x={hl.x}
                  y={hl.y}
                  width={hl.w}
                  height={hl.h}
                  rx={80}
                  fill={colorToken(hl.color)}
                  fill-opacity={isSelected ? '0.22' : '0.12'}
                  stroke={colorToken(hl.color)}
                  stroke-width={isSelected ? '56' : '38'}
                  class="sg-svg-interactive"
                  onPointerDown={e => {
                    e.stopPropagation();
                    onSelectAnnotation(hl.id);
                  }}
                />
              );
            })}

            {arrows.map(ar => {
              const colorKey = ar.color ?? 'accent';
              const isSelected = ar.id === selectedAnnotationId;
              return (
                <line
                  key={ar.id}
                  x1={ar.x1}
                  y1={ar.y1}
                  x2={ar.x2}
                  y2={ar.y2}
                  stroke={colorToken(colorKey)}
                  stroke-width={isSelected ? '64' : '46'}
                  stroke-linecap="round"
                  marker-end={`url(#sg-ed-arrow-${colorKey})`}
                  class="sg-svg-interactive"
                  onPointerDown={e => {
                    e.stopPropagation();
                    onSelectAnnotation(ar.id);
                  }}
                />
              );
            })}

            {/* Live drag draft preview */}
            {dragDraft && dragDraft.kind === 'arrow' ? (
              <line
                x1={dragDraft.startX}
                y1={dragDraft.startY}
                x2={dragDraft.currX}
                y2={dragDraft.currY}
                stroke={colorToken(activeColor)}
                stroke-width="46"
                stroke-dasharray="100 60"
                marker-end={`url(#sg-ed-arrow-${activeColor})`}
              />
            ) : null}

            {dragDraft && (dragDraft.kind === 'highlight' || dragDraft.kind === 'redaction') ? (
              <rect
                x={Math.min(dragDraft.startX, dragDraft.currX)}
                y={Math.min(dragDraft.startY, dragDraft.currY)}
                width={Math.abs(dragDraft.currX - dragDraft.startX)}
                height={Math.abs(dragDraft.currY - dragDraft.startY)}
                rx={60}
                fill={dragDraft.kind === 'redaction' ? '#111827' : colorToken(activeColor)}
                fill-opacity={dragDraft.kind === 'redaction' ? '0.72' : '0.16'}
                stroke={dragDraft.kind === 'redaction' ? '#f59e0b' : colorToken(activeColor)}
                stroke-width="40"
                stroke-dasharray="120 70"
              />
            ) : null}
          </svg>

          {callouts.map(co => {
            const isSelected = co.id === selectedAnnotationId;
            return (
              <button
                key={co.id}
                type="button"
                class={
                  isSelected
                    ? 'sg-callout-badge sg-callout-editable sg-ann-selected'
                    : 'sg-callout-badge sg-callout-editable'
                }
                style={{ left: pct(co.x), top: pct(co.y) }}
                onPointerDown={e => {
                  e.stopPropagation();
                  onSelectAnnotation(co.id);
                  if (activeTool === 'select') {
                    setMoveDraft({ annotationId: co.id, startX: co.x, startY: co.y });
                  }
                }}
              >
                {co.text}
              </button>
            );
          })}

          {hotspots.map(hs => {
            const isSelected = hs.id === selectedAnnotationId;
            return (
              <div
                key={hs.id}
                class="sg-hotspot-anchor"
                style={{ left: pct(hs.x), top: pct(hs.y) }}
              >
                <button
                  type="button"
                  class={
                    isSelected ? 'sg-hotspot-btn sg-ann-selected' : 'sg-hotspot-btn'
                  }
                  aria-label={`Hotspot ${hs.stepBadge || stepNumber}: ${hs.label || 'Click target'}`}
                  onPointerDown={e => {
                    e.stopPropagation();
                    onSelectAnnotation(hs.id);
                    if (activeTool === 'select') {
                      setMoveDraft({ annotationId: hs.id, startX: hs.x, startY: hs.y });
                    }
                  }}
                >
                  <span class="sg-hotspot-core">{hs.stepBadge || stepNumber}</span>
                </button>
                {hs.label ? <span class="sg-hotspot-tip sg-tip-above sg-tip-center">{hs.label}</span> : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
