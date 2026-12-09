/**
 * Pure-JS zero-dependency Word (.docx) SOP exporter for Step Guide Studio Pro.
 *
 * Generates a valid OOXML .docx archive (stored ZIP entries with standard CRC32)
 * containing title metadata, numbered step sections, Markdown paragraphs, checklists,
 * callouts, code blocks, tables, and embedded destructively-baked PNG/JPEG screenshots.
 */

import {
  type MdInlineNode,
  isSafeHref,
  parseSafeMarkdown,
  stripMarkdownToPlainText,
} from '../core/safeMarkdown.js';
import {
  type StepGuideV1,
  type StepWidget,
  canonicalizeStepGuide,
  formatBytes,
} from '../core/schema.js';
import { UnbakedRedactionError, findUnbakedRedactionStepIds } from './htmlExporter.js';
import {
  type ZipEntry,
  buildZipArchive,
  decodeBase64ToBytes,
  escapeXml,
} from './zipWriter.js';

export interface DocxExportOptions {
  allowUnbakedRedactions?: boolean;
  hideAttribution?: boolean;
}

interface EmbeddedImage {
  relId: string;
  filename: string;
  ext: 'png' | 'jpeg';
  contentType: 'image/png' | 'image/jpeg';
  bytes: Uint8Array;
  widthEmu: number;
  heightEmu: number;
}

const TEXT_ENCODER = new TextEncoder();

function inlineNodesToText(nodes: readonly MdInlineNode[]): string {
  return nodes
    .map(n => {
      switch (n.type) {
        case 'text':
          return n.text;
        case 'code':
          return n.code;
        case 'link':
          return n.label;
        case 'strong':
        case 'em':
        case 'del':
          return inlineNodesToText(n.children);
      }
    })
    .join('');
}

function parseEmbeddableImage(
  src: string,
  width: number,
  height: number,
  index: number
): EmbeddedImage | null {
  const match = /^data:(image\/png|image\/jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(src.trim());
  if (!match || !match[1] || !match[2]) return null;
  const contentType = match[1] as 'image/png' | 'image/jpeg';
  const ext = contentType === 'image/png' ? 'png' : 'jpeg';
  const bytes = decodeBase64ToBytes(match[2]);

  // Max width 6.2 inches = 5,669,280 EMU (914,400 EMU per inch)
  const maxWidthEmu = 5669280;
  const maxHeightEmu = 4200000;
  const safeW = Math.max(1, width || 1280);
  const safeH = Math.max(1, height || 720);
  let widthEmu = maxWidthEmu;
  let heightEmu = Math.round((safeH / safeW) * widthEmu);
  if (heightEmu > maxHeightEmu) {
    heightEmu = maxHeightEmu;
    widthEmu = Math.round((safeW / safeH) * heightEmu);
  }

  return {
    relId: `rIdImg${index}`,
    filename: `step-${String(index).padStart(2, '0')}.${ext}`,
    ext,
    contentType,
    bytes,
    widthEmu,
    heightEmu,
  };
}

function pXml(text: string, opts?: { bold?: boolean; italic?: boolean; sizeHalfPt?: number; colorHex?: string; spacingAfter?: number; shadeHex?: string; mono?: boolean }): string {
  const rPrParts: string[] = [];
  if (opts?.bold) rPrParts.push('<w:b/>');
  if (opts?.italic) rPrParts.push('<w:i/>');
  if (opts?.sizeHalfPt) {
    rPrParts.push(`<w:sz w:val="${opts.sizeHalfPt}"/><w:szCs w:val="${opts.sizeHalfPt}"/>`);
  }
  if (opts?.colorHex) {
    rPrParts.push(`<w:color w:val="${opts.colorHex.replace('#', '')}"/>`);
  }
  if (opts?.mono) {
    rPrParts.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>');
  }

  const pPrParts: string[] = [];
  if (opts?.spacingAfter !== undefined) {
    pPrParts.push(`<w:spacing w:after="${opts.spacingAfter}"/>`);
  }
  if (opts?.shadeHex) {
    pPrParts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shadeHex.replace('#', '')}"/>`);
  }

  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : '';
  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';
  const lines = text.split('\n');
  const runs = lines
    .map((line, i) => {
      const br = i > 0 ? '<w:br/>' : '';
      return `${br}<w:t xml:space="preserve">${escapeXml(line)}</w:t>`;
    })
    .join('');

  return `<w:p>${pPr}<w:r>${rPr}${runs}</w:r></w:p>`;
}

