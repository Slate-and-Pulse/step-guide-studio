import { isSafeHref, stripMarkdownToPlainText } from '../core/safeMarkdown.js';
import {
  type MediaMimeType,
  type StepGuideV1,
  type StepWidget,
  formatBytes,
  sanitizeAttachmentFilename,
  slugifyId,
} from '../core/schema.js';
import { sanitizeSvgMarkup } from '../core/validate.js';
import { UnbakedRedactionError, findUnbakedRedactionStepIds } from './htmlExporter.js';

export interface MarkdownExportAsset {
  filename: string;
  dataUrl: string;
  mimeType: string;
}

export interface MarkdownExportOptions {
  assetMode?: 'relative' | 'inline' | 'omit';
  assetsDir?: string;
  allowUnbakedRedactions?: boolean;
}

export interface MarkdownExportResult {
  markdown: string;
  assets: MarkdownExportAsset[];
}

function extensionForMime(mimeType: MediaMimeType): string {
  switch (mimeType) {
    case 'image/webp':
      return 'webp';
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    case 'image/svg+xml':
      return 'svg';
  }
}

function escapeMdAlt(text: string): string {
  return text.replace(/[\[\]\r\n]/g, ' ').trim();
}

function appendWidgetMarkdown(
  widget: StepWidget,
  stepId: string,
  stepIdx: number,
  assetMode: 'relative' | 'inline' | 'omit',
  assetsDir: string,
  assets: MarkdownExportAsset[],
  lines: string[]
): void {
  switch (widget.type) {
    case 'attachment': {
      const safeName = sanitizeAttachmentFilename(widget.filename);
      const sizeStr = formatBytes(widget.sizeBytes);
      const desc = widget.description ? ` - ${widget.description}` : '';
      if (assetMode === 'relative' && widget.dataUrl.startsWith('data:')) {
        const assetFilename = `${slugifyId(stepId, `step-${stepIdx + 1}`)}-${safeName}`;
        assets.push({
          filename: assetFilename,
          dataUrl: widget.dataUrl,
          mimeType: widget.mimeType || 'application/octet-stream',
        });
        lines.push('', `**Attachment:** [${safeName} (${sizeStr})](${assetsDir}/${assetFilename})${desc}`);
      } else {
        lines.push('', `**Attachment:** \`${safeName}\` (${sizeStr})${desc}`);
      }
      break;
    }
    case 'checklist': {
      if (widget.heading?.trim()) {
        lines.push('', `**${widget.heading.trim()}**`);
      }
      const items = widget.items
        .filter(it => it.text.trim() !== '')
        .map(it => `- [${it.checked ? 'x' : ' '}] ${it.text.trim()}`);
      if (items.length > 0) {
        lines.push('', ...items);
      }
      break;
    }
    case 'templateText': {
      lines.push('', `**${widget.title || 'Message Template'}**`, '', '```text', widget.body, '```');
      break;
    }
    case 'quiz': {
      lines.push('', `**Knowledge Check:** ${widget.question}`);
      const opts = widget.options.filter(o => o.label.trim() !== '');
      for (const opt of opts) {
        lines.push(`- ${opt.label}`);
      }
      const correct = opts.find(o => o.id === widget.correctOptionId);
      if (correct) {
        const expl = widget.explanation?.trim() ? ` - ${widget.explanation.trim()}` : '';
        lines.push('', `> **Answer:** ${correct.label}${expl}`);
      }
      break;
    }
    case 'accordion': {
      for (const item of widget.items) {
        if (!item.title.trim()) continue;
        lines.push('', `**${item.title.trim()}**`);
        if (item.bodyMarkdown.trim()) {
          lines.push('', stripMarkdownToPlainText(item.bodyMarkdown));
        }
      }
      break;
    }
    case 'links': {
      const safeLinks = widget.items.filter(it => it.label.trim() !== '' && isSafeHref(it.url));
      if (safeLinks.length === 0) break;
      if (widget.heading?.trim()) {
        lines.push('', `**${widget.heading.trim()}**`);
      }
      lines.push(
        '',
        ...safeLinks.map(it => `- [${it.label.trim()}](${it.url.trim()})`)
      );
      break;
    }
  }
}

