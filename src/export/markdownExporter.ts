import {
  type MediaMimeType,
  type StepGuideV1,
  slugifyId,
} from '../core/schema.js';
import { sanitizeSvgMarkup } from '../core/validate.js';
import { UnbakedRedactionError, findUnbakedRedactionStepIds } from './htmlExporter.js';

export interface MarkdownExportAsset {
  filename: string;
  dataUrl: string;
  mimeType: MediaMimeType;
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
