export type MdInlineNode =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: MdInlineNode[] }
  | { type: 'em'; children: MdInlineNode[] }
  | { type: 'del'; children: MdInlineNode[] }
  | { type: 'code'; code: string }
  | { type: 'link'; label: string; href: string };

export interface MdListItem {
  checked?: boolean;
  children: MdInlineNode[];
}

export type MdTableAlign = 'left' | 'center' | 'right' | null;

export type MdBlockNode =
  | { type: 'heading'; level: 1 | 2 | 3; children: MdInlineNode[] }
  | { type: 'paragraph'; children: MdInlineNode[] }
  | { type: 'codeBlock'; language: string; code: string }
  | { type: 'blockquote'; children: MdInlineNode[] }
  | { type: 'list'; ordered: boolean; items: MdListItem[] }
  | {
      type: 'table';
      headers: MdInlineNode[][];
      alignments: MdTableAlign[];
      rows: MdInlineNode[][][];
    }
  | { type: 'hr' };

const SAFE_HREF_RE = /^(?:https?:\/\/|mailto:|#)/i;

export function isSafeHref(rawHref: string): boolean {
  const trimmed = rawHref.trim();
  if (!trimmed) return false;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  return SAFE_HREF_RE.test(trimmed);
}

export function parseInlineMarkdown(input: string): MdInlineNode[] {
  const nodes: MdInlineNode[] = [];
  let i = 0;
  let textBuf = '';

  const flushText = () => {
    if (textBuf) {
      nodes.push({ type: 'text', text: textBuf });
      textBuf = '';
    }
  };

  while (i < input.length) {
    // Inline code: `code`
    if (input[i] === '`') {
      const end = input.indexOf('`', i + 1);
      if (end > i + 1) {
        flushText();
        nodes.push({ type: 'code', code: input.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // Link: [label](href)
    if (input[i] === '[') {
      const closeBracket = input.indexOf(']', i + 1);
      if (closeBracket > i + 1 && input[closeBracket + 1] === '(') {
        const closeParen = input.indexOf(')', closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const label = input.slice(i + 1, closeBracket);
          const href = input.slice(closeBracket + 2, closeParen).trim();
          flushText();
          if (isSafeHref(href)) {
            nodes.push({ type: 'link', label, href });
          } else {
            nodes.push({ type: 'text', text: label });
          }
          i = closeParen + 1;
          continue;
        }
      }
    }

    // Strikethrough: ~~text~~
    if (input[i] === '~' && input[i + 1] === '~') {
      const end = input.indexOf('~~', i + 2);
      if (end > i + 2) {
        flushText();
        nodes.push({
          type: 'del',
          children: parseInlineMarkdown(input.slice(i + 2, end)),
        });
        i = end + 2;
        continue;
      }
    }

    // Strong: **text**
    if (input[i] === '*' && input[i + 1] === '*') {
      const end = input.indexOf('**', i + 2);
      if (end > i + 2) {
        flushText();
        nodes.push({
          type: 'strong',
          children: parseInlineMarkdown(input.slice(i + 2, end)),
        });
        i = end + 2;
        continue;
      }
    }

    // Emphasis: *text*
    if (input[i] === '*' && input[i + 1] !== '*') {
      const end = input.indexOf('*', i + 1);
      if (end > i + 1) {
        flushText();
        nodes.push({
          type: 'em',
          children: parseInlineMarkdown(input.slice(i + 1, end)),
        });
        i = end + 1;
        continue;
      }
    }

    // Emphasis: _text_ (word-boundary aware so snake_case_identifiers stay intact)
    if (
      input[i] === '_' &&
      (i === 0 || !/[a-zA-Z0-9_]/.test(input[i - 1] ?? '')) &&
      i + 1 < input.length &&
      !/[\s_]/.test(input[i + 1] ?? '')
    ) {
      let searchFrom = i + 1;
      let end = -1;
      while (searchFrom < input.length) {
        const candidate = input.indexOf('_', searchFrom);
        if (candidate === -1) break;
        const prevChar = input[candidate - 1] ?? '';
        const nextChar = input[candidate + 1] ?? '';
        if (
          candidate > i + 1 &&
          !/\s/.test(prevChar) &&
          (candidate + 1 >= input.length || !/[a-zA-Z0-9_]/.test(nextChar))
        ) {
          end = candidate;
          break;
        }
        searchFrom = candidate + 1;
      }
      if (end > i + 1) {
        flushText();
        nodes.push({
          type: 'em',
          children: parseInlineMarkdown(input.slice(i + 1, end)),
        });
        i = end + 1;
        continue;
      }
    }

    textBuf += input[i];
    i += 1;
  }

  flushText();
  return nodes;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map(cell => cell.trim());
}

function parseTableDelimiter(line: string): MdTableAlign[] | null {
  if (!line.includes('|')) return null;
  const cells = splitTableRow(line);
  if (cells.length === 0) return null;
  const alignments: MdTableAlign[] = [];
  for (const cell of cells) {
    if (!/^:?-{3,}:?$/.test(cell)) return null;
    const startsColon = cell.startsWith(':');
    const endsColon = cell.endsWith(':');
    if (startsColon && endsColon) alignments.push('center');
    else if (endsColon) alignments.push('right');
    else if (startsColon) alignments.push('left');
    else alignments.push(null);
  }
  return alignments;
}

/**
 * Pure, zero-dependency, CSP-safe Markdown parser returning structured AST nodes.
 * Never outputs raw HTML strings or requires innerHTML.
 */
export function parseSafeMarkdown(markdown: string): MdBlockNode[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MdBlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      blocks.push({ type: 'codeBlock', language, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Heading (# .. ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch && headingMatch[1] && headingMatch[2]) {
      const level = headingMatch[1].length as 1 | 2 | 3;
      blocks.push({
        type: 'heading',
        level,
        children: parseInlineMarkdown(headingMatch[2].trim()),
      });
      i += 1;
      continue;
    }

    // GFM-style pipe table
    if (trimmed.includes('|') && i + 1 < lines.length) {
      const alignments = parseTableDelimiter(lines[i + 1] ?? '');
      if (alignments) {
        const rawHeaders = splitTableRow(trimmed);
        const colCount = Math.max(rawHeaders.length, alignments.length);
        const headers: MdInlineNode[][] = [];
        for (let c = 0; c < colCount; c += 1) {
          headers.push(parseInlineMarkdown(rawHeaders[c] ?? ''));
        }
        const normalizedAligns: MdTableAlign[] = [];
        for (let c = 0; c < colCount; c += 1) {
          normalizedAligns.push(alignments[c] ?? null);
        }
        i += 2;
        const rows: MdInlineNode[][][] = [];
        while (i < lines.length) {
          const rowLine = (lines[i] ?? '').trim();
          if (!rowLine || !rowLine.includes('|')) break;
          const rawCells = splitTableRow(rowLine);
          const rowCells: MdInlineNode[][] = [];
          for (let c = 0; c < colCount; c += 1) {
            rowCells.push(parseInlineMarkdown(rawCells[c] ?? ''));
          }
          rows.push(rowCells);
          i += 1;
        }
        blocks.push({
          type: 'table',
          headers,
          alignments: normalizedAligns,
          rows,
        });
        continue;
      }
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        quoteLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({
        type: 'blockquote',
        children: parseInlineMarkdown(quoteLines.join(' ')),
      });
      continue;
    }

    // Unordered or checklist item
    if (/^[-*]\s+/.test(trimmed)) {
      const items: MdListItem[] = [];
      while (i < lines.length && /^[-*]\s+/.test((lines[i] ?? '').trim())) {
        const content = (lines[i] ?? '').trim().replace(/^[-*]\s+/, '');
        const checkMatch = /^\[([ xX])\]\s+(.+)$/.exec(content);
        if (checkMatch && checkMatch[1] && checkMatch[2]) {
          items.push({
            checked: checkMatch[1].toLowerCase() === 'x',
            children: parseInlineMarkdown(checkMatch[2]),
          });
        } else {
          items.push({ children: parseInlineMarkdown(content) });
        }
        i += 1;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: MdListItem[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        const content = (lines[i] ?? '').trim().replace(/^\d+\.\s+/, '');
        items.push({ children: parseInlineMarkdown(content) });
        i += 1;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (join contiguous non-structural lines)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const nextTrimmed = (lines[i] ?? '').trim();
      if (
        !nextTrimmed ||
        nextTrimmed.startsWith('```') ||
        nextTrimmed.startsWith('>') ||
        /^(?:---+|\*\*\*+|___+)$/.test(nextTrimmed) ||
        /^(#{1,3})\s+/.test(nextTrimmed) ||
        /^[-*]\s+/.test(nextTrimmed) ||
        /^\d+\.\s+/.test(nextTrimmed) ||
        (nextTrimmed.includes('|') &&
          i + 1 < lines.length &&
          parseTableDelimiter(lines[i + 1] ?? '') !== null)
      ) {
        break;
      }
      paraLines.push(nextTrimmed);
      i += 1;
    }
    blocks.push({
      type: 'paragraph',
      children: parseInlineMarkdown(paraLines.join(' ')),
    });
  }

  return blocks;
}

function inlineToText(nodes: readonly MdInlineNode[]): string {
  return nodes
    .map(node => {
      switch (node.type) {
        case 'text':
          return node.text;
        case 'code':
          return node.code;
        case 'link':
          return node.label;
        case 'strong':
        case 'em':
        case 'del':
          return inlineToText(node.children);
      }
    })
    .join('');
}

export function stripMarkdownToPlainText(markdown: string): string {
  const blocks = parseSafeMarkdown(markdown);
  return blocks
    .map(block => {
      switch (block.type) {
        case 'heading':
        case 'paragraph':
        case 'blockquote':
          return inlineToText(block.children);
        case 'codeBlock':
          return block.code;
        case 'list':
          return block.items.map(item => inlineToText(item.children)).join('; ');
        case 'table': {
          const head = block.headers.map(inlineToText).join(' | ');
          const body = block.rows.map(r => r.map(inlineToText).join(' | ')).join('; ');
          return body ? `${head}; ${body}` : head;
        }
        case 'hr':
          return '';
      }
    })
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