export function exportGuideToMarkdown(
  guide: StepGuideV1,
  options?: MarkdownExportOptions
): MarkdownExportResult {
  const unbaked = findUnbakedRedactionStepIds(guide);
  if (unbaked.length > 0 && !options?.allowUnbakedRedactions) {
    throw new UnbakedRedactionError(unbaked);
  }

  const assetMode = options?.assetMode ?? 'relative';
  const assetsDir = (options?.assetsDir ?? './assets').replace(/\/+$/, '');
  const assets: MarkdownExportAsset[] = [];
  const lines: string[] = [];

  lines.push(`# ${guide.title}`);
  if (guide.subtitle) {
    lines.push('', `_${guide.subtitle}_`);
  }
  if (guide.author) {
    lines.push('', `**Author:** ${guide.author}`);
  }

  for (let idx = 0; idx < guide.steps.length; idx += 1) {
    const step = guide.steps[idx]!;
    lines.push('', `## ${idx + 1}. ${step.title}`);

    if (step.bodyMarkdown) {
      lines.push('', step.bodyMarkdown.trim());
    }

    if (step.callout) {
      const label =
        step.callout.tone === 'warning'
          ? 'Warning'
          : step.callout.tone === 'tip'
            ? 'Tip'
            : 'Note';
      lines.push('', `> **${label}:** ${step.callout.text}`);
    }

    const hotspots = step.annotations.filter(a => a.type === 'hotspot');
    if (hotspots.length > 0) {
      const labels = hotspots
        .map(h => h.label)
        .filter((l): l is string => Boolean(l && l.trim()));
      if (labels.length > 0) {
        lines.push('', `**Click target:** ${labels.join(' -> ')}`);
      }
    }

    const callouts = step.annotations.filter(a => a.type === 'callout');
    for (const co of callouts) {
      if (co.text.trim()) {
        lines.push('', `**Note:** ${co.text.trim()}`);
      }
    }

    if (step.codeBlock) {
      if (step.codeBlock.caption) {
        lines.push('', `_${step.codeBlock.caption}_`);
      }
      lines.push(
        '',
        `\`\`\`${step.codeBlock.language || 'text'}`,
        step.codeBlock.code,
        '```'
      );
    }

    if (step.media && assetMode !== 'omit') {
      const alt = escapeMdAlt(step.media.alt || step.title);
      if (assetMode === 'inline' || !step.media.src.startsWith('data:')) {
        lines.push('', `![${alt}](${step.media.src})`);
      } else {
        const ext = extensionForMime(step.media.mimeType);
        const filename = `${slugifyId(step.id, `step-${idx + 1}`)}.${ext}`;
        assets.push({
          filename,
          dataUrl: step.media.src,
          mimeType: step.media.mimeType,
        });
        lines.push('', `![${alt}](${assetsDir}/${filename})`);
      }
    }

    if (step.kind === 'diagram' && step.diagramSvg && assetMode !== 'omit') {
      const safeSvg = sanitizeSvgMarkup(step.diagramSvg).svg;
      const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`;
      if (assetMode === 'inline') {
        lines.push('', `![${escapeMdAlt(step.title)}](${dataUrl})`);
      } else {
        const filename = `${slugifyId(step.id, `step-${idx + 1}`)}.svg`;
        assets.push({
          filename,
          dataUrl,
          mimeType: 'image/svg+xml',
        });
        lines.push('', `![${escapeMdAlt(step.title)}](${assetsDir}/${filename})`);
      }
    }

    for (const widget of step.widgets ?? []) {
      appendWidgetMarkdown(widget, step.id, idx, assetMode, assetsDir, assets, lines);
    }
  }

  if (!guide.brand?.hideAttribution) {
    lines.push(
      '',
      '---',
      '',
      `_${guide.brand?.footerText || 'Created offline with [Step Guide Studio](https://stepguide.studio).'}_`
    );
  }

  lines.push('');
  return {
    markdown: lines.join('\n'),
    assets,
  };
}
