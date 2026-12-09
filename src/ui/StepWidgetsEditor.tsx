import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { isSafeHref } from '../core/safeMarkdown.js';
import {
  ATTACHMENT_WARN_BYTES,
  type StepItem,
  type StepWidget,
  type StepWidgetType,
  extractTemplatePlaceholders,
  formatBytes,
  nextWidgetId,
} from '../core/schema.js';
import { readFileAsAttachmentData } from '../media/imageCodec.js';

export interface StepWidgetsEditorProps {
  step: StepItem;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onUpdateStep: (updater: (step: StepItem) => StepItem) => void;
  onUpdateStepTyping: (updater: (step: StepItem) => StepItem) => void;
}

const WIDGET_META: ReadonlyArray<{
  type: StepWidgetType;
  label: string;
  shortLabel: string;
}> = [
  { type: 'attachment', label: 'File Download', shortLabel: '+ File' },
  { type: 'checklist', label: 'Checklist', shortLabel: '+ Checklist' },
  { type: 'templateText', label: 'Copyable Message', shortLabel: '+ Message' },
  { type: 'quiz', label: 'Knowledge Check', shortLabel: '+ Quiz' },
  { type: 'accordion', label: 'FAQ / Details', shortLabel: '+ FAQ' },
  { type: 'links', label: 'Quick Links', shortLabel: '+ Links' },
];

function widgetTitle(widget: StepWidget): string {
  switch (widget.type) {
    case 'attachment':
      return widget.filename || 'File Download';
    case 'checklist':
      return widget.heading?.trim() || `Checklist (${widget.items.length})`;
    case 'templateText':
      return widget.title.trim() || 'Copyable Message';
    case 'quiz':
      return 'Knowledge Check';
    case 'accordion':
      return `FAQ / Details (${widget.items.length})`;
    case 'links':
      return widget.heading?.trim() || `Quick Links (${widget.items.length})`;
  }
}

function createDefaultWidget(
  type: StepWidgetType,
  existing: readonly StepWidget[]
): StepWidget {
  const id = nextWidgetId(existing);
  switch (type) {
    case 'attachment':
      return {
        id,
        type: 'attachment',
        filename: '',
        mimeType: 'application/octet-stream',
        sizeBytes: 0,
        dataUrl: '',
        description: '',
      };
    case 'checklist':
      return {
        id,
        type: 'checklist',
        heading: 'Action Checklist',
        items: [
          { id: `${id}-1`, text: 'Verify required fields', checked: false },
          { id: `${id}-2`, text: 'Save and confirm', checked: false },
        ],
      };
    case 'templateText':
      return {
        id,
        type: 'templateText',
        title: 'Approval Request Message',
        body: 'Hi {{Manager Name}},\n\nPlease review my request for {{Item or Trip}}.\n\nThanks!',
        placeholders: ['Manager Name', 'Item or Trip'],
      };
    case 'quiz':
      return {
        id,
        type: 'quiz',
        question: 'Which option should you choose first?',
        options: [
          { id: `${id}-a`, label: 'Option A (Recommended)' },
          { id: `${id}-b`, label: 'Option B' },
        ],
        correctOptionId: `${id}-a`,
        explanation: 'Option A ensures the workflow completes without extra review.',
      };
    case 'accordion':
      return {
        id,
        type: 'accordion',
        items: [
          {
            id: `${id}-1`,
            title: 'Need help or an exception?',
            bodyMarkdown: 'Contact your team lead or check the internal policy notes.',
          },
        ],
      };
    case 'links':
      return {
        id,
        type: 'links',
        heading: 'Helpful Links',
        items: [
          {
            id: `${id}-1`,
            label: 'Open Help Portal',
            url: 'https://stepguide.studio',
          },
        ],
      };
  }
}

