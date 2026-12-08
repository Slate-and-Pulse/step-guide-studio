import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  type MdBlockNode,
  type MdInlineNode,
  parseSafeMarkdown,
} from '../core/safeMarkdown.js';
import { HighlightedCode } from './HighlightedCode.js';

export type CopyCodeHandler = (code: string) => void | boolean | Promise<boolean | void>;

export interface SafeMarkdownViewProps {
  markdown: string;
  className?: string;
  onCopyCode?: CopyCodeHandler;
  /** Enables interactive session-scoped checkboxes for runbook checklists. */
  interactiveChecklists?: boolean;
  /** Namespace prefix (e.g. step.id) for checklist item keys. */
  checklistScope?: string;
  /** Map of `${scope}:${index}` -> checked override for the current reading session. */
  checkedOverrides?: Record<string, boolean>;
  onToggleChecklistItem?: (key: string, nextChecked: boolean) => void;
}

function CodeBlockView({
  language,
  code,
  onCopyCode,
}: {
  language: string;
  code: string;
  onCopyCode?: CopyCodeHandler;
}): JSX.Element {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    if (!onCopyCode) return;
    const result = await onCopyCode(code);
    if (result === false) return;
    setCopied(true);
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div class="sg-code-wrap">
      <div class="sg-code-header">
        <span class="sg-code-lang">{language}</span>
        {onCopyCode ? (
          <button
            type="button"
            class="sg-btn sg-btn-ghost sg-btn-xs"
            onClick={handleCopy}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        ) : null}
      </div>
      <pre class="sg-code-pre">
        <HighlightedCode code={code} language={language} />
      </pre>
    </div>
  );
}

function renderInlineNodes(nodes: readonly MdInlineNode[], keyPrefix: string): JSX.Element[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case 'text':
        return <span key={key}>{node.text}</span>;
      case 'code':
        return (
          <code key={key} class="sg-inline-code">
            {node.code}
          </code>
        );
      case 'strong':
        return <strong key={key}>{renderInlineNodes(node.children, key)}</strong>;
      case 'em':
        return <em key={key}>{renderInlineNodes(node.children, key)}</em>;
      case 'del':
        return <del key={key}>{renderInlineNodes(node.children, key)}</del>;
      case 'link': {
        const isHash = node.href.startsWith('#');
        return (
          <a
            key={key}
            href={node.href}
            class="sg-md-link"
            target={isHash ? undefined : '_blank'}
            rel={isHash ? undefined : 'noopener noreferrer'}
          >
            {node.label}
          </a>
        );
      }
    }
  });
}

export function countChecklistStats(
  markdown: string,
  scope: string,
  overrides?: Record<string, boolean>
): { total: number; done: number } {
  const blocks = parseSafeMarkdown(markdown);
  let total = 0;
  let done = 0;
  let checkSeq = 0;
  for (const block of blocks) {
    if (block.type !== 'list') continue;
    for (const item of block.items) {
      if (typeof item.checked === 'boolean') {
        const key = `${scope}:${checkSeq}`;
        checkSeq += 1;
        total += 1;
        const isChecked = overrides && key in overrides ? Boolean(overrides[key]) : item.checked;
        if (isChecked) done += 1;
      }
    }
  }
  return { total, done };
}

