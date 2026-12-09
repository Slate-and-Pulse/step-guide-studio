import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { isSafeHref } from '../core/safeMarkdown.js';
import type {
  AttachmentWidget,
  ChecklistWidget,
  LinksWidget,
  QuizWidget,
  StepItem,
  StepWidget,
  TemplateTextWidget,
} from '../core/schema.js';
import { extractTemplatePlaceholders, formatBytes } from '../core/widgetHelpers.js';
import { type CopyCodeHandler, SafeMarkdownView } from '../ui/SafeMarkdownView.js';

export interface StepWidgetsViewProps {
  step: StepItem;
  interactive?: boolean;
  checkedOverrides?: Record<string, boolean>;
  onToggleChecklistItem?: (key: string, nextChecked: boolean) => void;
  onCopyText?: CopyCodeHandler;
}

export function widgetChecklistItemKey(
  stepId: string,
  widgetId: string,
  itemId: string
): string {
  return `w:${stepId}:${widgetId}:${itemId}`;
}

export function countWidgetChecklistStats(
  step: StepItem,
  overrides?: Record<string, boolean>
): { total: number; done: number } {
  let total = 0;
  let done = 0;
  for (const w of step.widgets ?? []) {
    if (w.type !== 'checklist') continue;
    for (const item of w.items) {
      if (!item.text.trim()) continue;
      total += 1;
      const key = widgetChecklistItemKey(step.id, w.id, item.id);
      const isChecked =
        overrides && key in overrides ? Boolean(overrides[key]) : Boolean(item.checked);
      if (isChecked) done += 1;
    }
  }
  return { total, done };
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

function triggerOfflineAttachmentDownload(widget: AttachmentWidget): void {
  const src = widget.dataUrl.trim();
  if (!src.startsWith('data:')) return;
  try {
    const commaIdx = src.indexOf(',');
    if (commaIdx < 0) return;
    const meta = src.slice(5, commaIdx);
    const payload = src.slice(commaIdx + 1);
    const mime = meta.split(';')[0] || widget.mimeType || 'application/octet-stream';
    let blob: Blob;
    if (meta.includes(';base64')) {
      const bin = atob(payload);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
      blob = new Blob([bytes], { type: mime });
    } else {
      blob = new Blob([decodeURIComponent(payload)], { type: mime });
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = widget.filename || 'attachment';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    const a = document.createElement('a');
    a.href = src;
    a.download = widget.filename || 'attachment';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

function AttachmentWidgetCard({ widget }: { widget: AttachmentWidget }): JSX.Element {
  const canDownload = widget.dataUrl.trim().startsWith('data:');
  const badge = fileBadgeLabel(widget.filename, widget.mimeType);
  return (
    <div class="sg-wdg-card sg-wdg-attachment">
      <div class="sg-wdg-att-left">
        <span class="sg-wdg-att-badge" aria-hidden="true">
          {badge}
        </span>
        <div class="sg-wdg-att-info">
          <strong class="sg-wdg-att-name">{widget.filename || 'Attachment'}</strong>
          <span class="sg-wdg-att-meta">
            {formatBytes(widget.sizeBytes)}
            {widget.description ? ` · ${widget.description}` : ''}
          </span>
        </div>
      </div>
      {canDownload ? (
        <button
          type="button"
          class="sg-btn sg-btn-secondary sg-btn-xs sg-wdg-att-dl"
          onClick={() => triggerOfflineAttachmentDownload(widget)}
        >
          Download
        </button>
      ) : (
        <span class="sg-meta-chip">Attachment pending</span>
      )}
    </div>
  );
}

function ChecklistWidgetCard({
  stepId,
  widget,
  interactive,
  checkedOverrides,
  onToggleChecklistItem,
}: {
  stepId: string;
  widget: ChecklistWidget;
  interactive: boolean;
  checkedOverrides?: Record<string, boolean>;
  onToggleChecklistItem?: (key: string, nextChecked: boolean) => void;
}): JSX.Element {
  const items = widget.items.filter(it => it.text.trim() !== '');
  let doneCount = 0;
  const resolved = items.map(item => {
    const key = widgetChecklistItemKey(stepId, widget.id, item.id);
    const checked =
      checkedOverrides && key in checkedOverrides
        ? Boolean(checkedOverrides[key])
        : Boolean(item.checked);
    if (checked) doneCount += 1;
    return { item, key, checked };
  });

  return (
    <div class="sg-wdg-card sg-wdg-checklist">
      <div class="sg-wdg-card-head">
        <h3 class="sg-wdg-title">{widget.heading?.trim() || 'Checklist'}</h3>
        <span class="sg-task-progress-pill">
          {doneCount}/{items.length}
        </span>
      </div>
      <div class="sg-wdg-check-list">
        {resolved.map(({ item, key, checked }) =>
          interactive && onToggleChecklistItem ? (
            <label
              key={item.id}
              class={checked ? 'sg-check-label sg-check-label-done' : 'sg-check-label'}
            >
              <input
                type="checkbox"
                class="sg-check-input"
                checked={checked}
                onChange={e =>
                  onToggleChecklistItem(key, (e.currentTarget as HTMLInputElement).checked)
                }
              />
              <span class="sg-check-text">{item.text}</span>
            </label>
          ) : (
            <div key={item.id} class="sg-md-check-item">
              <span
                class={checked ? 'sg-check-box sg-check-done' : 'sg-check-box'}
                aria-hidden="true"
              >
                {checked ? '✓' : ''}
              </span>
              <span class="visually-hidden">{checked ? 'Completed: ' : 'Pending: '}</span>
              <span>{item.text}</span>
            </div>
          )
        )}
      </div>
    </div>
  );
}

function resolveTemplateBody(body: string, values: Record<string, string>): string {
  return body.replace(/\{\{([^{}\r\n]{1,64})\}\}/g, (full, rawName: string) => {
    const key = rawName.trim();
    const val = values[key];
    return val && val.trim() ? val : full;
  });
}

function TemplateTextWidgetCard({
  widget,
  onCopyText,
}: {
  widget: TemplateTextWidget;
  onCopyText?: CopyCodeHandler;
}): JSX.Element {
  const [values, setValues] = useState<Record<string, string>>({});
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const detected = extractTemplatePlaceholders(widget.body);
  const placeholders: string[] = [];
  const seen = new Set<string>();
  for (const p of [...(widget.placeholders ?? []), ...detected]) {
    const trimmed = p.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      placeholders.push(trimmed);
    }
  }

  const resolvedText = resolveTemplateBody(widget.body, values);

  const handleCopy = async () => {
    let ok = false;
    if (onCopyText) {
      const res = await onCopyText(resolvedText);
      ok = res !== false;
    } else {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(resolvedText);
          ok = true;
        }
      } catch {
        ok = false;
      }
    }
    setCopyStatus(ok ? 'copied' : 'failed');
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => setCopyStatus('idle'), 2000);
  };

  return (
    <div class="sg-wdg-card sg-wdg-template">
      <div class="sg-wdg-card-head">
        <h3 class="sg-wdg-title">{widget.title || 'Message Template'}</h3>
        <div class="sg-wdg-copy-wrap">
          <button
            type="button"
            class="sg-btn sg-btn-secondary sg-btn-xs"
            onClick={() => void handleCopy()}
          >
            {copyStatus === 'copied' ? 'Copied' : 'Copy Text'}
          </button>
          <span class="sg-wdg-copy-status visually-hidden" role="status">
            {copyStatus === 'copied'
              ? 'Copied'
              : copyStatus === 'failed'
                ? 'Copy failed'
                : ''}
          </span>
        </div>
      </div>

      {placeholders.length > 0 ? (
        <div class="sg-wdg-tpl-fields">
          {placeholders.map(name => {
            const inputId = `tpl-${widget.id}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
            return (
              <label key={name} class="sg-wdg-tpl-field" htmlFor={inputId}>
                <span>{name}</span>
                <input
                  id={inputId}
                  type="text"
                  class="sg-wdg-tpl-input"
                  value={values[name] ?? ''}
                  placeholder={name}
                  onInput={e => {
                    const val = (e.currentTarget as HTMLInputElement).value;
                    setValues(prev => ({ ...prev, [name]: val }));
                  }}
                />
              </label>
            );
          })}
        </div>
      ) : null}

      <pre class="sg-wdg-tpl-body">{resolvedText}</pre>
    </div>
  );
}

function QuizWidgetCard({
  widget,
  interactive,
}: {
  widget: QuizWidget;
  interactive: boolean;
}): JSX.Element {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const options = widget.options.filter(o => o.label.trim() !== '');
  const isCorrect = selectedId !== null && selectedId === widget.correctOptionId;
  const isWrong = selectedId !== null && selectedId !== widget.correctOptionId;

  return (
    <fieldset class="sg-wdg-card sg-wdg-quiz">
      <legend class="sg-wdg-quiz-legend">{widget.question}</legend>
      <div class="sg-wdg-quiz-options">
        {options.map(opt => {
          const isPicked = selectedId === opt.id;
          const optClass = [
            'sg-wdg-quiz-opt',
            isPicked && opt.id === widget.correctOptionId ? 'sg-wdg-quiz-opt-right' : '',
            isPicked && opt.id !== widget.correctOptionId ? 'sg-wdg-quiz-opt-wrong' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <label key={opt.id} class={optClass}>
              <input
                type="radio"
                name={`sg-quiz-${widget.id}`}
                value={opt.id}
                checked={isPicked}
                disabled={!interactive}
                onChange={() => setSelectedId(opt.id)}
              />
              <span>{opt.label}</span>
            </label>
          );
        })}
      </div>
      <div class="sg-wdg-quiz-feedback-wrap" role="status">
        {isCorrect ? (
          <div class="sg-wdg-quiz-feedback sg-wdg-quiz-feedback-ok">
            <strong>Correct!</strong>{' '}
            {widget.explanation ? <span>{widget.explanation}</span> : null}
          </div>
        ) : isWrong ? (
          <div class="sg-wdg-quiz-feedback sg-wdg-quiz-feedback-retry">
            <strong>Not quite.</strong> Try another answer or review this step.
          </div>
        ) : null}
      </div>
    </fieldset>
  );
}

function AccordionWidgetCard({
  widget,
  onCopyCode,
}: {
  widget: { id: string; type: 'accordion'; items: Array<{ id: string; title: string; bodyMarkdown: string }> };
  onCopyCode?: CopyCodeHandler;
}): JSX.Element {
  const items = widget.items.filter(it => it.title.trim() !== '');
  return (
    <div class="sg-wdg-accordion" aria-label="Frequently asked questions and details">
      {items.map(item => (
        <details key={item.id} class="sg-wdg-acc-item">
          <summary class="sg-wdg-acc-summary">{item.title}</summary>
          <div class="sg-wdg-acc-body">
            {item.bodyMarkdown.trim() ? (
              <SafeMarkdownView markdown={item.bodyMarkdown} onCopyCode={onCopyCode} />
            ) : null}
          </div>
        </details>
      ))}
    </div>
  );
}

function LinksWidgetCard({ widget }: { widget: LinksWidget }): JSX.Element | null {
  const safeItems = widget.items.filter(it => it.label.trim() !== '' && isSafeHref(it.url));
  if (safeItems.length === 0) return null;
  return (
    <div class="sg-wdg-card sg-wdg-links">
      {widget.heading?.trim() ? (
        <h3 class="sg-wdg-title" style={{ marginBottom: '8px' }}>
          {widget.heading.trim()}
        </h3>
      ) : null}
      <div class="sg-wdg-links-row">
        {safeItems.map(item => {
          const isExternal = /^https?:\/\//i.test(item.url.trim());
          return (
            <a
              key={item.id}
              href={item.url.trim()}
              class="sg-wdg-link-btn"
              target={isExternal ? '_blank' : undefined}
              rel={isExternal ? 'noopener noreferrer' : undefined}
            >
              <span>{item.label}</span>
              <span aria-hidden="true">{isExternal ? '↗' : '→'}</span>
            </a>
          );
        })}
      </div>
    </div>
  );
}

function renderWidget(
  widget: StepWidget,
  stepId: string,
  props: StepWidgetsViewProps
): JSX.Element | null {
  switch (widget.type) {
    case 'attachment':
      return <AttachmentWidgetCard key={widget.id} widget={widget} />;
    case 'checklist':
      return (
        <ChecklistWidgetCard
          key={widget.id}
          stepId={stepId}
          widget={widget}
          interactive={Boolean(props.interactive)}
          checkedOverrides={props.checkedOverrides}
          onToggleChecklistItem={props.onToggleChecklistItem}
        />
      );
    case 'templateText':
      return (
        <TemplateTextWidgetCard
          key={widget.id}
          widget={widget}
          onCopyText={props.onCopyText}
        />
      );
    case 'quiz':
      return (
        <QuizWidgetCard
          key={widget.id}
          widget={widget}
          interactive={props.interactive !== false}
        />
      );
    case 'accordion':
      return (
        <AccordionWidgetCard
          key={widget.id}
          widget={widget}
          onCopyCode={props.onCopyText}
        />
      );
    case 'links':
      return <LinksWidgetCard key={widget.id} widget={widget} />;
  }
}

export function StepWidgetsView(props: StepWidgetsViewProps): JSX.Element | null {
  const widgets = props.step.widgets;
  if (!widgets || widgets.length === 0) return null;
  const rendered = widgets
    .map(w => renderWidget(w, props.step.id, props))
    .filter((el): el is JSX.Element => el !== null);
  if (rendered.length === 0) return null;
  return <div class="sg-step-widgets">{rendered}</div>;
}
