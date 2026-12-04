import type { JSX } from 'preact';
import type {
  AnnotationColor,
  CalloutTone,
  FrameStyle,
  RedactionMode,
  StepAnnotation,
  StepGuideV1,
  StepItem,
  StepKind,
  ViewMode,
} from '../core/schema.js';
import { GUIDE_THEMES } from '../core/themes.js';

export interface InspectorPanelProps {
  guide: StepGuideV1;
  step: StepItem | null;
  selectedAnnotationId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onUpdateGuide: (updater: (guide: StepGuideV1) => StepGuideV1) => void;
  onUpdateGuideDebounced?: (updater: (guide: StepGuideV1) => StepGuideV1) => void;
  onUpdateStep: (updater: (step: StepItem) => StepItem) => void;
  onUpdateStepDebounced?: (updater: (step: StepItem) => StepItem) => void;
  onDeleteAnnotation: (id: string) => void;
  onReplaceScreenshot: () => void;
  onBakeStepRedactions: () => void;
  onPolishStepWithAi?: () => void;
  aiBusy?: boolean;
  bakingRedactions: boolean;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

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
        tag: 'Redact',
        detail: `${ann.mode} (${ann.strength ?? 7}/10)`,
      };
    case 'zoomLoupe':
      return {
        tag: 'Zoom',
        detail: `${ann.zoomFactor}x`,
      };
  }
}