export function StepWidgetsEditor({
  step,
  collapsed = false,
  onToggleCollapse,
  onUpdateStep,
  onUpdateStepTyping,
}: StepWidgetsEditorProps): JSX.Element {
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});

  const widgets = step.widgets ?? [];

  const updateWidget = (
    widgetId: string,
    updater: (w: StepWidget) => StepWidget,
    typing = false
  ) => {
    const apply = typing ? onUpdateStepTyping : onUpdateStep;
    apply(prev => ({
      ...prev,
      widgets: (prev.widgets ?? []).map(w => (w.id === widgetId ? updater(w) : w)),
    }));
  };

  const addWidget = (type: StepWidgetType) => {
    setUploadError(null);
    const created = createDefaultWidget(type, widgets);
    onUpdateStep(prev => ({
      ...prev,
      widgets: [...(prev.widgets ?? []), created],
    }));
    setPickerOpen(false);
    setCollapsedIds(prev => ({ ...prev, [created.id]: false }));
  };

  const moveWidget = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= widgets.length) return;
    onUpdateStep(prev => {
      const list = [...(prev.widgets ?? [])];
      const [moved] = list.splice(index, 1);
      if (!moved) return prev;
      list.splice(target, 0, moved);
      return { ...prev, widgets: list };
    });
  };

  const removeWidget = (widgetId: string) => {
    onUpdateStep(prev => {
      const next = (prev.widgets ?? []).filter(w => w.id !== widgetId);
      return {
        ...prev,
        widgets: next.length > 0 ? next : undefined,
      };
    });
  };

  const handleAttachmentFile = async (widgetId: string, file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    try {
      const data = await readFileAsAttachmentData(file);
      updateWidget(widgetId, w =>
        w.type === 'attachment'
          ? {
              ...w,
              filename: data.filename,
              mimeType: data.mimeType,
              sizeBytes: data.sizeBytes,
              dataUrl: data.dataUrl,
            }
          : w
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to read selected attachment file.'
      );
    }
  };

  return (
    <section class="sg-inspector-card" aria-label="Step widgets">
      <div class="sg-inspector-card-head">
        {onToggleCollapse ? (
          <button
            type="button"
            class="sg-inspector-fold-btn"
            aria-expanded={!collapsed}
            aria-controls="sg-insp-body-widgets"
            onClick={onToggleCollapse}
          >
            <span
              class={collapsed ? 'sg-fold-chevron sg-fold-chevron-closed' : 'sg-fold-chevron'}
              aria-hidden="true"
            >
              ▾
            </span>
            <span class="sg-inspector-card-title-text">Step Widgets</span>
            {widgets.length > 0 ? (
              <span class="sg-inspector-count-chip">{widgets.length}</span>
            ) : null}
          </button>
        ) : (
          <h3 class="sg-inspector-card-title">
            <span>Step Widgets</span>
          </h3>
        )}
        <div class="sg-inspector-head-actions">
          {!onToggleCollapse && widgets.length > 0 ? (
            <span class="sg-inspector-count-chip">{widgets.length}</span>
          ) : null}
          <button
            type="button"
            class="sg-btn sg-btn-secondary sg-btn-xs"
            aria-expanded={pickerOpen}
            onClick={() => {
              if (collapsed && onToggleCollapse) {
                onToggleCollapse();
                setPickerOpen(true);
              } else {
                setPickerOpen(prev => !prev);
              }
            }}
          >
            + Add Widget
          </button>
        </div>
      </div>

      {!collapsed ? (
        <div id="sg-insp-body-widgets" class="sg-inspector-card-body">
        {pickerOpen ? (
          <div class="sg-widget-picker" role="group" aria-label="Choose widget type">
            {WIDGET_META.map(meta => (
              <button
                key={meta.type}
                type="button"
                class="sg-btn sg-btn-xs sg-widget-pick-btn"
                onClick={() => addWidget(meta.type)}
              >
                {meta.shortLabel}
              </button>
            ))}
          </div>
        ) : null}

        {uploadError ? (
          <p class="sg-widget-error" role="alert">
            {uploadError}
          </p>
        ) : null}

        {widgets.length === 0 ? (
          <p class="sg-muted-hint" style={{ margin: 0 }}>
            Add a file download, interactive checklist, copyable message, mini quiz, FAQ accordion, or quick links.
          </p>
        ) : (
          <div class="sg-widget-edit-list">
            {widgets.map((widget, wIdx) => {
              const isCollapsed = Boolean(collapsedIds[widget.id]);
              return (
                <div key={widget.id} class="sg-widget-edit-card">
                  <div class="sg-widget-edit-head">
                    <button
                      type="button"
                      class="sg-widget-collapse-btn"
                      aria-expanded={!isCollapsed}
                      onClick={() =>
                        setCollapsedIds(prev => ({
                          ...prev,
                          [widget.id]: !isCollapsed,
                        }))
                      }
                    >
                      <span class="sg-widget-type-tag">{widget.type}</span>
                      <span class="sg-widget-head-title">{widgetTitle(widget)}</span>
                    </button>
                    <div class="sg-inline-row" style={{ gap: '2px' }}>
                      <button
                        type="button"
                        class="sg-icon-btn"
                        aria-label={`Move ${widget.type} widget up`}
                        disabled={wIdx === 0}
                        onClick={() => moveWidget(wIdx, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        class="sg-icon-btn"
                        aria-label={`Move ${widget.type} widget down`}
                        disabled={wIdx === widgets.length - 1}
                        onClick={() => moveWidget(wIdx, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        class="sg-icon-btn sg-icon-btn-danger"
                        aria-label={`Remove ${widget.type} widget`}
                        onClick={() => removeWidget(widget.id)}
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  {!isCollapsed ? (
                    <div class="sg-widget-edit-body">
                      {widget.type === 'attachment' ? (
                        <>
                          <input
                            ref={el => {
                              fileInputsRef.current[widget.id] = el;
                            }}
                            type="file"
                            class="visually-hidden"
                            aria-label="Choose attachment file"
                            onChange={e => {
                              const input = e.currentTarget as HTMLInputElement;
                              const file = input.files?.[0];
                              void handleAttachmentFile(widget.id, file);
                              input.value = '';
                            }}
                          />
                          <div
                            class="sg-attachment-dropzone"
                            onDragOver={e => {
                              e.preventDefault();
                            }}
                            onDrop={e => {
                              e.preventDefault();
                              const file = e.dataTransfer?.files?.[0];
                              void handleAttachmentFile(widget.id, file);
                            }}
                          >
                            {widget.dataUrl ? (
                              <div class="sg-attachment-meta-row">
                                <div class="sg-attachment-file-info">
                                  <strong>{widget.filename}</strong>
                                  <small>{formatBytes(widget.sizeBytes)}</small>
                                </div>
                                <button
                                  type="button"
                                  class="sg-btn sg-btn-secondary sg-btn-xs"
                                  onClick={() => fileInputsRef.current[widget.id]?.click()}
                                >
                                  Replace File
                                </button>
                              </div>
                            ) : (
                              <div class="sg-attachment-empty">
                                <p class="sg-muted-hint" style={{ margin: '0 0 6px' }}>
                                  Drop a PDF, spreadsheet, form, or template here.
                                </p>
                                <button
                                  type="button"
                                  class="sg-btn sg-btn-primary sg-btn-xs"
                                  onClick={() => fileInputsRef.current[widget.id]?.click()}
                                >
                                  Choose Attachment File
                                </button>
                              </div>
                            )}
                          </div>
                          {widget.sizeBytes > ATTACHMENT_WARN_BYTES ? (
                            <p class="sg-widget-warn" role="note">
                              File is {formatBytes(widget.sizeBytes)}. Keep attachments under 2 MB so single-file HTML exports stay compact.
                            </p>
                          ) : null}
                          <label class="sg-field" style={{ marginBottom: 0 }}>
                            <span class="sg-field-label">Description (optional)</span>
                            <input
                              type="text"
                              class="sg-input"
                              value={widget.description ?? ''}
                              placeholder="e.g. Q4 Travel Expense Excel Template"
                              onInput={e => {
                                const description = (e.currentTarget as HTMLInputElement).value;
                                updateWidget(
                                  widget.id,
                                  w => (w.type === 'attachment' ? { ...w, description } : w),
                                  true
                                );
                              }}
                            />
                          </label>
                        </>
                      ) : null}

                      {widget.type === 'checklist' ? (
                        <>
                          <label class="sg-field">
                            <span class="sg-field-label">Heading (optional)</span>
                            <input
                              type="text"
                              class="sg-input"
                              value={widget.heading ?? ''}
                              placeholder="Action Checklist"
                              onInput={e => {
                                const heading = (e.currentTarget as HTMLInputElement).value;
                                updateWidget(
                                  widget.id,
                                  w => (w.type === 'checklist' ? { ...w, heading } : w),
                                  true
                                );
                              }}
                            />
                          </label>
                          <div class="sg-widget-rows">
                            {widget.items.map((item, idx) => (
                              <div key={item.id} class="sg-inline-row">
                                <input
                                  type="checkbox"
                                  aria-label={`Default checked for item ${idx + 1}`}
                                  checked={Boolean(item.checked)}
                                  onChange={e => {
                                    const checked = (e.currentTarget as HTMLInputElement).checked;
                                    updateWidget(widget.id, w =>
                                      w.type === 'checklist'
                                        ? {
                                            ...w,
                                            items: w.items.map(it =>
                                              it.id === item.id ? { ...it, checked } : it
                                            ),
                                          }
                                        : w
                                    );
                                  }}
                                />
                                <input
                                  type="text"
                                  class="sg-input"
                                  aria-label={`Checklist item ${idx + 1}`}
                                  value={item.text}
                                  placeholder="Checklist item..."
                                  onInput={e => {
                                    const text = (e.currentTarget as HTMLInputElement).value;
                                    updateWidget(
                                      widget.id,
                                      w =>
                                        w.type === 'checklist'
                                          ? {
                                              ...w,
                                              items: w.items.map(it =>
                                                it.id === item.id ? { ...it, text } : it
                                              ),
                                            }
                                          : w,
                                      true
                                    );
                                  }}
                                />
                                <button
                                  type="button"
                                  class="sg-icon-btn sg-icon-btn-danger"
                                  aria-label={`Remove checklist item ${idx + 1}`}
                                  disabled={widget.items.length <= 1}
                                  onClick={() => {
                                    updateWidget(widget.id, w =>
                                      w.type === 'checklist'
                                        ? {
                                            ...w,
                                            items: w.items.filter(it => it.id !== item.id),
                                          }
                                        : w
                                    );
                                  }}
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                          </div>
                          <button
                            type="button"
                            class="sg-btn sg-btn-secondary sg-btn-xs"
                            onClick={() => {
                              updateWidget(widget.id, w =>
                                w.type === 'checklist'
                                  ? {
                                      ...w,
                                      items: [
                                        ...w.items,
                                        {
                                          id: `chk-${Date.now().toString(36)}-${w.items.length + 1}`,
                                          text: 'New checklist item',
                                          checked: false,
                                        },
                                      ],
                                    }
                                  : w
                              );
                            }}
                          >
                            + Add Item
                          </button>
                        </>
                      ) : null}

                      {widget.type === 'templateText' ? (
                        <>
                          <label class="sg-field">
                            <span class="sg-field-label">Card title</span>
                            <input
                              type="text"
                              class="sg-input"
                              value={widget.title}
                              placeholder="Approval Request Message"
                              onInput={e => {
                                const title = (e.currentTarget as HTMLInputElement).value;
                                updateWidget(
                                  widget.id,
                                  w => (w.type === 'templateText' ? { ...w, title } : w),
                                  true
                                );
                              }}
                            />
                          </label>
                          <label class="sg-field">
                            <span class="sg-field-label">
                              Message text (use {'{{Field}}'} for fillable inputs)
                            </span>
                            <textarea
                              class="sg-textarea"
                              rows={4}
                              value={widget.body}
                              onInput={e => {
                                const body = (e.currentTarget as HTMLTextAreaElement).value;
                                const detected = extractTemplatePlaceholders(body);
                                updateWidget(
                                  widget.id,
                                  w =>
                                    w.type === 'templateText'
                                      ? {
                                          ...w,
                                          body,
                                          placeholders: detected.length > 0 ? detected : undefined,
                                        }
                                      : w,
                                  true
                                );
                              }}
                            />
                          </label>
                          {(widget.placeholders?.length ?? 0) > 0 ? (
                            <div class="sg-widget-chips-row">
                              {widget.placeholders!.map(p => (
                                <span key={p} class="sg-meta-chip">
                                  {p}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </>
                      ) : null}

                      {widget.type === 'quiz' ? (
                        <>
                          <label class="sg-field">
                            <span class="sg-field-label">Question</span>
                            <input
                              type="text"
                              class="sg-input"
                              value={widget.question}
                              onInput={e => {
                                const question = (e.currentTarget as HTMLInputElement).value;
                                updateWidget(
                                  widget.id,
                                  w => (w.type === 'quiz' ? { ...w, question } : w),
                                  true
                                );
                              }}
                            />
                          </label>
                          <div class="sg-field">
                            <span class="sg-field-label">Options (mark the correct answer)</span>
                            <div class="sg-widget-rows">
                              {widget.options.map((opt, idx) => (
                                <div key={opt.id} class="sg-inline-row">
                                  <input
                                    type="radio"
                                    name={`quiz-correct-${widget.id}`}
                                    aria-label={`Mark option ${idx + 1} as correct`}
                                    checked={widget.correctOptionId === opt.id}
                                    onChange={() => {
                                      updateWidget(widget.id, w =>
                                        w.type === 'quiz' ? { ...w, correctOptionId: opt.id } : w
                                      );
                                    }}
                                  />
                                  <input
                                    type="text"
                                    class="sg-input"
                                    aria-label={`Quiz option ${idx + 1}`}
                                    value={opt.label}
                                    onInput={e => {
                                      const label = (e.currentTarget as HTMLInputElement).value;
                                      updateWidget(
                                        widget.id,
                                        w =>
                                          w.type === 'quiz'
                                            ? {
                                                ...w,
                                                options: w.options.map(o =>
                                                  o.id === opt.id ? { ...o, label } : o
                                                ),
                                              }
                                            : w,
                                        true
                                      );
                                    }}
                                  />
                                  <button
                                    type="button"
                                    class="sg-icon-btn sg-icon-btn-danger"
                                    aria-label={`Remove option ${idx + 1}`}
                                    disabled={widget.options.length <= 2}
                                    onClick={() => {
                                      updateWidget(widget.id, w => {
                                        if (w.type !== 'quiz') return w;
                                        const nextOpts = w.options.filter(o => o.id !== opt.id);
                                        const nextCorrect = nextOpts.some(
                                          o => o.id === w.correctOptionId
                                        )
                                          ? w.correctOptionId
                                          : (nextOpts[0]?.id ?? '');
                                        return {
                                          ...w,
                                          options: nextOpts,
                                          correctOptionId: nextCorrect,
                                        };
                                      });
                                    }}
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                          {widget.options.length < 4 ? (
                            <button
                              type="button"
                              class="sg-btn sg-btn-secondary sg-btn-xs"
                              style={{ marginBottom: '8px' }}
                              onClick={() => {
                                updateWidget(widget.id, w =>
                                  w.type === 'quiz'
                                    ? {
                                        ...w,
                                        options: [
                                          ...w.options,
                                          {
                                            id: `opt-${Date.now().toString(36)}-${w.options.length + 1}`,
                                            label: `Option ${w.options.length + 1}`,
                                          },
                                        ],
                                      }
                                    : w
                                );
                              }}
                            >
                              + Add Option
                            </button>
                          ) : null}
                          <label class="sg-field" style={{ marginBottom: 0 }}>
                            <span class="sg-field-label">Explanation (optional)</span>
                            <input
                              type="text"
                              class="sg-input"
                              value={widget.explanation ?? ''}
                              placeholder="Why this answer is right..."
                              onInput={e => {
                                const explanation = (e.currentTarget as HTMLInputElement).value;
                                updateWidget(
                                  widget.id,
                                  w => (w.type === 'quiz' ? { ...w, explanation } : w),
                                  true
                                );
                              }}
                            />
                          </label>
                        </>
                      ) : null}

                      {widget.type === 'accordion' ? (
                        <>
                          <div class="sg-widget-rows">
                            {widget.items.map((item, idx) => (
                              <div key={item.id} class="sg-choice-edit-row">
                                <div class="sg-inline-row">
                                  <input
                                    type="text"
                                    class="sg-input"
                                    aria-label={`FAQ title ${idx + 1}`}
                                    value={item.title}
                                    placeholder="Question or section title"
                                    onInput={e => {
                                      const title = (e.currentTarget as HTMLInputElement).value;
                                      updateWidget(
                                        widget.id,
                                        w =>
                                          w.type === 'accordion'
                                            ? {
                                                ...w,
                                                items: w.items.map(it =>
                                                  it.id === item.id ? { ...it, title } : it
                                                ),
                                              }
                                            : w,
                                        true
                                      );
                                    }}
                                  />
                                  <button
                                    type="button"
                                    class="sg-icon-btn sg-icon-btn-danger"
                                    aria-label={`Remove FAQ item ${idx + 1}`}
                                    disabled={widget.items.length <= 1}
                                    onClick={() => {
                                      updateWidget(widget.id, w =>
                                        w.type === 'accordion'
                                          ? {
                                              ...w,
                                              items: w.items.filter(it => it.id !== item.id),
                                            }
                                          : w
                                      );
                                    }}
                                  >
                                    ×
                                  </button>
                                </div>
                                <textarea
                                  class="sg-textarea"
                                  rows={2}
                                  aria-label={`FAQ details ${idx + 1}`}
                                  value={item.bodyMarkdown}
                                  placeholder="Answer or extra details..."
                                  onInput={e => {
                                    const bodyMarkdown = (e.currentTarget as HTMLTextAreaElement)
                                      .value;
                                    updateWidget(
                                      widget.id,
                                      w =>
                                        w.type === 'accordion'
                                          ? {
                                              ...w,
                                              items: w.items.map(it =>
                                                it.id === item.id ? { ...it, bodyMarkdown } : it
                                              ),
                                            }
                                          : w,
                                      true
                                    );
                                  }}
                                />
                              </div>
                            ))}
                          </div>
                          <button
                            type="button"
                            class="sg-btn sg-btn-secondary sg-btn-xs"
                            onClick={() => {
                              updateWidget(widget.id, w =>
                                w.type === 'accordion'
                                  ? {
                                      ...w,
                                      items: [
                                        ...w.items,
                                        {
                                          id: `acc-${Date.now().toString(36)}-${w.items.length + 1}`,
                                          title: 'Additional question',
                                          bodyMarkdown: 'Add answer details here.',
                                        },
                                      ],
                                    }
                                  : w
                              );
                            }}
                          >
                            + Add FAQ Item
                          </button>
                        </>
                      ) : null}

                      {widget.type === 'links' ? (
                        <>
                          <label class="sg-field">
                            <span class="sg-field-label">Heading (optional)</span>
                            <input
                              type="text"
                              class="sg-input"
                              value={widget.heading ?? ''}
                              placeholder="Helpful Links"
                              onInput={e => {
                                const heading = (e.currentTarget as HTMLInputElement).value;
                                updateWidget(
                                  widget.id,
                                  w => (w.type === 'links' ? { ...w, heading } : w),
                                  true
                                );
                              }}
                            />
                          </label>
                          <div class="sg-widget-rows">
                            {widget.items.map((item, idx) => {
                              const urlUnsafe = item.url.trim() !== '' && !isSafeHref(item.url);
                              return (
                                <div key={item.id} class="sg-choice-edit-row">
                                  <div class="sg-inline-row">
                                    <input
                                      type="text"
                                      class="sg-input"
                                      aria-label={`Link ${idx + 1} label`}
                                      value={item.label}
                                      placeholder="Button label"
                                      onInput={e => {
                                        const label = (e.currentTarget as HTMLInputElement).value;
                                        updateWidget(
                                          widget.id,
                                          w =>
                                            w.type === 'links'
                                              ? {
                                                  ...w,
                                                  items: w.items.map(it =>
                                                    it.id === item.id ? { ...it, label } : it
                                                  ),
                                                }
                                              : w,
                                          true
                                        );
                                      }}
                                    />
                                    <button
                                      type="button"
                                      class="sg-icon-btn sg-icon-btn-danger"
                                      aria-label={`Remove link ${idx + 1}`}
                                      disabled={widget.items.length <= 1}
                                      onClick={() => {
                                        updateWidget(widget.id, w =>
                                          w.type === 'links'
                                            ? {
                                                ...w,
                                                items: w.items.filter(it => it.id !== item.id),
                                              }
                                            : w
                                        );
                                      }}
                                    >
                                      ×
                                    </button>
                                  </div>
                                  <input
                                    type="url"
                                    class="sg-input sg-mono"
                                    aria-label={`Link ${idx + 1} URL`}
                                    aria-invalid={urlUnsafe ? 'true' : undefined}
                                    value={item.url}
                                    placeholder="https://... or mailto:..."
                                    onInput={e => {
                                      const url = (e.currentTarget as HTMLInputElement).value;
                                      updateWidget(
                                        widget.id,
                                        w =>
                                          w.type === 'links'
                                            ? {
                                                ...w,
                                                items: w.items.map(it =>
                                                  it.id === item.id ? { ...it, url } : it
                                                ),
                                              }
                                            : w,
                                        true
                                      );
                                    }}
                                    onKeyDown={e => {
                                      if (e.isComposing || e.keyCode === 229) return;
                                    }}
                                  />
                                  {urlUnsafe ? (
                                    <small class="sg-widget-error">
                                      Use an https://, http://, or mailto: link.
                                    </small>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            class="sg-btn sg-btn-secondary sg-btn-xs"
                            onClick={() => {
                              updateWidget(widget.id, w =>
                                w.type === 'links'
                                  ? {
                                      ...w,
                                      items: [
                                        ...w.items,
                                        {
                                          id: `lnk-${Date.now().toString(36)}-${w.items.length + 1}`,
                                          label: 'Open Portal',
                                          url: 'https://stepguide.studio',
                                        },
                                      ],
                                    }
                                  : w
                              );
                            }}
                          >
                            + Add Link
                          </button>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
        </div>
      ) : null}
    </section>
  );
}
