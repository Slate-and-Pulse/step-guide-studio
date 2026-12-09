import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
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

export interface InlineStepWidgetsEditorProps {
  step: StepItem;
  onUpdateStep: (updater: (step: StepItem) => StepItem) => void;
  onUpdateStepTyping: (updater: (step: StepItem) => StepItem) => void;
  onAddCallout?: () => void;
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

function widgetTypeLabel(type: StepWidgetType): string {
  return WIDGET_META.find(m => m.type === type)?.label ?? type;
}

function fileBadgeLabel(filename: string, mimeType: string): string {
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < filename.length - 1) {
    return filename.slice(dotIdx + 1).toUpperCase().slice(0, 6);
  }
  if (mimeType.includes('pdf')) return 'PDF';
  if (mimeType.includes('sheet') || mimeType.includes('excel')) return 'XLSX';
  if (mimeType.includes('word') || mimeType.includes('document')) return 'DOCX';
  if (mimeType.includes('csv')) return 'CSV';
  if (mimeType.includes('calendar')) return 'ICS';
  return 'FILE';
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

export function InlineStepWidgetsEditor({
  step,
  onUpdateStep,
  onUpdateStepTyping,
  onAddCallout,
}: InlineStepWidgetsEditorProps): JSX.Element {
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pendingFocusKey, setPendingFocusKey] = useState<string | null>(null);
  const fileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});
  const focusRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const widgets = step.widgets ?? [];

  useEffect(() => {
    setPickerOpen(false);
    setUploadError(null);
  }, [step.id]);

  useLayoutEffect(() => {
    if (!pendingFocusKey) return;
    const target = focusRefs.current[pendingFocusKey];
    if (target) {
      target.focus();
      const end = target.value.length;
      try {
        target.setSelectionRange(end, end);
      } catch {
        // Ignore
      }
      setPendingFocusKey(null);
    }
  }, [pendingFocusKey, widgets]);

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

  const renderCardActions = (widget: StepWidget, wIdx: number): JSX.Element => (
    <div class="sg-wdg-stage-bar">
      <span class="sg-wdg-stage-type-pill">{widgetTypeLabel(widget.type)}</span>
      <div class="sg-wdg-stage-controls">
        <button
          type="button"
          class="sg-icon-btn"
          aria-label={`Move ${widget.type} widget up`}
          title="Move up"
          disabled={wIdx === 0}
          onClick={() => moveWidget(wIdx, -1)}
        >
          ↑
        </button>
        <button
          type="button"
          class="sg-icon-btn"
          aria-label={`Move ${widget.type} widget down`}
          title="Move down"
          disabled={wIdx === widgets.length - 1}
          onClick={() => moveWidget(wIdx, 1)}
        >
          ↓
        </button>
        <button
          type="button"
          class="sg-icon-btn sg-icon-btn-danger"
          aria-label={`Remove ${widget.type} widget`}
          title="Delete widget"
          onClick={() => removeWidget(widget.id)}
        >
          ×
        </button>
      </div>
    </div>
  );

  return (
    <div class="sg-stage-widgets-section" data-testid="stage-widgets-editor">
      {uploadError ? (
        <p class="sg-widget-error" role="alert">
          {uploadError}
        </p>
      ) : null}

      {widgets.length > 0 ? (
        <div class="sg-step-widgets sg-step-widgets-editable">
          {widgets.map((widget, wIdx) => {
            if (widget.type === 'checklist') {
              const doneCount = widget.items.filter(it => it.checked && it.text.trim()).length;
              return (
                <div
                  key={widget.id}
                  class="sg-wdg-card sg-wdg-checklist sg-wdg-stage-card"
                  data-widget-id={widget.id}
                >
                  {renderCardActions(widget, wIdx)}
                  <div class="sg-wdg-card-head">
                    <input
                      type="text"
                      class="sg-wdg-inline-title"
                      aria-label="Checklist heading"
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
                    <span class="sg-task-progress-pill">
                      {doneCount}/{widget.items.length}
                    </span>
                  </div>
                  <div class="sg-wdg-check-list sg-wdg-check-list-edit">
                    {widget.items.map((item, idx) => {
                      const focusKey = `${widget.id}:chk:${item.id}`;
                      return (
                        <div key={item.id} class="sg-wdg-inline-row">
                          <input
                            type="checkbox"
                            class="sg-check-input"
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
                            ref={el => {
                              focusRefs.current[focusKey] = el;
                            }}
                            type="text"
                            class="sg-wdg-inline-input"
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
                            onKeyDown={e => {
                              if (e.isComposing || e.keyCode === 229) return;
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const newId = `chk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
                                updateWidget(widget.id, w => {
                                  if (w.type !== 'checklist') return w;
                                  const nextItems = [...w.items];
                                  nextItems.splice(idx + 1, 0, {
                                    id: newId,
                                    text: '',
                                    checked: false,
                                  });
                                  return { ...w, items: nextItems };
                                });
                                setPendingFocusKey(`${widget.id}:chk:${newId}`);
                              } else if (
                                e.key === 'Backspace' &&
                                (e.currentTarget as HTMLInputElement).value === '' &&
                                widget.items.length > 1
                              ) {
                                e.preventDefault();
                                const prevItem = widget.items[idx - 1] ?? widget.items[idx + 1];
                                updateWidget(widget.id, w =>
                                  w.type === 'checklist'
                                    ? {
                                        ...w,
                                        items: w.items.filter(it => it.id !== item.id),
                                      }
                                    : w
                                );
                                if (prevItem) {
                                  setPendingFocusKey(`${widget.id}:chk:${prevItem.id}`);
                                }
                              }
                            }}
                          />
                          <button
                            type="button"
                            class="sg-icon-btn sg-icon-btn-danger sg-wdg-row-del"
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
                      );
                    })}
                  </div>
                  <div class="sg-wdg-stage-foot">
                    <button
                      type="button"
                      class="sg-btn sg-btn-ghost sg-btn-xs"
                      onClick={() => {
                        const newId = `chk-${Date.now().toString(36)}-${widget.items.length + 1}`;
                        updateWidget(widget.id, w =>
                          w.type === 'checklist'
                            ? {
                                ...w,
                                items: [...w.items, { id: newId, text: '', checked: false }],
                              }
                            : w
                        );
                        setPendingFocusKey(`${widget.id}:chk:${newId}`);
                      }}
                    >
                      + Add item
                    </button>
                    <span class="sg-wdg-kbd-hint">Press Enter for a new row</span>
                  </div>
                </div>
              );
            }

            if (widget.type === 'templateText') {
              const detected = extractTemplatePlaceholders(widget.body);
              return (
                <div
                  key={widget.id}
                  class="sg-wdg-card sg-wdg-template sg-wdg-stage-card"
                  data-widget-id={widget.id}
                >
                  {renderCardActions(widget, wIdx)}
                  <div class="sg-wdg-card-head">
                    <input
                      type="text"
                      class="sg-wdg-inline-title"
                      aria-label="Template title"
                      value={widget.title}
                      placeholder="Copyable Message Title"
                      onInput={e => {
                        const title = (e.currentTarget as HTMLInputElement).value;
                        updateWidget(
                          widget.id,
                          w => (w.type === 'templateText' ? { ...w, title } : w),
                          true
                        );
                      }}
                    />
                  </div>
                  <textarea
                    class="sg-wdg-inline-textarea sg-mono"
                    aria-label="Message template body"
                    rows={3}
                    value={widget.body}
                    placeholder="Write copyable text. Use {{Field Name}} to create live fill-in inputs for readers."
                    onInput={e => {
                      const body = (e.currentTarget as HTMLTextAreaElement).value;
                      const nextPlaceholders = extractTemplatePlaceholders(body);
                      updateWidget(
                        widget.id,
                        w =>
                          w.type === 'templateText'
                            ? {
                                ...w,
                                body,
                                placeholders:
                                  nextPlaceholders.length > 0 ? nextPlaceholders : undefined,
                              }
                            : w,
                        true
                      );
                    }}
                  />
                  <div class="sg-wdg-stage-foot">
                    {detected.length > 0 ? (
                      <div class="sg-widget-chips-row">
                        <span class="sg-wdg-kbd-hint">Reader fields:</span>
                        {detected.map(p => (
                          <span key={p} class="sg-meta-chip">
                            {`{{${p}}}`}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span class="sg-wdg-kbd-hint">
                        Tip: wrap words in {'{{Field Name}}'} to add live fill-in fields in Preview and exported HTML.
                      </span>
                    )}
                  </div>
                </div>
              );
            }

            if (widget.type === 'quiz') {
              return (
                <div
                  key={widget.id}
                  class="sg-wdg-card sg-wdg-quiz sg-wdg-stage-card"
                  data-widget-id={widget.id}
                >
                  {renderCardActions(widget, wIdx)}
                  <input
                    type="text"
                    class="sg-wdg-inline-title sg-wdg-quiz-title-input"
                    aria-label="Quiz question"
                    value={widget.question}
                    placeholder="Enter a knowledge check question..."
                    onInput={e => {
                      const question = (e.currentTarget as HTMLInputElement).value;
                      updateWidget(
                        widget.id,
                        w => (w.type === 'quiz' ? { ...w, question } : w),
                        true
                      );
                    }}
                  />
                  <div class="sg-wdg-quiz-options">
                    {widget.options.map((opt, idx) => {
                      const isCorrect = widget.correctOptionId === opt.id;
                      const focusKey = `${widget.id}:opt:${opt.id}`;
                      return (
                        <div
                          key={opt.id}
                          class={
                            isCorrect
                              ? 'sg-wdg-quiz-opt sg-wdg-quiz-opt-edit sg-wdg-quiz-opt-right'
                              : 'sg-wdg-quiz-opt sg-wdg-quiz-opt-edit'
                          }
                        >
                          <input
                            type="radio"
                            name={`stage-quiz-correct-${widget.id}`}
                            aria-label={`Mark option ${idx + 1} as correct`}
                            title="Mark as correct answer"
                            checked={isCorrect}
                            onChange={() => {
                              updateWidget(widget.id, w =>
                                w.type === 'quiz' ? { ...w, correctOptionId: opt.id } : w
                              );
                            }}
                          />
                          <input
                            ref={el => {
                              focusRefs.current[focusKey] = el;
                            }}
                            type="text"
                            class="sg-wdg-inline-input"
                            aria-label={`Quiz option ${idx + 1}`}
                            value={opt.label}
                            placeholder={`Option ${idx + 1}`}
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
                            onKeyDown={e => {
                              if (e.isComposing || e.keyCode === 229) return;
                              if (e.key === 'Enter' && widget.options.length < 4) {
                                e.preventDefault();
                                const newId = `opt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
                                updateWidget(widget.id, w => {
                                  if (w.type !== 'quiz' || w.options.length >= 4) return w;
                                  const nextOpts = [...w.options];
                                  nextOpts.splice(idx + 1, 0, { id: newId, label: '' });
                                  return { ...w, options: nextOpts };
                                });
                                setPendingFocusKey(`${widget.id}:opt:${newId}`);
                              } else if (
                                e.key === 'Backspace' &&
                                (e.currentTarget as HTMLInputElement).value === '' &&
                                widget.options.length > 2
                              ) {
                                e.preventDefault();
                                const prevOpt = widget.options[idx - 1] ?? widget.options[idx + 1];
                                updateWidget(widget.id, w => {
                                  if (w.type !== 'quiz') return w;
                                  const nextOpts = w.options.filter(o => o.id !== opt.id);
                                  const nextCorrect = nextOpts.some(o => o.id === w.correctOptionId)
                                    ? w.correctOptionId
                                    : (nextOpts[0]?.id ?? '');
                                  return {
                                    ...w,
                                    options: nextOpts,
                                    correctOptionId: nextCorrect,
                                  };
                                });
                                if (prevOpt) {
                                  setPendingFocusKey(`${widget.id}:opt:${prevOpt.id}`);
                                }
                              }
                            }}
                          />
                          {isCorrect ? (
                            <span class="sg-wdg-correct-tag">Correct</span>
                          ) : null}
                          <button
                            type="button"
                            class="sg-icon-btn sg-icon-btn-danger sg-wdg-row-del"
                            aria-label={`Remove option ${idx + 1}`}
                            disabled={widget.options.length <= 2}
                            onClick={() => {
                              updateWidget(widget.id, w => {
                                if (w.type !== 'quiz') return w;
                                const nextOpts = w.options.filter(o => o.id !== opt.id);
                                const nextCorrect = nextOpts.some(o => o.id === w.correctOptionId)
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
                      );
                    })}
                  </div>
                  <div class="sg-wdg-stage-foot">
                    {widget.options.length < 4 ? (
                      <button
                        type="button"
                        class="sg-btn sg-btn-ghost sg-btn-xs"
                        onClick={() => {
                          const newId = `opt-${Date.now().toString(36)}-${widget.options.length + 1}`;
                          updateWidget(widget.id, w =>
                            w.type === 'quiz'
                              ? {
                                  ...w,
                                  options: [...w.options, { id: newId, label: '' }],
                                }
                              : w
                          );
                          setPendingFocusKey(`${widget.id}:opt:${newId}`);
                        }}
                      >
                        + Add option
                      </button>
                    ) : null}
                    <span class="sg-wdg-kbd-hint">Select radio button for the correct answer</span>
                  </div>
                  <input
                    type="text"
                    class="sg-wdg-inline-subinput"
                    aria-label="Quiz explanation"
                    value={widget.explanation ?? ''}
                    placeholder="Explanation shown after answering (optional)"
                    onInput={e => {
                      const explanation = (e.currentTarget as HTMLInputElement).value;
                      updateWidget(
                        widget.id,
                        w => (w.type === 'quiz' ? { ...w, explanation } : w),
                        true
                      );
                    }}
                  />
                </div>
              );
            }

            if (widget.type === 'accordion') {
              return (
                <div
                  key={widget.id}
                  class="sg-wdg-card sg-wdg-stage-card"
                  data-widget-id={widget.id}
                >
                  {renderCardActions(widget, wIdx)}
                  <div class="sg-wdg-acc-edit-list">
                    {widget.items.map((item, idx) => {
                      const focusKey = `${widget.id}:acc:${item.id}`;
                      return (
                        <div key={item.id} class="sg-wdg-acc-edit-item">
                          <div class="sg-wdg-inline-row">
                            <input
                              ref={el => {
                                focusRefs.current[focusKey] = el;
                              }}
                              type="text"
                              class="sg-wdg-inline-title"
                              aria-label={`FAQ title ${idx + 1}`}
                              value={item.title}
                              placeholder="Question or collapsible section heading..."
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
                              class="sg-icon-btn sg-icon-btn-danger sg-wdg-row-del"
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
                            class="sg-wdg-inline-textarea"
                            rows={2}
                            aria-label={`FAQ details ${idx + 1}`}
                            value={item.bodyMarkdown}
                            placeholder="Answer or extra details (Markdown supported)..."
                            onInput={e => {
                              const bodyMarkdown = (e.currentTarget as HTMLTextAreaElement).value;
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
                      );
                    })}
                  </div>
                  <div class="sg-wdg-stage-foot">
                    <button
                      type="button"
                      class="sg-btn sg-btn-ghost sg-btn-xs"
                      onClick={() => {
                        const newId = `acc-${Date.now().toString(36)}-${widget.items.length + 1}`;
                        updateWidget(widget.id, w =>
                          w.type === 'accordion'
                            ? {
                                ...w,
                                items: [
                                  ...w.items,
                                  { id: newId, title: '', bodyMarkdown: '' },
                                ],
                              }
                            : w
                        );
                        setPendingFocusKey(`${widget.id}:acc:${newId}`);
                      }}
                    >
                      + Add FAQ item
                    </button>
                  </div>
                </div>
              );
            }

            if (widget.type === 'links') {
              return (
                <div
                  key={widget.id}
                  class="sg-wdg-card sg-wdg-links sg-wdg-stage-card"
                  data-widget-id={widget.id}
                >
                  {renderCardActions(widget, wIdx)}
                  <div class="sg-wdg-card-head">
                    <input
                      type="text"
                      class="sg-wdg-inline-title"
                      aria-label="Quick links heading"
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
                  </div>
                  <div class="sg-wdg-links-edit-list">
                    {widget.items.map((item, idx) => {
                      const urlInvalid =
                        item.url.trim().length > 0 && !isSafeHref(item.url.trim());
                      const focusKey = `${widget.id}:lnk:${item.id}`;
                      return (
                        <div key={item.id} class="sg-wdg-link-edit-row">
                          <div class="sg-wdg-link-grid">
                            <input
                              ref={el => {
                                focusRefs.current[focusKey] = el;
                              }}
                              type="text"
                              class="sg-wdg-inline-input"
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
                            <input
                              type="url"
                              class={
                                urlInvalid
                                  ? 'sg-wdg-inline-input sg-mono sg-input-invalid'
                                  : 'sg-wdg-inline-input sg-mono'
                              }
                              aria-label={`Link ${idx + 1} URL`}
                              aria-invalid={urlInvalid ? 'true' : undefined}
                              value={item.url}
                              placeholder="https://..."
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
                            />
                            <button
                              type="button"
                              class="sg-icon-btn sg-icon-btn-danger sg-wdg-row-del"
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
                          {urlInvalid ? (
                            <p class="sg-widget-error" role="alert">
                              Use http://, https://, or mailto: links only.
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                  <div class="sg-wdg-stage-foot">
                    <button
                      type="button"
                      class="sg-btn sg-btn-ghost sg-btn-xs"
                      onClick={() => {
                        const newId = `lnk-${Date.now().toString(36)}-${widget.items.length + 1}`;
                        updateWidget(widget.id, w =>
                          w.type === 'links'
                            ? {
                                ...w,
                                items: [...w.items, { id: newId, label: '', url: 'https://' }],
                              }
                            : w
                        );
                        setPendingFocusKey(`${widget.id}:lnk:${newId}`);
                      }}
                    >
                      + Add link
                    </button>
                  </div>
                </div>
              );
            }

            // Attachment widget
            const badge = fileBadgeLabel(widget.filename, widget.mimeType);
            return (
              <div
                key={widget.id}
                class="sg-wdg-card sg-wdg-stage-card sg-wdg-attachment-stage"
                data-widget-id={widget.id}
                onDragOver={e => e.preventDefault()}
                onDrop={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  void handleAttachmentFile(widget.id, e.dataTransfer?.files?.[0]);
                }}
              >
                {renderCardActions(widget, wIdx)}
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
                <div class="sg-wdg-att-stage-row">
                  <div class="sg-wdg-att-left">
                    <span class="sg-wdg-att-badge" aria-hidden="true">
                      {badge}
                    </span>
                    <div class="sg-wdg-att-info">
                      <strong class="sg-wdg-att-name">
                        {widget.dataUrl ? widget.filename || 'Attachment' : 'No file attached yet'}
                      </strong>
                      <span class="sg-wdg-att-meta">
                        {widget.dataUrl
                          ? formatBytes(widget.sizeBytes)
                          : 'Drop a PDF, CSV, spreadsheet, or form onto this card'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    class={
                      widget.dataUrl
                        ? 'sg-btn sg-btn-secondary sg-btn-xs'
                        : 'sg-btn sg-btn-primary sg-btn-xs'
                    }
                    onClick={() => fileInputsRef.current[widget.id]?.click()}
                  >
                    {widget.dataUrl ? 'Replace File' : 'Choose File'}
                  </button>
                </div>
                {widget.sizeBytes > ATTACHMENT_WARN_BYTES ? (
                  <p class="sg-widget-warn" role="note" style={{ marginTop: '8px' }}>
                    File is {formatBytes(widget.sizeBytes)}. Keep attachments under 2 MB so single-file HTML exports stay compact.
                  </p>
                ) : null}
                <input
                  type="text"
                  class="sg-wdg-inline-subinput"
                  aria-label="Attachment description"
                  value={widget.description ?? ''}
                  placeholder="Optional description (e.g. Q4 Expense Excel Template)"
                  onInput={e => {
                    const description = (e.currentTarget as HTMLInputElement).value;
                    updateWidget(
                      widget.id,
                      w => (w.type === 'attachment' ? { ...w, description } : w),
                      true
                    );
                  }}
                />
              </div>
            );
          })}
        </div>
      ) : null}

      <div class="sg-stage-add-bar">
        <div class="sg-stage-add-bar-row">
          <button
            type="button"
            class="sg-btn sg-btn-secondary sg-btn-xs"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen(prev => !prev)}
          >
            + Add Widget
          </button>
          {!step.callout && onAddCallout ? (
            <button
              type="button"
              class="sg-btn sg-btn-ghost sg-btn-xs"
              onClick={onAddCallout}
            >
              + Add Callout
            </button>
          ) : null}
        </div>
        {pickerOpen ? (
          <div class="sg-widget-picker sg-stage-widget-picker" role="group" aria-label="Choose widget type">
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
      </div>
    </div>
  );
}
