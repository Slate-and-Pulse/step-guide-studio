import type { JSX } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { attachDialogLightDismiss } from './dialogUtils.js';
import { IconExpand } from './Icons.js';
import { SafeMarkdownView } from './SafeMarkdownView.js';

export interface MarkdownFieldEditorProps {
  label: string;
  value: string;
  placeholder?: string;
  rows?: number;
  autoFocus?: boolean;
  hideLabel?: boolean;
  className?: string;
  onDone?: () => void;
  onChange: (nextValue: string) => void;
}

type FormatAction = 'bold' | 'italic' | 'heading' | 'list' | 'task' | 'code' | 'link';

function applyMarkdownFormat(
  el: HTMLTextAreaElement,
  action: FormatAction
): { nextValue: string; selStart: number; selEnd: number } {
  const value = el.value;
  const start = el.selectionStart ?? value.length;
  const end = el.selectionEnd ?? value.length;
  const selected = value.slice(start, end);

  const wrap = (prefix: string, suffix: string, fallback: string) => {
    const inner = selected || fallback;
    const nextValue = `${value.slice(0, start)}${prefix}${inner}${suffix}${value.slice(end)}`;
    return {
      nextValue,
      selStart: start + prefix.length,
      selEnd: start + prefix.length + inner.length,
    };
  };

  const prefixLines = (prefix: string, fallback: string) => {
    if (!selected) {
      const needsNewline = start > 0 && value[start - 1] !== '\n';
      const lead = needsNewline ? '\n' : '';
      const insertion = `${lead}${prefix}${fallback}`;
      const nextValue = `${value.slice(0, start)}${insertion}${value.slice(end)}`;
      return {
        nextValue,
        selStart: start + lead.length + prefix.length,
        selEnd: start + insertion.length,
      };
    }
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const block = value.slice(lineStart, end);
    const transformed = block
      .split('\n')
      .map(line => (line.startsWith(prefix) ? line : `${prefix}${line}`))
      .join('\n');
    const nextValue = `${value.slice(0, lineStart)}${transformed}${value.slice(end)}`;
    return {
      nextValue,
      selStart: lineStart,
      selEnd: lineStart + transformed.length,
    };
  };

  switch (action) {
    case 'bold':
      return wrap('**', '**', 'bold text');
    case 'italic':
      return wrap('*', '*', 'italic text');
    case 'heading':
      return prefixLines('### ', 'Section heading');
    case 'list':
      return prefixLines('- ', 'List item');
    case 'task':
      return prefixLines('- [ ] ', 'Action item');
    case 'code':
      if (selected.includes('\n')) {
        return wrap('```\n', '\n```', 'code');
      }
      return wrap('`', '`', 'code');
    case 'link': {
      const label = selected || 'Link text';
      const url = 'https://example.com';
      const insertion = `[${label}](${url})`;
      const nextValue = `${value.slice(0, start)}${insertion}${value.slice(end)}`;
      const urlStart = start + label.length + 3;
      return {
        nextValue,
        selStart: urlStart,
        selEnd: urlStart + url.length,
      };
    }
  }
}

const TOOLBAR_ITEMS: ReadonlyArray<{
  action: FormatAction;
  label: string;
  title: string;
  display: string;
  className?: string;
}> = [
  { action: 'bold', label: 'Bold', title: 'Bold (Ctrl/Cmd+B)', display: 'B', className: 'sg-md-tb-bold' },
  { action: 'italic', label: 'Italic', title: 'Italic (Ctrl/Cmd+I)', display: 'I', className: 'sg-md-tb-italic' },
  { action: 'heading', label: 'Heading', title: 'Heading', display: 'H' },
  { action: 'list', label: 'Bullet list', title: 'Bullet list', display: '• List' },
  { action: 'task', label: 'Checklist item', title: 'Checklist item (- [ ])', display: '☑ Task' },
  { action: 'code', label: 'Code', title: 'Inline code or code block', display: '</>' },
  { action: 'link', label: 'Link', title: 'Insert link', display: 'Link' },
];

