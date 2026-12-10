import type { ComponentChildren, JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import {
  BUILT_IN_REDACTION_MASKS,
  type SavedRedactionMask,
} from '../core/redactionMasks.js';
import type {
  RedactionMode,
  StepAnnotation,
  StepItem,
  StepKind,
} from '../core/schema.js';
import {
  ANNOTATION_COLOR_PRESETS,
  isHexColor,
} from '../core/themes.js';
import { readDiagramFile } from '../media/imageCodec.js';
import {
  IconDiagram,
  IconHotspot,
  IconImage,
  IconRedact,
  IconSettings,
  IconSparkles,
} from './Icons.js';

export interface InspectorPanelProps {
  step: StepItem | null;
  allSteps?: readonly StepItem[];
  isPro?: boolean;
  onRequestPro?: (featureLabel: string) => void;
  selectedAnnotationId: string | null;
  totalUnbakedRedactions?: number;
  onSelectAnnotation: (id: string | null) => void;
  onUpdateStep: (updater: (step: StepItem) => StepItem) => void;
  onUpdateStepDebounced?: (updater: (step: StepItem) => StepItem) => void;
  onDeleteAnnotation: (id: string) => void;
  onReplaceScreenshot: () => void;
  onBakeStepRedactions: () => void;
  onBakeAllRedactions?: () => void;
  savedRedactionMasks?: readonly SavedRedactionMask[];
  onSaveRedactionMask?: (name: string) => void;
  onApplyRedactionMaskAll?: (mask: SavedRedactionMask) => void;
  onDeleteRedactionMask?: (maskId: string) => void;
  onPolishStepWithAi?: () => void;
  aiBusy?: boolean;
  bakingRedactions: boolean;
}

function describeAnnotation(ann: StepAnnotation): { tag: string; detail: string } {
  switch (ann.type) {
    case 'hotspot':
      return {
        tag: 'Hotspot',
        detail: ann.label?.trim() || (ann.stepBadge ? `Badge ${ann.stepBadge}` : 'Click target'),
      };
    case 'highlight':
      return {
        tag: 'Highlight',
        detail: ann.color ?? 'accent',
      };
    case 'arrow':
      return {
        tag: 'Arrow',
        detail: ann.color ?? 'accent',
      };
    case 'callout':
      return {
        tag: 'Callout',
        detail: ann.text.trim() || 'Note',
      };
    case 'redaction':
      return {
        tag: 'Hide Info',
        detail: `${ann.mode} (${ann.strength ?? 7}/10)`,
      };
    case 'zoomLoupe':
      return {
        tag: 'Zoom',
        detail: `${ann.zoomFactor}x`,
      };
  }
}

function InspectorCard({
  id,
  title,
  icon,
  countChip,
  headerActions,
  cardClass,
  headClass,
  collapsed,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  icon?: JSX.Element;
  countChip?: string | number;
  headerActions?: ComponentChildren;
  cardClass?: string;
  headClass?: string;
  collapsed: boolean;
  onToggle: () => void;
  children: ComponentChildren;
}): JSX.Element {
  return (
    <section class={cardClass ? `sg-inspector-card ${cardClass}` : 'sg-inspector-card'}>
      <div class={headClass ? `sg-inspector-card-head ${headClass}` : 'sg-inspector-card-head'}>
        <button
          type="button"
          class="sg-inspector-fold-btn"
          aria-expanded={!collapsed}
          aria-controls={`sg-insp-body-${id}`}
          onClick={onToggle}
        >
          <span
            class={collapsed ? 'sg-fold-chevron sg-fold-chevron-closed' : 'sg-fold-chevron'}
            aria-hidden="true"
          >
            ▾
          </span>
          {icon}
          <span class="sg-inspector-card-title-text">{title}</span>
          {countChip !== undefined ? (
            <span class="sg-inspector-count-chip">{countChip}</span>
          ) : null}
        </button>
        {headerActions ? <div class="sg-inspector-head-actions">{headerActions}</div> : null}
      </div>
      {!collapsed ? (
        <div id={`sg-insp-body-${id}`} class="sg-inspector-card-body">
          {children}
        </div>
      ) : null}
    </section>
  );
}

export function InspectorPanel({
  step,
  allSteps = [],
  isPro = false,
  onRequestPro,
  selectedAnnotationId,
  totalUnbakedRedactions = 0,
  onSelectAnnotation,
  onUpdateStep,
  onUpdateStepDebounced,
  onDeleteAnnotation,
  onReplaceScreenshot,
  onBakeStepRedactions,
  onBakeAllRedactions,
  savedRedactionMasks = [],
  onSaveRedactionMask,
  onApplyRedactionMaskAll,
  onDeleteRedactionMask,
  onPolishStepWithAi,
  aiBusy = false,
  bakingRedactions,
}: InspectorPanelProps): JSX.Element {
  const updateStepTyping = onUpdateStepDebounced ?? onUpdateStep;
  const diagramInputRef = useRef<HTMLInputElement | null>(null);
  const [diagramError, setDiagramError] = useState<string | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [newMaskName, setNewMaskName] = useState<string>('');

  const isCollapsed = (sectionId: string) => Boolean(collapsedSections[sectionId]);
  const toggleSection = (sectionId: string) => {
    setCollapsedSections(prev => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  if (!step) {
    return (
      <aside class="sg-inspector" aria-label="Step inspector">
        <section class="sg-inspector-card">
          <div class="sg-inspector-card-body">
            <p class="sg-muted-hint" style={{ margin: 0 }}>
              Select or add a step to inspect and edit its details.
            </p>
          </div>
        </section>
      </aside>
    );
  }

  const selectedAnn =
    step.annotations.find(a => a.id === selectedAnnotationId) ?? null;
  const unbakedRedactionCount = step.media?.redactionsBaked
    ? 0
    : step.annotations.filter(a => a.type === 'redaction').length;

  const updateAnnotation = (
    updater: (ann: StepAnnotation) => StepAnnotation,
    debounced = false
  ) => {
    if (!selectedAnn) return;
    const apply = debounced ? updateStepTyping : onUpdateStep;
    apply(prev => ({
      ...prev,
      annotations: prev.annotations.map(a =>
        a.id === selectedAnn.id ? updater(a) : a
      ),
    }));
  };

  return (
    <aside class="sg-inspector" aria-label="Step inspector">
      {/* Contextual Selected Annotation card at top so editing needs zero scrolling */}
      {selectedAnn ? (
        <InspectorCard
          id="selected-ann"
          title={`Selected: ${describeAnnotation(selectedAnn).tag}`}
          icon={<IconHotspot size={13} />}
          cardClass="sg-inspector-selected-card"
          headClass="sg-inspector-card-head-selected"
          collapsed={isCollapsed('selected-ann')}
          onToggle={() => toggleSection('selected-ann')}
          headerActions={
            <>
              <button
                type="button"
                class="sg-btn sg-btn-ghost sg-btn-xs"
                onClick={() => onSelectAnnotation(null)}
              >
                Done
              </button>
              <button
                type="button"
                class="sg-btn sg-btn-danger sg-btn-xs"
                onClick={() => onDeleteAnnotation(selectedAnn.id)}
              >
                Delete
              </button>
            </>
          }
        >
            {selectedAnn.type === 'hotspot' ? (
              <>
                <label class="sg-field">
                  <span class="sg-field-label">Tooltip label</span>
                  <input
                    type="text"
                    class="sg-input"
                    value={selectedAnn.label ?? ''}
                    placeholder="e.g. Click Save Settings"
                    onInput={e => {
                      const label = (e.currentTarget as HTMLInputElement).value;
                      updateAnnotation(a => (a.type === 'hotspot' ? { ...a, label } : a), true);
                    }}
                  />
                </label>
                <label class="sg-field">
                  <span class="sg-field-label">Badge text</span>
                  <input
                    type="text"
                    class="sg-input"
                    value={selectedAnn.stepBadge ?? ''}
                    placeholder="Auto step number"
                    onInput={e => {
                      const stepBadge = (e.currentTarget as HTMLInputElement).value;
                      updateAnnotation(
                        a => (a.type === 'hotspot' ? { ...a, stepBadge } : a),
                        true
                      );
                    }}
                  />
                </label>
                <label class="sg-checkbox-row">
                  <input
                    type="checkbox"
                    checked={selectedAnn.advanceOnClick}
                    onChange={e => {
                      const advanceOnClick = (e.currentTarget as HTMLInputElement).checked;
                      updateAnnotation(a =>
                        a.type === 'hotspot' ? { ...a, advanceOnClick } : a
                      );
                    }}
                  />
                  <span>Advance to next step when clicked</span>
                </label>
              </>
            ) : null}

            {selectedAnn.type === 'callout' ? (
              <label class="sg-field">
                <span class="sg-field-label">Callout text</span>
                <input
                  type="text"
                  class="sg-input"
                  value={selectedAnn.text}
                  onInput={e => {
                    const text = (e.currentTarget as HTMLInputElement).value;
                    updateAnnotation(a => (a.type === 'callout' ? { ...a, text } : a), true);
                  }}
                />
              </label>
            ) : null}

            {selectedAnn.type === 'highlight' ||
            selectedAnn.type === 'arrow' ||
            selectedAnn.type === 'hotspot' ||
            selectedAnn.type === 'callout' ? (
              <div class="sg-field">
                <span class="sg-field-label">Color</span>
                <div
                  class="sg-inspector-swatch-row"
                  role="group"
                  aria-label="Annotation color"
                >
                  {ANNOTATION_COLOR_PRESETS.map(preset => {
                    const isDefaultHighlightOrArrow =
                      (selectedAnn.type === 'highlight' || selectedAnn.type === 'arrow') &&
                      !selectedAnn.color &&
                      preset === 'accent';
                    const isActive = selectedAnn.color === preset || isDefaultHighlightOrArrow;
                    const label = preset.charAt(0).toUpperCase() + preset.slice(1);
                    return (
                      <button
                        key={preset}
                        type="button"
                        class={`sg-swatch-btn sg-swatch-${preset}`}
                        aria-label={`Color ${label}`}
                        aria-pressed={isActive}
                        title={label}
                        onClick={() => {
                          updateAnnotation(a =>
                            a.type === 'highlight' ||
                            a.type === 'arrow' ||
                            a.type === 'hotspot' ||
                            a.type === 'callout'
                              ? { ...a, color: preset }
                              : a
                          );
                        }}
                      />
                    );
                  })}
                  <label
                    class={
                      selectedAnn.color && isHexColor(selectedAnn.color)
                        ? 'sg-swatch-custom sg-swatch-custom-active'
                        : 'sg-swatch-custom'
                    }
                    title="Pick custom color"
                  >
                    <input
                      type="color"
                      class="sg-swatch-color-input"
                      aria-label="Custom annotation color"
                      value={
                        selectedAnn.color && isHexColor(selectedAnn.color)
                          ? selectedAnn.color
                          : '#ea580c'
                      }
                      onInput={e => {
                        const hex = (e.currentTarget as HTMLInputElement).value.toLowerCase();
                        if (!isHexColor(hex)) return;
                        updateAnnotation(
                          a =>
                            a.type === 'highlight' ||
                            a.type === 'arrow' ||
                            a.type === 'hotspot' ||
                            a.type === 'callout'
                              ? { ...a, color: hex }
                              : a,
                          true
                        );
                      }}
                    />
                  </label>
                  {selectedAnn.color && isHexColor(selectedAnn.color) ? (
                    <span class="sg-swatch-hex-label">{selectedAnn.color}</span>
                  ) : null}
                  {(selectedAnn.type === 'hotspot' || selectedAnn.type === 'callout') &&
                  selectedAnn.color ? (
                    <button
                      type="button"
                      class="sg-btn sg-btn-ghost sg-btn-xs"
                      onClick={() => {
                        updateAnnotation(a => {
                          if (a.type === 'hotspot' || a.type === 'callout') {
                            const next = { ...a };
                            delete next.color;
                            return next;
                          }
                          return a;
                        });
                      }}
                    >
                      Reset
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {selectedAnn.type === 'zoomLoupe' ? (
              <label class="sg-field">
                <span class="sg-field-label">
                  Magnification ({selectedAnn.zoomFactor.toFixed(2).replace(/\.00$/, '')}x)
                </span>
                <input
                  type="range"
                  min={1.25}
                  max={4}
                  step={0.25}
                  value={selectedAnn.zoomFactor}
                  onInput={e => {
                    const zoomFactor = Number((e.currentTarget as HTMLInputElement).value);
                    updateAnnotation(
                      a => (a.type === 'zoomLoupe' ? { ...a, zoomFactor } : a),
                      true
                    );
                  }}
                />
              </label>
            ) : null}

            {selectedAnn.type === 'redaction' ? (
              <>
                <label class="sg-field">
                  <span class="sg-field-label">Cover style</span>
                  <select
                    class="sg-select sg-input-full"
                    value={selectedAnn.mode}
                    onChange={e => {
                      const mode = (e.currentTarget as HTMLSelectElement).value as RedactionMode;
                      updateAnnotation(a => (a.type === 'redaction' ? { ...a, mode } : a));
                    }}
                  >
                    <option value="pixelate">Pixelate (permanent)</option>
                    <option value="solid">Solid cover (permanent)</option>
                    <option value="blur">Blur (permanent)</option>
                  </select>
                </label>
                <label class="sg-field">
                  <span class="sg-field-label">Strength ({selectedAnn.strength ?? 7}/10)</span>
                  <input
                    type="range"
                    min={2}
                    max={10}
                    value={selectedAnn.strength ?? 7}
                    onInput={e => {
                      const strength = Number((e.currentTarget as HTMLInputElement).value);
                      updateAnnotation(
                        a => (a.type === 'redaction' ? { ...a, strength } : a),
                        true
                      );
                    }}
                  />
                </label>
              </>
            ) : null}
        </InspectorCard>
      ) : null}

      {/* Screenshot & Privacy Card */}
      {step.kind === 'image' && step.media ? (
        <InspectorCard
          id="media"
          title="Screenshot & Privacy"
          icon={<IconImage size={13} />}
          countChip={`${step.media.width}×${step.media.height}`}
          collapsed={isCollapsed('media')}
          onToggle={() => toggleSection('media')}
        >
          <p class="sg-meta-line">
            Format: <strong>{step.media.mimeType.replace('image/', '').toUpperCase()}</strong>
          </p>
          <div class="sg-field">
            <div class="sg-field-head-row">
              <span class="sg-field-label">
                Display size ({step.media.displayScale ?? 100}%)
              </span>
              {step.media.displayScale !== undefined && step.media.displayScale < 100 ? (
                <button
                  type="button"
                  class="sg-btn sg-btn-ghost sg-btn-xs"
                  onClick={() =>
                    onUpdateStep(prev => {
                      if (!prev.media) return prev;
                      const nextMedia = { ...prev.media };
                      delete nextMedia.displayScale;
                      return { ...prev, media: nextMedia };
                    })
                  }
                >
                  Reset
                </button>
              ) : null}
            </div>
            <div class="sg-size-preset-row" role="group" aria-label="Image size presets">
              {[40, 60, 80, 100].map(preset => {
                const currentScale = step.media?.displayScale ?? 100;
                const isActive = currentScale === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    class={isActive ? 'sg-size-chip sg-size-chip-active' : 'sg-size-chip'}
                    aria-pressed={isActive}
                    onClick={() =>
                      onUpdateStep(prev => {
                        if (!prev.media) return prev;
                        const nextMedia = { ...prev.media };
                        if (preset >= 100) delete nextMedia.displayScale;
                        else nextMedia.displayScale = preset;
                        return { ...prev, media: nextMedia };
                      })
                    }
                  >
                    {preset === 100 ? 'Full' : `${preset}%`}
                  </button>
                );
              })}
            </div>
            <input
              type="range"
              aria-label="Image display size percent"
              min={25}
              max={100}
              step={5}
              value={step.media.displayScale ?? 100}
              onInput={e => {
                const val = Math.max(
                  25,
                  Math.min(100, Math.round(Number((e.currentTarget as HTMLInputElement).value)))
                );
                updateStepTyping(prev => {
                  if (!prev.media) return prev;
                  const nextMedia = { ...prev.media };
                  if (val >= 100) delete nextMedia.displayScale;
                  else nextMedia.displayScale = val;
                  return { ...prev, media: nextMedia };
                });
              }}
            />
          </div>
          <label class="sg-field">
            <span class="sg-field-label">Alt text</span>
            <input
              type="text"
              class="sg-input"
              value={step.media.alt}
              placeholder="Describe what the screenshot shows"
              onInput={e => {
                const alt = (e.currentTarget as HTMLInputElement).value;
                updateStepTyping(prev =>
                  prev.media ? { ...prev, media: { ...prev.media, alt } } : prev
                );
              }}
            />
          </label>
          <div class="sg-stack-actions">
            <button type="button" class="sg-btn sg-btn-sm" onClick={onReplaceScreenshot}>
              Replace Screenshot (Keep Callouts)
            </button>
            {unbakedRedactionCount > 0 ? (
              <button
                type="button"
                class="sg-btn sg-btn-warn sg-btn-sm"
                disabled={bakingRedactions}
                onClick={onBakeStepRedactions}
              >
                {bakingRedactions
                  ? 'Hiding permanently...'
                  : `Lock In ${unbakedRedactionCount} Hidden Area${unbakedRedactionCount > 1 ? 's' : ''} Permanently`}
              </button>
            ) : step.media.redactionsBaked ? (
              <span class="sg-baked-badge">✓ Hidden areas locked into image</span>
            ) : null}
            {totalUnbakedRedactions > unbakedRedactionCount && onBakeAllRedactions ? (
              <button
                type="button"
                class="sg-btn sg-btn-warn sg-btn-sm"
                disabled={bakingRedactions}
                onClick={onBakeAllRedactions}
              >
                {bakingRedactions
                  ? 'Hiding across all steps...'
                  : `Lock In All Hidden Areas (${totalUnbakedRedactions})`}
              </button>
            ) : null}
          </div>

          {onApplyRedactionMaskAll ? (
            <details class="sg-details sg-mask-details" style={{ marginTop: '10px' }}>
              <summary class="sg-details-summary">
                <span>Reusable Hide-Info Masks</span>
                {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
              </summary>
              <div class="sg-details-body">
                {unbakedRedactionCount > 0 && onSaveRedactionMask ? (
                  <div class="sg-inline-row" style={{ marginBottom: '8px' }}>
                    <input
                      type="text"
                      class="sg-input"
                      data-testid="redaction-mask-name-input"
                      placeholder="Mask name..."
                      value={newMaskName}
                      onInput={e => setNewMaskName((e.currentTarget as HTMLInputElement).value)}
                      onKeyDown={e => {
                        if (e.isComposing || e.keyCode === 229) return;
                        if (e.key === 'Enter' && newMaskName.trim()) {
                          e.preventDefault();
                          if (!isPro) {
                            onRequestPro?.('Reusable Redaction Masks');
                            return;
                          }
                          onSaveRedactionMask(newMaskName.trim());
                          setNewMaskName('');
                        }
                      }}
                    />
                    <button
                      type="button"
                      class="sg-btn sg-btn-secondary sg-btn-xs"
                      data-testid="save-redaction-mask-btn"
                      onClick={() => {
                        if (!isPro) {
                          onRequestPro?.('Reusable Redaction Masks');
                          return;
                        }
                        const label = newMaskName.trim() || `${step.title || 'Step'} Mask`;
                        onSaveRedactionMask(label);
                        setNewMaskName('');
                      }}
                    >
                      Save
                    </button>
                  </div>
                ) : null}
                <div class="sg-mask-list">
                  {[...savedRedactionMasks, ...BUILT_IN_REDACTION_MASKS].map(mask => (
                    <div key={mask.id} class="sg-mask-row">
                      <span class="sg-mask-name" title={`${mask.regions.length} region(s)`}>
                        {mask.name}
                      </span>
                      <button
                        type="button"
                        class="sg-btn sg-btn-ghost sg-btn-xs"
                        data-testid={`apply-mask-${mask.id}`}
                        onClick={() => {
                          if (!isPro) {
                            onRequestPro?.('Reusable Redaction Masks');
                            return;
                          }
                          onApplyRedactionMaskAll(mask);
                        }}
                      >
                        Apply All
                      </button>
                      {!mask.builtIn && onDeleteRedactionMask ? (
                        <button
                          type="button"
                          class="sg-btn sg-btn-ghost sg-btn-xs"
                          aria-label={`Delete mask ${mask.name}`}
                          onClick={() => onDeleteRedactionMask(mask.id)}
                        >
                          ×
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            </details>
          ) : null}
        </InspectorCard>
      ) : totalUnbakedRedactions > 0 && onBakeAllRedactions ? (
        <InspectorCard
          id="privacy"
          title="Guide Privacy"
          icon={<IconRedact size={13} />}
          countChip={totalUnbakedRedactions}
          collapsed={isCollapsed('privacy')}
          onToggle={() => toggleSection('privacy')}
        >
          <button
            type="button"
            class="sg-btn sg-btn-warn sg-btn-sm sg-input-full"
            disabled={bakingRedactions}
            onClick={onBakeAllRedactions}
          >
            {bakingRedactions
              ? 'Hiding across all steps...'
              : `Lock In All Hidden Areas (${totalUnbakedRedactions})`}
          </button>
        </InspectorCard>
      ) : null}

      {/* SVG Diagram Source Card */}
      {step.kind === 'diagram' ? (
        <>
          <input
            ref={diagramInputRef}
            type="file"
            accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp"
            class="visually-hidden"
            aria-label="Upload SVG or image diagram file"
            onChange={e => {
              const input = e.currentTarget as HTMLInputElement;
              const file = input.files?.[0];
              input.value = '';
              if (!file) return;
              setDiagramError(null);
              void readDiagramFile(file)
                .then(res => {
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
                })
                .catch(err => {
                  setDiagramError(
                    err instanceof Error ? err.message : 'Failed to load diagram file.'
                  );
                });
            }}
          />
          <InspectorCard
            id="diagram"
            title="Diagram SVG Source"
            icon={<IconDiagram size={13} />}
            collapsed={isCollapsed('diagram')}
            onToggle={() => toggleSection('diagram')}
            headerActions={
              <button
                type="button"
                class="sg-btn sg-btn-secondary sg-btn-xs"
                onClick={() => diagramInputRef.current?.click()}
              >
                Upload SVG
              </button>
            }
          >
            {diagramError ? (
              <p class="sg-widget-error" role="alert">
                {diagramError}
              </p>
            ) : null}
            <label class="sg-field">
              <span class="sg-field-label">Raw SVG markup</span>
              <textarea
                class="sg-textarea sg-mono"
                rows={7}
                value={step.diagramSvg ?? ''}
                placeholder='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200">...</svg>'
                onInput={e => {
                  const diagramSvg = (e.currentTarget as HTMLTextAreaElement).value;
                  updateStepTyping(prev => ({ ...prev, diagramSvg }));
                }}
              />
            </label>
          </InspectorCard>
        </>
      ) : null}

      {/* Step Settings & Routing Card (calm property panel - content is authored on the stage) */}
      <InspectorCard
        id="details"
        title="Step Settings"
        icon={<IconSettings size={13} />}
        collapsed={isCollapsed('details')}
        onToggle={() => toggleSection('details')}
        headerActions={
          onPolishStepWithAi ? (
            <button
              type="button"
              class="sg-btn sg-btn-ghost sg-btn-xs sg-inspector-head-btn"
              disabled={aiBusy}
              title="Polish step title and notes with optional AI Assist"
              onClick={onPolishStepWithAi}
            >
              <IconSparkles size={12} />
              <span>{aiBusy ? 'Polishing...' : 'AI Polish'}</span>
            </button>
          ) : null
        }
      >
        <p class="sg-muted-hint sg-inspector-stage-note">
          Edit title, instructions, callouts, code, and widgets directly on the stage.
        </p>

        <label class="sg-field">
          <span class="sg-field-label">Step type</span>
          <select
            class="sg-select sg-input-full"
            value={step.kind}
            onChange={e => {
              const kind = (e.currentTarget as HTMLSelectElement).value as StepKind;
              onUpdateStep(prev => ({
                ...prev,
                kind,
                codeBlock:
                  kind === 'code' && !prev.codeBlock
                    ? { language: 'bash', code: 'echo "Verify step"' }
                    : prev.codeBlock,
              }));
            }}
          >
            <option value="image">Screenshot &amp; Callouts</option>
            <option value="note">Text &amp; Checklist</option>
            <option value="code">Code or Command</option>
            <option value="diagram">Diagram</option>
          </select>
        </label>

        <details class="sg-details" open={Boolean(step.choices?.length)}>
          <summary class="sg-details-summary">
            <span class="sg-details-summary-main">
              <span>Branching Choices</span>
              {step.choices && step.choices.length > 0 ? (
                <span class="sg-meta-chip">{step.choices.length}</span>
              ) : !isPro ? (
                <span class="sg-pro-pill">PRO</span>
              ) : null}
            </span>
          </summary>
          <div class="sg-details-body sg-inspector-subbody">
            <p class="sg-muted-hint" style={{ margin: 0 }}>
              Add decision buttons in Tour mode that jump readers straight to another step (for example, Domestic vs. International or Mac vs. Windows).
            </p>
            {(step.choices ?? []).map((ch, idx) => (
              <div key={ch.id} class="sg-choice-edit-row">
                <input
                  type="text"
                  class="sg-input"
                  aria-label={`Choice ${idx + 1} label`}
                  value={ch.label}
                  placeholder="e.g. Using macOS"
                  onInput={e => {
                    const label = (e.currentTarget as HTMLInputElement).value;
                    updateStepTyping(prev => ({
                      ...prev,
                      choices: (prev.choices ?? []).map(c =>
                        c.id === ch.id ? { ...c, label } : c
                      ),
                    }));
                  }}
                />
                <div class="sg-inline-row">
                  <select
                    class="sg-select sg-input-full"
                    aria-label={`Choice ${idx + 1} target step`}
                    value={ch.targetStepId}
                    onChange={e => {
                      const targetStepId = (e.currentTarget as HTMLSelectElement).value;
                      onUpdateStep(prev => ({
                        ...prev,
                        choices: (prev.choices ?? []).map(c =>
                          c.id === ch.id ? { ...c, targetStepId } : c
                        ),
                      }));
                    }}
                  >
                    {allSteps.map((s, sIdx) => (
                      <option key={s.id} value={s.id}>
                        Step {sIdx + 1}: {s.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    class="sg-btn sg-btn-ghost sg-btn-xs"
                    aria-label={`Remove choice ${ch.label || idx + 1}`}
                    onClick={() => {
                      onUpdateStep(prev => {
                        const next = (prev.choices ?? []).filter(c => c.id !== ch.id);
                        return { ...prev, choices: next.length > 0 ? next : undefined };
                      });
                    }}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              class="sg-btn sg-btn-secondary sg-btn-xs"
              disabled={allSteps.length < 2}
              onClick={() => {
                if (!isPro) {
                  onRequestPro?.('Interactive Branching Choices');
                  return;
                }
                const curIdx = allSteps.findIndex(s => s.id === step.id);
                const fallbackTarget =
                  allSteps[(curIdx + 1) % allSteps.length]?.id ?? step.id;
                const nextNum = (step.choices?.length ?? 0) + 1;
                onUpdateStep(prev => ({
                  ...prev,
                  choices: [
                    ...(prev.choices ?? []),
                    {
                      id: `ch-${Date.now().toString(36)}-${nextNum}`,
                      label: `Option ${nextNum}`,
                      targetStepId: fallbackTarget,
                    },
                  ],
                }));
              }}
            >
              + Add Choice
            </button>
          </div>
        </details>

        <details class="sg-details" open={Boolean(step.metadata?.fileRef)}>
          <summary class="sg-details-summary">
            VS Code File Link {step.metadata?.fileRef ? `(${step.metadata.fileRef.path})` : ''}
          </summary>
          <div class="sg-details-body">
            <label class="sg-field">
              <span class="sg-field-label">Workspace file path</span>
              <input
                type="text"
                class="sg-input sg-mono"
                value={step.metadata?.fileRef?.path ?? ''}
                placeholder="src/auth/login.ts"
                onInput={e => {
                  const raw = (e.currentTarget as HTMLInputElement).value;
                  updateStepTyping(prev => {
                    const trimmed = raw.trim();
                    const nextMeta = { ...prev.metadata };
                    if (!trimmed) {
                      delete nextMeta.fileRef;
                    } else {
                      nextMeta.fileRef = {
                        ...prev.metadata?.fileRef,
                        path: trimmed,
                      };
                    }
                    return {
                      ...prev,
                      metadata: Object.keys(nextMeta).length > 0 ? nextMeta : undefined,
                    };
                  });
                }}
              />
            </label>
            {step.metadata?.fileRef?.path ? (
              <>
                <div class="sg-inline-row">
                  <label class="sg-field" style={{ flex: 1 }}>
                    <span class="sg-field-label">Start line</span>
                    <input
                      type="number"
                      min={1}
                      class="sg-input"
                      value={step.metadata.fileRef.startLine ?? ''}
                      placeholder="1"
                      onInput={e => {
                        const num = Number((e.currentTarget as HTMLInputElement).value);
                        updateStepTyping(prev => {
                          if (!prev.metadata?.fileRef) return prev;
                          const nextRef = { ...prev.metadata.fileRef };
                          if (Number.isFinite(num) && num >= 1) nextRef.startLine = Math.round(num);
                          else delete nextRef.startLine;
                          return {
                            ...prev,
                            metadata: { ...prev.metadata, fileRef: nextRef },
                          };
                        });
                      }}
                    />
                  </label>
                  <label class="sg-field" style={{ flex: 1 }}>
                    <span class="sg-field-label">End line</span>
                    <input
                      type="number"
                      min={1}
                      class="sg-input"
                      value={step.metadata.fileRef.endLine ?? ''}
                      placeholder="40"
                      onInput={e => {
                        const num = Number((e.currentTarget as HTMLInputElement).value);
                        updateStepTyping(prev => {
                          if (!prev.metadata?.fileRef) return prev;
                          const nextRef = { ...prev.metadata.fileRef };
                          if (Number.isFinite(num) && num >= 1) nextRef.endLine = Math.round(num);
                          else delete nextRef.endLine;
                          return {
                            ...prev,
                            metadata: { ...prev.metadata, fileRef: nextRef },
                          };
                        });
                      }}
                    />
                  </label>
                </div>
                <label class="sg-field">
                  <span class="sg-field-label">Symbol (optional)</span>
                  <input
                    type="text"
                    class="sg-input sg-mono"
                    value={step.metadata.fileRef.symbol ?? ''}
                    placeholder="e.g. handleLogin"
                    onInput={e => {
                      const raw = (e.currentTarget as HTMLInputElement).value;
                      updateStepTyping(prev => {
                        if (!prev.metadata?.fileRef) return prev;
                        const nextRef = { ...prev.metadata.fileRef };
                        if (raw.trim()) nextRef.symbol = raw.trim();
                        else delete nextRef.symbol;
                        return {
                          ...prev,
                          metadata: { ...prev.metadata, fileRef: nextRef },
                        };
                      });
                    }}
                  />
                </label>
              </>
            ) : null}
          </div>
        </details>

        <details
          class="sg-details"
          open={Boolean(step.metadata?.url || step.metadata?.selector)}
        >
          <summary class="sg-details-summary">Automation Metadata</summary>
          <div class="sg-details-body">
            <label class="sg-field">
              <span class="sg-field-label">Frame URL (optional)</span>
              <input
                type="text"
                class="sg-input sg-mono"
                value={step.metadata?.url ?? ''}
                placeholder="https://app.example.com/settings"
                onInput={e => {
                  const raw = (e.currentTarget as HTMLInputElement).value;
                  updateStepTyping(prev => {
                    const nextMeta = { ...prev.metadata };
                    if (raw.trim()) nextMeta.url = raw.trim();
                    else delete nextMeta.url;
                    return {
                      ...prev,
                      metadata: Object.keys(nextMeta).length > 0 ? nextMeta : undefined,
                    };
                  });
                }}
              />
            </label>
            <label class="sg-field" style={{ marginBottom: 0 }}>
              <span class="sg-field-label">DOM selector (optional)</span>
              <input
                type="text"
                class="sg-input sg-mono"
                value={step.metadata?.selector ?? ''}
                placeholder="[data-testid='save-btn']"
                onInput={e => {
                  const raw = (e.currentTarget as HTMLInputElement).value;
                  updateStepTyping(prev => {
                    const nextMeta = { ...prev.metadata };
                    if (raw.trim()) nextMeta.selector = raw.trim();
                    else delete nextMeta.selector;
                    return {
                      ...prev,
                      metadata: Object.keys(nextMeta).length > 0 ? nextMeta : undefined,
                    };
                  });
                }}
              />
            </label>
          </div>
        </details>
      </InspectorCard>

      {/* Annotations List Card */}
      {step.kind === 'image' || step.annotations.length > 0 ? (
        <InspectorCard
          id="annotations"
          title="Callouts & Highlights"
          icon={<IconHotspot size={13} />}
          countChip={step.annotations.length}
          collapsed={isCollapsed('annotations')}
          onToggle={() => toggleSection('annotations')}
        >
          {step.annotations.length === 0 ? (
            <p class="sg-muted-hint" style={{ margin: 0 }}>
              Nothing marked up yet. Pick a tool above to add a click target, highlight, arrow, or privacy cover.
            </p>
          ) : (
            <ul class="sg-ann-list">
              {step.annotations.map(ann => {
                const { tag, detail } = describeAnnotation(ann);
                const isSelected = ann.id === selectedAnnotationId;
                return (
                  <li
                    key={ann.id}
                    class={isSelected ? 'sg-ann-item sg-ann-item-active' : 'sg-ann-item'}
                  >
                    <button
                      type="button"
                      class="sg-ann-select-btn"
                      aria-pressed={isSelected}
                      onClick={() => onSelectAnnotation(ann.id)}
                    >
                      <span class="sg-ann-tag">{tag}</span>
                      <span class="sg-ann-detail">{detail}</span>
                    </button>
                    <button
                      type="button"
                      class="sg-icon-btn sg-icon-btn-danger"
                      aria-label={`Delete ${ann.type} annotation`}
                      title="Delete annotation"
                      onClick={() => onDeleteAnnotation(ann.id)}
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </InspectorCard>
      ) : null}
    </aside>
  );
}