function imageParagraphXml(img: EmbeddedImage, docPrId: number, alt: string): string {
  const safeAlt = escapeXml(alt || img.filename);
  return `<w:p><w:pPr><w:spacing w:before="80" w:after="160"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${img.widthEmu}" cy="${img.heightEmu}"/><wp:docPr id="${docPrId}" name="${safeAlt}" descr="${safeAlt}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${safeAlt}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${img.relId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${img.widthEmu}" cy="${img.heightEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

function appendWidgetDocx(widget: StepWidget, bodyParts: string[]): void {
  switch (widget.type) {
    case 'attachment': {
      const desc = widget.description ? ` - ${widget.description}` : '';
      bodyParts.push(
        pXml(`Attachment: ${widget.filename} (${formatBytes(widget.sizeBytes)})${desc}`, {
          bold: true,
          sizeHalfPt: 20,
          colorHex: '1e293b',
          shadeHex: 'f1f5f9',
          spacingAfter: 100,
        })
      );
      break;
    }
    case 'checklist': {
      if (widget.heading?.trim()) {
        bodyParts.push(
          pXml(widget.heading.trim(), { bold: true, sizeHalfPt: 21, colorHex: '0f172a', spacingAfter: 60 })
        );
      }
      for (const item of widget.items) {
        if (!item.text.trim()) continue;
        bodyParts.push(
          pXml(`${item.checked ? '[x]' : '[ ]'} ${item.text.trim()}`, {
            sizeHalfPt: 20,
            colorHex: '1e293b',
            spacingAfter: 50,
          })
        );
      }
      break;
    }
    case 'templateText': {
      bodyParts.push(
        pXml(widget.title || 'Message Template', {
          bold: true,
          sizeHalfPt: 21,
          colorHex: '0f172a',
          spacingAfter: 50,
        })
      );
      bodyParts.push(
        pXml(widget.body, {
          sizeHalfPt: 19,
          colorHex: '1e293b',
          shadeHex: 'f8fafc',
          spacingAfter: 120,
        })
      );
      break;
    }
    case 'quiz': {
      bodyParts.push(
        pXml(`Knowledge Check: ${widget.question}`, {
          bold: true,
          sizeHalfPt: 21,
          colorHex: '0f172a',
          spacingAfter: 60,
        })
      );
      for (const opt of widget.options) {
        if (!opt.label.trim()) continue;
        bodyParts.push(
          pXml(`- ${opt.label.trim()}`, { sizeHalfPt: 19, colorHex: '334155', spacingAfter: 40 })
        );
      }
      const correct = widget.options.find(o => o.id === widget.correctOptionId);
      if (correct) {
        const expl = widget.explanation?.trim() ? ` - ${widget.explanation.trim()}` : '';
        bodyParts.push(
          pXml(`Answer: ${correct.label}${expl}`, {
            bold: true,
            sizeHalfPt: 19,
            colorHex: '047857',
            shadeHex: 'ecfdf5',
            spacingAfter: 100,
          })
        );
      }
      break;
    }
    case 'accordion': {
      for (const item of widget.items) {
        if (!item.title.trim()) continue;
        bodyParts.push(
          pXml(item.title.trim(), { bold: true, sizeHalfPt: 20, colorHex: '0f172a', spacingAfter: 40 })
        );
        if (item.bodyMarkdown.trim()) {
          bodyParts.push(
            pXml(stripMarkdownToPlainText(item.bodyMarkdown), {
              sizeHalfPt: 19,
              colorHex: '334155',
              spacingAfter: 80,
            })
          );
        }
      }
      break;
    }
    case 'links': {
      const safeLinks = widget.items.filter(it => it.label.trim() !== '' && isSafeHref(it.url));
      if (safeLinks.length === 0) break;
      if (widget.heading?.trim()) {
        bodyParts.push(
          pXml(widget.heading.trim(), { bold: true, sizeHalfPt: 21, colorHex: '0f172a', spacingAfter: 50 })
        );
      }
      for (const item of safeLinks) {
        bodyParts.push(
          pXml(`${item.label.trim()}: ${item.url.trim()}`, {
            sizeHalfPt: 19,
            colorHex: '1d4ed8',
            spacingAfter: 50,
          })
        );
      }
      break;
    }
  }
}

/**
 * Exports a StepGuideV1 (with baked PNG/JPEG screenshots) to a Word (.docx) Uint8Array.
 */
export function exportGuideToDocxBytes(
  guide: StepGuideV1,
  options: DocxExportOptions = {}
): Uint8Array {
  if (!options.allowUnbakedRedactions) {
    const unbaked = findUnbakedRedactionStepIds(guide);
    if (unbaked.length > 0) {
      throw new UnbakedRedactionError(unbaked);
    }
  }

  const canonical = canonicalizeStepGuide(guide);
  const accentHex =
    canonical.brand?.accentColor && /^#[0-9a-fA-F]{6}$/.test(canonical.brand.accentColor)
      ? canonical.brand.accentColor.slice(1)
      : 'ea580c';

  const bodyParts: string[] = [];
  const images: EmbeddedImage[] = [];

  // Title & Metadata header
  bodyParts.push(pXml(canonical.title, { bold: true, sizeHalfPt: 40, colorHex: '0f172a', spacingAfter: 80 }));
  if (canonical.subtitle) {
    bodyParts.push(pXml(canonical.subtitle, { italic: true, sizeHalfPt: 22, colorHex: '475569', spacingAfter: 120 }));
  }

  const metaBits: string[] = [];
  if (canonical.author) metaBits.push(`Author: ${canonical.author}`);
  metaBits.push(`Steps: ${canonical.steps.length}`);
  metaBits.push(`Updated: ${canonical.updatedAt.slice(0, 10)}`);
  bodyParts.push(pXml(metaBits.join('  |  '), { sizeHalfPt: 18, colorHex: '64748b', spacingAfter: 240 }));

  canonical.steps.forEach((step, idx) => {
    const stepNum = idx + 1;
    bodyParts.push(
      pXml(`Step ${stepNum}: ${step.title}`, {
        bold: true,
        sizeHalfPt: 28,
        colorHex: accentHex,
        spacingAfter: 100,
      })
    );

    if (step.metadata?.fileRef) {
      const ref = step.metadata.fileRef;
      const loc =
        ref.startLine !== undefined
          ? ref.endLine && ref.endLine !== ref.startLine
            ? `${ref.path}:${ref.startLine}-${ref.endLine}`
            : `${ref.path}:${ref.startLine}`
          : ref.path;
      bodyParts.push(
        pXml(`Source: ${loc}${ref.symbol ? ` (${ref.symbol})` : ''}`, {
          mono: true,
          sizeHalfPt: 18,
          colorHex: '334155',
          shadeHex: 'f1f5f9',
          spacingAfter: 100,
        })
      );
    }

    if (step.callout) {
      const label =
        step.callout.tone === 'warning' ? 'WARNING' : step.callout.tone === 'tip' ? 'TIP' : 'NOTE';
      bodyParts.push(
        pXml(`${label}: ${step.callout.text}`, {
          bold: true,
          sizeHalfPt: 20,
          colorHex: '1e293b',
          shadeHex: step.callout.tone === 'warning' ? 'fef3c7' : 'eff6ff',
          spacingAfter: 120,
        })
      );
    }

    if (step.media?.src) {
      const embedded = parseEmbeddableImage(
        step.media.src,
        step.media.width,
        step.media.height,
        images.length + 1
      );
      if (embedded) {
        images.push(embedded);
        bodyParts.push(imageParagraphXml(embedded, images.length, step.media.alt));
      } else {
        bodyParts.push(
          pXml(`[Screenshot: ${step.media.alt || step.title}]`, {
            italic: true,
            sizeHalfPt: 19,
            colorHex: '64748b',
            spacingAfter: 100,
          })
        );
      }
    }

    const hotspots = step.annotations.filter(a => a.type === 'hotspot' && a.label);
    for (const hs of hotspots) {
      if (hs.type === 'hotspot' && hs.label) {
        bodyParts.push(
          pXml(`Click target (${hs.stepBadge || stepNum}): ${hs.label}`, {
            bold: true,
            sizeHalfPt: 20,
            colorHex: '0f172a',
            spacingAfter: 80,
          })
        );
      }
    }

    if (step.bodyMarkdown?.trim()) {
      const blocks = parseSafeMarkdown(step.bodyMarkdown);
      for (const block of blocks) {
        if (block.type === 'heading') {
          bodyParts.push(
            pXml(inlineNodesToText(block.children), {
              bold: true,
              sizeHalfPt: 22,
              spacingAfter: 80,
            })
          );
        } else if (block.type === 'paragraph') {
          const text = inlineNodesToText(block.children);
          bodyParts.push(pXml(text, { sizeHalfPt: 21, colorHex: '1e293b', spacingAfter: 100 }));
        } else if (block.type === 'list') {
          for (let i = 0; i < block.items.length; i += 1) {
            const item = block.items[i]!;
            const prefix =
              item.checked !== undefined
                ? item.checked
                  ? '[x] '
                  : '[ ] '
                : block.ordered
                  ? `${i + 1}. `
                  : '- ';
            const text = inlineNodesToText(item.children);
            bodyParts.push(pXml(`${prefix}${text}`, { sizeHalfPt: 20, colorHex: '1e293b', spacingAfter: 60 }));
          }
        } else if (block.type === 'codeBlock') {
          bodyParts.push(
            pXml(block.code, {
              mono: true,
              sizeHalfPt: 18,
              colorHex: '0f172a',
              shadeHex: 'f1f5f9',
              spacingAfter: 100,
            })
          );
        } else if (block.type === 'blockquote') {
          const text = inlineNodesToText(block.children);
          bodyParts.push(
            pXml(text, { italic: true, sizeHalfPt: 20, colorHex: '475569', shadeHex: 'f8fafc', spacingAfter: 100 })
          );
        } else if (block.type === 'table') {
          const headerLine = block.headers.map(h => inlineNodesToText(h)).join(' | ');
          bodyParts.push(pXml(headerLine, { bold: true, sizeHalfPt: 19, shadeHex: 'f1f5f9', spacingAfter: 40 }));
          for (const row of block.rows) {
            const rowLine = row.map(cell => inlineNodesToText(cell)).join(' | ');
            bodyParts.push(pXml(rowLine, { sizeHalfPt: 19, colorHex: '334155', spacingAfter: 40 }));
          }
        }
      }
    }

    if (step.codeBlock) {
      if (step.codeBlock.caption) {
        bodyParts.push(
          pXml(step.codeBlock.caption, { italic: true, sizeHalfPt: 18, colorHex: '64748b', spacingAfter: 40 })
        );
      }
      bodyParts.push(
        pXml(step.codeBlock.code, {
          mono: true,
          sizeHalfPt: 18,
          colorHex: '0f172a',
          shadeHex: 'f1f5f9',
          spacingAfter: 140,
        })
      );
    }

    for (const widget of step.widgets ?? []) {
      appendWidgetDocx(widget, bodyParts);
    }

    bodyParts.push(pXml('', { spacingAfter: 120 }));
  });

  if (canonical.brand?.ctaLabel && canonical.brand?.ctaUrl) {
    bodyParts.push(
      pXml(`${canonical.brand.ctaLabel}: ${canonical.brand.ctaUrl}`, {
        bold: true,
        sizeHalfPt: 20,
        colorHex: accentHex,
        spacingAfter: 100,
      })
    );
  }
  if (canonical.brand?.footerText) {
    bodyParts.push(pXml(canonical.brand.footerText, { italic: true, sizeHalfPt: 18, colorHex: '64748b', spacingAfter: 80 }));
  }
  const hideAttr = options.hideAttribution ?? Boolean(canonical.brand?.hideAttribution);
  if (!hideAttr) {
    bodyParts.push(
      pXml('Created offline with Step Guide Studio (https://stepguide.studio)', {
        sizeHalfPt: 16,
        colorHex: '94a3b8',
        spacingAfter: 0,
      })
    );
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyParts.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const hasPng = images.some(i => i.ext === 'png');
  const hasJpeg = images.some(i => i.ext === 'jpeg');
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasPng ? '<Default Extension="png" ContentType="image/png"/>' : ''}
  ${hasJpeg ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ''}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${images
    .map(
      img =>
        `<Relationship Id="${img.relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${img.filename}"/>`
    )
    .join('\n  ')}
</Relationships>`;

  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: TEXT_ENCODER.encode(contentTypesXml) },
    { name: '_rels/.rels', data: TEXT_ENCODER.encode(rootRelsXml) },
    { name: 'word/document.xml', data: TEXT_ENCODER.encode(documentXml) },
    { name: 'word/_rels/document.xml.rels', data: TEXT_ENCODER.encode(docRelsXml) },
    ...images.map(img => ({ name: `word/media/${img.filename}`, data: img.bytes })),
  ];

  return buildZipArchive(entries);
}
