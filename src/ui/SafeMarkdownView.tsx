import type { JSX } from 'preact';
import {
  type MdBlockNode,
  type MdInlineNode,
  parseSafeMarkdown,
} from '../core/safeMarkdown.js';

export interface SafeMarkdownViewProps {
  markdown: string;
  className?: string;
  onCopyCode?: (code: string) => void;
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

function renderBlock(
  block: MdBlockNode,
  index: number,
  onCopyCode?: (code: string) => void
): JSX.Element {
  const key = `b-${index}`;
  switch (block.type) {
    case 'heading': {
      // Render inside step cards starting at h3..h5 so page h1 and step h2 stay sequential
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
    case 'blockquote':
      return (
        <blockquote key={key} class="sg-md-quote">
          {renderInlineNodes(block.children, key)}
        </blockquote>
      );
    case 'codeBlock':
      return (
        <div key={key} class="sg-code-wrap">
          <div class="sg-code-header">
            <span class="sg-code-lang">{block.language}</span>
            {onCopyCode ? (
              <button
                type="button"
                class="sg-btn sg-btn-ghost sg-btn-xs"
                onClick={() => onCopyCode(block.code)}
              >
                Copy
              </button>
            ) : null}
          </div>
          <pre class="sg-code-pre">
            <code>{block.code}</code>
          </pre>
        </div>
      );
    case 'list': {
      const ListTag = block.ordered ? 'ol' : 'ul';
      return (
        <ListTag key={key} class={block.ordered ? 'sg-md-ol' : 'sg-md-ul'}>
          {block.items.map((item, itemIdx) => {
            const itemKey = `${key}-i-${itemIdx}`;
            if (typeof item.checked === 'boolean') {
              return (
                <li key={itemKey} class="sg-md-check-item">
                  <span
                    class={item.checked ? 'sg-check-box sg-check-done' : 'sg-check-box'}
                    aria-hidden="true"
                  >
                    {item.checked ? '✓' : ''}
                  </span>
                  <span class="visually-hidden">
                    {item.checked ? 'Completed: ' : 'Pending: '}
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
}

export function SafeMarkdownView({
  markdown,
  className,
  onCopyCode,
}: SafeMarkdownViewProps): JSX.Element {
  const blocks = parseSafeMarkdown(markdown);
  return (
    <div class={className ? `sg-md ${className}` : 'sg-md'}>
      {blocks.map((block, idx) => renderBlock(block, idx, onCopyCode))}
    </div>
  );
}