export function InspectorPanel({
  guide,
  step,
  selectedAnnotationId,
  onSelectAnnotation,
  onUpdateGuide,
  onUpdateGuideDebounced,
  onUpdateStep,
  onUpdateStepDebounced,
  onDeleteAnnotation,
  onReplaceScreenshot,
  onBakeStepRedactions,
  onPolishStepWithAi,
  aiBusy = false,
  bakingRedactions,
}: InspectorPanelProps): JSX.Element {
  const updateStepTyping = onUpdateStepDebounced ?? onUpdateStep;
  const updateGuideTyping = onUpdateGuideDebounced ?? onUpdateGuide;

  const themeDefaultAccent =
    GUIDE_THEMES[guide.theme]?.vars['--sg-accent'] ?? '#2563eb';
  const currentAccent = guide.brand?.accentColor ?? '';
  const pickerAccent = HEX_COLOR_RE.test(currentAccent.trim())
    ? currentAccent.trim()
    : themeDefaultAccent;

  const updateBrand = (
    patch: Partial<{ accentColor: string | undefined; footerText: string | undefined }>,
    debounced: boolean
  ) => {
    const apply = debounced ? updateGuideTyping : onUpdateGuide;
    apply(prev => {
      const nextBrand = {
        ...prev.brand,
        ...patch,
      };
      if (!nextBrand.accentColor?.trim()) delete nextBrand.accentColor;
      if (!nextBrand.footerText?.trim()) delete nextBrand.footerText;
      const hasAny =
        Boolean(nextBrand.accentColor) ||
        Boolean(nextBrand.footerText) ||
        Boolean(nextBrand.logoSrc) ||
        Boolean(nextBrand.hideAttribution);
      return {
        ...prev,
        brand: hasAny ? nextBrand : undefined,
      };
    });
  };

  const guideSettingsBlock = (
    <details class="sg-inspector-section sg-guide-settings">
      <summary class="sg-details-summary">Guide Settings</summary>
      <div class="sg-details-body">
        <label class="sg-field">
          <span class="sg-field-label">Subtitle</span>
          <input
            type="text"
            class="sg-input"
            value={guide.subtitle ?? ''}
            placeholder="Optional short summary shown in header"
            onInput={e => {
              const val = (e.currentTarget as HTMLInputElement).value;
              updateGuideTyping(prev => ({
                ...prev,
                subtitle: val.trim() ? val : undefined,
              }));
            }}
          />
        </label>

        <label class="sg-field">
          <span class="sg-field-label">Author</span>
          <input
            type="text"
            class="sg-input"
            value={guide.author ?? ''}
            placeholder="Team or author name"
            onInput={e => {
              const val = (e.currentTarget as HTMLInputElement).value;
              updateGuideTyping(prev => ({
                ...prev,
                author: val.trim() ? val : undefined,
              }));
            }}
          />
        </label>

        <label class="sg-field">
          <span class="sg-field-label">Default view mode</span>
          <select
            class="sg-select sg-input-full"
            value={guide.defaultViewMode}
            onChange={e => {
              const defaultViewMode = (e.currentTarget as HTMLSelectElement)
                .value as ViewMode;
              onUpdateGuide(prev => ({ ...prev, defaultViewMode }));
            }}
          >
            <option value="tour">Interactive Tour</option>
            <option value="guide">Scrollable Guide</option>
          </select>
        </label>

        <label class="sg-field">
          <span class="sg-field-label">Screenshot frame style</span>
          <select
            class="sg-select sg-input-full"
            value={guide.frameStyle}
            onChange={e => {
              const frameStyle = (e.currentTarget as HTMLSelectElement).value as FrameStyle;
              onUpdateGuide(prev => ({ ...prev, frameStyle }));
            }}
          >
            <option value="browser">Browser Frame</option>
            <option value="window">Window Frame</option>
            <option value="minimal">Minimal Border</option>
            <option value="none">No Frame</option>
          </select>
        </label>

        <div class="sg-field">
          <span class="sg-field-label">Brand accent color</span>
          <div class="sg-inline-row">
            <input
              type="color"
              class="sg-color-picker"
              aria-label="Brand accent color picker"
              value={pickerAccent}
              onInput={e => {
                const hex = (e.currentTarget as HTMLInputElement).value;
                updateBrand({ accentColor: hex }, true);
              }}
            />
            <input
              type="text"
              class="sg-input sg-mono"
              aria-label="Brand accent hex color"
              placeholder={themeDefaultAccent}
              value={currentAccent}
              onInput={e => {
                const val = (e.currentTarget as HTMLInputElement).value;
                updateBrand({ accentColor: val || undefined }, true);
              }}
            />
            {currentAccent ? (
              <button
                type="button"
                class="sg-btn sg-btn-ghost sg-btn-xs"
                onClick={() => updateBrand({ accentColor: undefined }, false)}
              >
                Reset
              </button>
            ) : null}
          </div>
        </div>

        <label class="sg-field">
          <span class="sg-field-label">Footer text</span>
          <input
            type="text"
            class="sg-input"
            value={guide.brand?.footerText ?? ''}
            placeholder="Optional custom footer note"
            onInput={e => {
              const val = (e.currentTarget as HTMLInputElement).value;
              updateBrand({ footerText: val || undefined }, true);
            }}
          />
        </label>
      </div>
    </details>
  );

  if (!step) {
    return (
      <aside class="sg-inspector" aria-label="Step inspector">
        <div class="sg-inspector-section">
          <p class="sg-muted-hint">Select or add a step to inspect and edit its details.</p>
        </div>
        {guideSettingsBlock}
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
      <div class="sg-inspector-section">
        <div class="sg-section-row">
          <h2 class="sg-panel-heading">Step Details</h2>
          {onPolishStepWithAi ? (
            <button
              type="button"
              class="sg-btn sg-btn-ghost sg-btn-xs"
              disabled={aiBusy}
              title="Polish step title and notes with optional AI Assist"
              onClick={onPolishStepWithAi}
            >
              {aiBusy ? 'Polishing...' : 'AI Polish'}
            </button>
          ) : null}
        </div>

        <label class="sg-field">
          <span class="sg-field-label">Step title</span>
          <input
            type="text"
            class="sg-input"
            value={step.title}
            onInput={e => {
              const title = (e.currentTarget as HTMLInputElement).value;
              updateStepTyping(prev => ({ ...prev, title }));
            }}
            onKeyDown={e => {
              if (e.isComposing || e.keyCode === 229) return;
            }}
          />
        </label>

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
            <option value="image">Screenshot + Annotations</option>
            <option value="note">Editorial Note / Checklist</option>
            <option value="code">Code / Terminal Command</option>
            <option value="diagram">SVG Diagram</option>
          </select>
        </label>

        <label class="sg-field">
          <span class="sg-field-label">Notes (Safe Markdown)</span>
          <textarea
            class="sg-textarea"
            rows={4}
            value={step.bodyMarkdown ?? ''}
            placeholder="Explain what to do. Supports **bold**, `code`, and - [ ] checklists."
            onInput={e => {
              const bodyMarkdown = (e.currentTarget as HTMLTextAreaElement).value;
              updateStepTyping(prev => ({ ...prev, bodyMarkdown }));
            }}
          />
        </label>

        <details class="sg-details" open={Boolean(step.callout)}>
          <summary class="sg-details-summary">
            Callout banner {step.callout ? `(${step.callout.tone})` : ''}
          </summary>
          <div class="sg-details-body">
            <div class="sg-inline-row">
              <select
                class="sg-select sg-input-full"
                aria-label="Callout tone"
                value={step.callout?.tone ?? 'none'}
                onChange={e => {
                  const val = (e.currentTarget as HTMLSelectElement).value;
                  if (val === 'none') {
                    onUpdateStep(prev => ({ ...prev, callout: undefined }));
                  } else {
                    onUpdateStep(prev => ({
                      ...prev,
                      callout: {
                        tone: val as CalloutTone,
                        text: prev.callout?.text || 'Important detail for this step.',
                      },
                    }));
                  }
                }}
              >
                <option value="none">None</option>
                <option value="info">Info</option>
                <option value="tip">Tip</option>
                <option value="warning">Warning</option>
              </select>
            </div>
            {step.callout ? (
              <input
                type="text"
                class="sg-input"
                aria-label="Callout text"
                value={step.callout.text}
                onInput={e => {
                  const text = (e.currentTarget as HTMLInputElement).value;
                  updateStepTyping(prev =>
                    prev.callout ? { ...prev, callout: { ...prev.callout, text } } : prev
                  );
                }}
              />
            ) : null}
          </div>
        </details>
      </div>

      {step.kind === 'image' && step.media ? (
        <div class="sg-inspector-section">
          <h3 class="sg-panel-subheading">Screenshot & Privacy</h3>
          <p class="sg-meta-line">
            {step.media.width} × {step.media.height} px · {step.media.mimeType.replace('image/', '').toUpperCase()}
          </p>
          <div class="sg-stack-actions">
            <button type="button" class="sg-btn sg-btn-sm" onClick={onReplaceScreenshot}>
              Replace Screenshot (Keep Annotations)
            </button>
            {unbakedRedactionCount > 0 ? (
              <button
                type="button"
                class="sg-btn sg-btn-warn sg-btn-sm"
                disabled={bakingRedactions}
                onClick={onBakeStepRedactions}
              >
                {bakingRedactions
                  ? 'Baking pixels...'
                  : `Bake ${unbakedRedactionCount} Redaction${unbakedRedactionCount > 1 ? 's' : ''} Permanently`}
              </button>
            ) : step.media.redactionsBaked ? (
              <span class="sg-baked-badge">✓ PII redactions baked into pixels</span>
            ) : null}
          </div>
        </div>
      ) : null}

      {step.kind === 'code' ? (
        <div class="sg-inspector-section">
          <h3 class="sg-panel-subheading">Code Block</h3>
          <label class="sg-field">
            <span class="sg-field-label">Language</span>
            <input
              type="text"
              class="sg-input"
              value={step.codeBlock?.language ?? 'bash'}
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
          </label>
          <label class="sg-field">
            <span class="sg-field-label">Caption</span>
            <input
              type="text"
              class="sg-input"
              value={step.codeBlock?.caption ?? ''}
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
          </label>
          <label class="sg-field">
            <span class="sg-field-label">Code</span>
            <textarea
              class="sg-textarea sg-mono"
              rows={6}
              value={step.codeBlock?.code ?? ''}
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
          </label>
        </div>
      ) : null}

      {step.kind === 'diagram' ? (
        <div class="sg-inspector-section">
          <h3 class="sg-panel-subheading">SVG Diagram Markup</h3>
          <label class="sg-field">
            <span class="sg-field-label">Sanitized SVG</span>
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
        </div>
      ) : null}

      {selectedAnn ? (
        <div class="sg-inspector-section">
          <div class="sg-section-row">
            <h3 class="sg-panel-subheading">Selected: {selectedAnn.type}</h3>
            <button
              type="button"
              class="sg-btn sg-btn-danger sg-btn-xs"
              onClick={() => onDeleteAnnotation(selectedAnn.id)}
            >
              Delete
            </button>
          </div>

          {selectedAnn.type === 'hotspot' ? (
            <>
              <label class="sg-field">
                <span class="sg-field-label">Tooltip label</span>
                <input
                  type="text"
                  class="sg-input"
                  value={selectedAnn.label ?? ''}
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

          {selectedAnn.type === 'highlight' || selectedAnn.type === 'arrow' ? (
            <label class="sg-field">
              <span class="sg-field-label">Color</span>
              <select
                class="sg-select sg-input-full"
                value={selectedAnn.color ?? 'accent'}
                onChange={e => {
                  const color = (e.currentTarget as HTMLSelectElement).value as AnnotationColor;
                  updateAnnotation(a =>
                    a.type === 'highlight' || a.type === 'arrow' ? { ...a, color } : a
                  );
                }}
              >
                <option value="accent">Accent</option>
                <option value="amber">Amber</option>
                <option value="green">Green</option>
                <option value="red">Red</option>
              </select>
            </label>
          ) : null}

          {selectedAnn.type === 'redaction' ? (
            <>
              <label class="sg-field">
                <span class="sg-field-label">Redaction style</span>
                <select
                  class="sg-select sg-input-full"
                  value={selectedAnn.mode}
                  onChange={e => {
                    const mode = (e.currentTarget as HTMLSelectElement).value as RedactionMode;
                    updateAnnotation(a => (a.type === 'redaction' ? { ...a, mode } : a));
                  }}
                >
                  <option value="pixelate">Pixelate (Irreversible block average)</option>
                  <option value="solid">Solid Mask (Opaque block)</option>
                  <option value="blur">Destructive Blur (Downsampled)</option>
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
        </div>
      ) : null}

      {step.kind === 'image' || step.annotations.length > 0 ? (
        <div class="sg-inspector-section">
          <h3 class="sg-panel-subheading">Annotations ({step.annotations.length})</h3>
          {step.annotations.length === 0 ? (
            <p class="sg-muted-hint">
              No annotations yet. Pick a tool above to mark up this screenshot.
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
        </div>
      ) : null}

      {guideSettingsBlock}
    </aside>
  );
}