export function SafeMarkdownView({
  markdown,
  className,
  onCopyCode,
  interactiveChecklists = false,
  checklistScope = 'md',
  checkedOverrides,
  onToggleChecklistItem,
}: SafeMarkdownViewProps): JSX.Element {
  const blocks = parseSafeMarkdown(markdown);
  let checkSeq = 0;

  const renderBlock = (block: MdBlockNode, index: number): JSX.Element => {
    const key = `b-${index}`;
    switch (block.type) {
      case 'heading': {
        if (block.level === 1) {
          return <h3 key={key} class="sg-md-h1">{renderInlineNodes(block.children, key)}</h3>;
        }
        if (block.level === 2) {
          return <h4 key={key} class="sg-md-h2">{renderInlineNodes(block.children, key)}</h4>;
        }
        return <h5 key={key} class="sg-md-h3">{renderInlineNodes(block.children, key)}</h5>;
      }
      case 'paragraph':
        return <p key={key} class="sg-md-p">{renderInlineNodes(block.children, key)}</p>;
      case 'hr':
        return <hr key={key} class="sg-md-hr" />;
      case 'blockquote':
        return (
          <blockquote key={key} class="sg-md-quote">
            {renderInlineNodes(block.children, key)}
          </blockquote>
        );
      case 'codeBlock':
        return (
          <CodeBlockView
            key={key}
            language={block.language}
            code={block.code}
            onCopyCode={onCopyCode}
          />
        );
      case 'table':
        return (
          <div
            key={key}
            class="sg-table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Data table"
          >
            <table class="sg-md-table">
              <thead>
                <tr>
                  {block.headers.map((headNodes, colIdx) => (
                    <th
                      key={`${key}-h-${colIdx}`}
                      scope="col"
                      style={
                        block.alignments[colIdx]
                          ? { textAlign: block.alignments[colIdx]! }
                          : undefined
                      }
                    >
                      {renderInlineNodes(headNodes, `${key}-h-${colIdx}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIdx) => (
                  <tr key={`${key}-r-${rowIdx}`}>
                    {row.map((cellNodes, colIdx) => (
                      <td
                        key={`${key}-r-${rowIdx}-c-${colIdx}`}
                        style={
                          block.alignments[colIdx]
                            ? { textAlign: block.alignments[colIdx]! }
                            : undefined
                        }
                      >
                        {renderInlineNodes(cellNodes, `${key}-r-${rowIdx}-c-${colIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case 'list': {
        const ListTag = block.ordered ? 'ol' : 'ul';
        return (
          <ListTag key={key} class={block.ordered ? 'sg-md-ol' : 'sg-md-ul'}>
            {block.items.map((item, itemIdx) => {
              const itemKey = `${key}-i-${itemIdx}`;
              if (typeof item.checked === 'boolean') {
                const checkKey = `${checklistScope}:${checkSeq}`;
                checkSeq += 1;
                const isChecked =
                  checkedOverrides && checkKey in checkedOverrides
                    ? Boolean(checkedOverrides[checkKey])
                    : item.checked;

                if (interactiveChecklists && onToggleChecklistItem) {
                  return (
                    <li key={itemKey} class="sg-md-check-item sg-md-check-interactive">
                      <label
                        class={
                          isChecked
                            ? 'sg-check-label sg-check-label-done'
                            : 'sg-check-label'
                        }
                      >
                        <input
                          type="checkbox"
                          class="sg-check-input"
                          checked={isChecked}
                          onChange={e =>
                            onToggleChecklistItem(
                              checkKey,
                              (e.currentTarget as HTMLInputElement).checked
                            )
                          }
                        />
                        <span class="sg-check-text">
                          {renderInlineNodes(item.children, itemKey)}
                        </span>
                      </label>
                    </li>
                  );
                }

                return (
                  <li key={itemKey} class="sg-md-check-item">
                    <span
                      class={isChecked ? 'sg-check-box sg-check-done' : 'sg-check-box'}
                      aria-hidden="true"
                    >
                      {isChecked ? '✓' : ''}
                    </span>
                    <span class="visually-hidden">
                      {isChecked ? 'Completed: ' : 'Pending: '}
                    </span>
                    <span>{renderInlineNodes(item.children, itemKey)}</span>
                  </li>
                );
              }
              return <li key={itemKey}>{renderInlineNodes(item.children, itemKey)}</li>;
            })}
          </ListTag>
        );
      }
    }
  };

  return (
    <div class={className ? `sg-md ${className}` : 'sg-md'}>
      {blocks.map((block, idx) => renderBlock(block, idx))}
    </div>
  );
}