export function MarkdownFieldEditor({
  label,
  value,
  placeholder,
  rows = 6,
  autoFocus = false,
  hideLabel = false,
  className,
  onDone,
  onChange,
}: MarkdownFieldEditorProps): JSX.Element {
  const inputId = useId();
  const modalTextareaId = useId();
  const inlineRef = useRef<HTMLTextAreaElement | null>(null);
  const modalTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const modalRef = useRef<HTMLDialogElement | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalPane, setModalPane] = useState<'split' | 'write' | 'preview'>('split');

  useEffect(() => {
    return attachDialogLightDismiss(modalRef.current);
  }, []);

  useEffect(() => {
    if (!autoFocus) return;
    const el = inlineRef.current;
    if (!el) return;
    el.focus();
    const end = el.value.length;
    try {
      el.setSelectionRange(end, end);
    } catch {
      // Ignore if selection API is unavailable
    }
  }, [autoFocus]);

  const runFormat = (
    targetRef: { current: HTMLTextAreaElement | null },
    action: FormatAction
  ) => {
    const el = targetRef.current;
    if (!el) return;
    const { nextValue, selStart, selEnd } = applyMarkdownFormat(el, action);
    onChange(nextValue);
    requestAnimationFrame(() => {
      if (!targetRef.current) return;
      targetRef.current.focus();
      targetRef.current.setSelectionRange(selStart, selEnd);
    });
  };

  const handleShortcutKeyDown = (
    e: KeyboardEvent,
    targetRef: { current: HTMLTextAreaElement | null },
    isInline = false
  ) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (isInline && e.key === 'Escape' && !modalOpen && onDone) {
      e.preventDefault();
      e.stopPropagation();
      onDone();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b') {
        e.preventDefault();
        runFormat(targetRef, 'bold');
      } else if (k === 'i') {
        e.preventDefault();
        runFormat(targetRef, 'italic');
      }
    }
  };

  const openExpanded = () => {
    setModalOpen(true);
    const dlg = modalRef.current;
    if (dlg && !dlg.open) {
      dlg.showModal();
    }
    requestAnimationFrame(() => {
      modalTextareaRef.current?.focus();
    });
  };

  const renderToolbar = (targetRef: { current: HTMLTextAreaElement | null }) => (
    <div class="sg-md-toolbar" role="toolbar" aria-label="Markdown formatting">
      {TOOLBAR_ITEMS.map(item => (
        <button
          key={item.action}
          type="button"
          class={item.className ? `sg-md-tb-btn ${item.className}` : 'sg-md-tb-btn'}
          aria-label={item.label}
          title={item.title}
          onClick={() => runFormat(targetRef, item.action)}
        >
          {item.display}
        </button>
      ))}
    </div>
  );

  return (
    <div class={className ? `sg-field sg-md-field ${className}` : 'sg-field sg-md-field'}>
      <div class="sg-md-field-head">
        <label class={hideLabel ? 'visually-hidden' : 'sg-field-label'} htmlFor={inputId}>
          {label}
        </label>
        <div class="sg-inline-row" style={{ gap: '4px', marginLeft: 'auto' }}>
          <button
            type="button"
            class="sg-btn sg-btn-ghost sg-btn-xs sg-md-expand-btn"
            title="Open expanded Markdown editor with live preview"
            aria-label="Open expanded Markdown editor"
            onClick={openExpanded}
          >
            <IconExpand size={13} />
            <span>Expand</span>
          </button>
          {onDone ? (
            <button
              type="button"
              class="sg-btn sg-btn-primary sg-btn-xs"
              onClick={onDone}
            >
              Done
            </button>
          ) : null}
        </div>
      </div>

      <div class="sg-md-editor-box">
        {renderToolbar(inlineRef)}
        <textarea
          ref={inlineRef}
          id={inputId}
          class="sg-textarea sg-md-textarea"
          rows={rows}
          value={value}
          placeholder={placeholder}
          onInput={e => onChange((e.currentTarget as HTMLTextAreaElement).value)}
          onKeyDown={e => handleShortcutKeyDown(e, inlineRef, true)}
        />
      </div>

      <dialog
        ref={modalRef}
        class="sg-dialog sg-md-modal"
        aria-labelledby={`${inputId}-modal-title`}
        onClose={() => setModalOpen(false)}
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div class="sg-dialog-head">
          <h1 id={`${inputId}-modal-title`} class="sg-dialog-title">
            {label} (Markdown)
          </h1>
          <div class="sg-inline-row" style={{ gap: '8px' }}>
            <div class="sg-segmented sg-segmented-compact" role="group" aria-label="Editor layout">
              <button
                type="button"
                class={modalPane === 'split' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'}
                aria-pressed={modalPane === 'split'}
                onClick={() => setModalPane('split')}
              >
                Split
              </button>
              <button
                type="button"
                class={modalPane === 'write' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'}
                aria-pressed={modalPane === 'write'}
                onClick={() => setModalPane('write')}
              >
                Write
              </button>
              <button
                type="button"
                class={modalPane === 'preview' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'}
                aria-pressed={modalPane === 'preview'}
                onClick={() => setModalPane('preview')}
              >
                Preview
              </button>
            </div>
            <form method="dialog">
              <button type="submit" class="sg-btn sg-btn-primary sg-btn-xs">
                Done
              </button>
            </form>
          </div>
        </div>

        {modalOpen ? (
          <div class="sg-md-modal-body">
            {modalPane !== 'preview' ? renderToolbar(modalTextareaRef) : null}
            <div class={`sg-md-modal-grid sg-md-modal-grid-${modalPane}`}>
              {modalPane !== 'preview' ? (
                <div class="sg-md-modal-pane">
                  <label class="visually-hidden" htmlFor={modalTextareaId}>
                    {label}
                  </label>
                  <textarea
                    ref={modalTextareaRef}
                    id={modalTextareaId}
                    class="sg-textarea sg-md-modal-textarea"
                    value={value}
                    placeholder={placeholder}
                    onInput={e => onChange((e.currentTarget as HTMLTextAreaElement).value)}
                    onKeyDown={e => handleShortcutKeyDown(e, modalTextareaRef)}
                  />
                </div>
              ) : null}
              {modalPane !== 'write' ? (
                <div class="sg-md-modal-preview" aria-label="Live Markdown preview">
                  {value.trim() ? (
                    <SafeMarkdownView markdown={value} />
                  ) : (
                    <p class="sg-muted-hint" style={{ margin: 0 }}>
                      Start typing Markdown on the left to preview headings, bold text, lists, tables, and checklists here.
                    </p>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
