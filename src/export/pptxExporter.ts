/**
 * Pure-JS zero-dependency PowerPoint (.pptx) Slide Deck exporter for Step Guide Studio Pro.
 *
 * Generates a valid widescreen 16:9 OOXML .pptx archive:
 * - Slide 1: Cover slide (title, subtitle, author, step count, updated date)
 * - Slides 2..N: One slide per step with step number badge, title, baked PNG/JPEG screenshot
 *   (or formatted code/note body), callout/choices summary, and footer attribution.
 */

import { isSafeHref, stripMarkdownToPlainText } from '../core/safeMarkdown.js';
import {
  type StepGuideV1,
  type StepWidget,
  canonicalizeStepGuide,
  formatBytes,
} from '../core/schema.js';
import { GUIDE_THEMES, getThemeCssVars } from '../core/themes.js';
import { readImageDimensionsFromBytes } from '../media/imageDimensions.js';
import { UnbakedRedactionError, findUnbakedRedactionStepIds } from './htmlExporter.js';
import {
  type ZipEntry,
  buildZipArchive,
  decodeBase64ToBytes,
  escapeXml,
} from './zipWriter.js';

export interface PptxExportOptions {
  allowUnbakedRedactions?: boolean;
  hideAttribution?: boolean;
  watermarkText?: string;
}

interface SlideImage {
  filename: string;
  ext: 'png' | 'jpeg';
  bytes: Uint8Array;
  x: number;
  y: number;
  cx: number;
  cy: number;
}

const TEXT_ENCODER = new TextEncoder();
// Standard 16:9 widescreen slide dimensions in EMU (13.333in x 7.5in)
const SLIDE_W = 12192000;
const SLIDE_H = 6858000;

function textBoxXml(
  id: number,
  name: string,
  x: number,
  y: number,
  cx: number,
  cy: number,
  lines: ReadonlyArray<{ text: string; sizePt: number; bold?: boolean; colorHex?: string; mono?: boolean }>,
  fillHex?: string
): string {
  const fillXml = fillHex
    ? `<a:solidFill><a:srgbClr val="${fillHex.replace('#', '')}"/></a:solidFill>`
    : '<a:noFill/>';

  const paragraphs = lines
    .map(line => {
      const sz = Math.round(line.sizePt * 100);
      const bAttr = line.bold ? ' b="1"' : '';
      const color = (line.colorHex ?? '0f172a').replace('#', '');
      const fontXml = line.mono ? '<a:latin typeface="Consolas"/>' : '<a:latin typeface="Calibri"/>';
      return `<a:p><a:r><a:rPr lang="en-US" sz="${sz}"${bAttr} dirty="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill>${fontXml}</a:rPr><a:t>${escapeXml(line.text)}</a:t></a:r></a:p>`;
    })
    .join('');

  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${escapeXml(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fillXml}</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720"/><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`;
}

function picXml(id: number, name: string, relId: string, img: SlideImage): string {
  return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${escapeXml(name)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${img.x}" y="${img.y}"/><a:ext cx="${img.cx}" cy="${img.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
}

function parseSlideImage(
  src: string,
  natW: number,
  natH: number,
  slideIdx: number,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): SlideImage | null {
  const match = /^data:(image\/png|image\/jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(src.trim());
  if (!match || !match[1] || !match[2]) return null;
  const ext = match[1] === 'image/png' ? 'png' : 'jpeg';
  const bytes = decodeBase64ToBytes(match[2]);
  const w = Math.max(1, natW || 1280);
  const h = Math.max(1, natH || 720);
  const scale = Math.min(boxW / w, boxH / h);
  const cx = Math.round(w * scale);
  const cy = Math.round(h * scale);
  const x = boxX + Math.round((boxW - cx) / 2);
  const y = boxY + Math.round((boxH - cy) / 2);

  return {
    filename: `slide-${String(slideIdx).padStart(2, '0')}.${ext}`,
    ext,
    bytes,
    x,
    y,
    cx,
    cy,
  };
}

function wrapSlideXml(shapesXml: string, bgHex = 'f8fafc'): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapesXml}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

type SlideTextLine = {
  text: string;
  sizePt: number;
  bold?: boolean;
  colorHex?: string;
  mono?: boolean;
};

function stripHashHex(color: string | undefined, fallback: string): string {
  const trimmed = (color ?? '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.slice(1);
  return fallback;
}

function appendWidgetPptxLines(
  widget: StepWidget,
  bodyLines: SlideTextLine[],
  accentHex: string,
  textHex: string,
  mutedHex: string,
  greenHex: string
): void {
  switch (widget.type) {
    case 'attachment':
      bodyLines.push({
        text: `Attachment: ${widget.filename} (${formatBytes(widget.sizeBytes)})`,
        sizePt: 11,
        bold: true,
        colorHex: textHex,
      });
      break;
    case 'checklist':
      if (widget.heading?.trim()) {
        bodyLines.push({ text: widget.heading.trim(), sizePt: 12, bold: true, colorHex: textHex });
      }
      for (const item of widget.items.slice(0, 8)) {
        if (!item.text.trim()) continue;
        bodyLines.push({
          text: `${item.checked ? '[x]' : '[ ]'} ${item.text.trim()}`,
          sizePt: 11,
          colorHex: textHex,
        });
      }
      break;
    case 'templateText':
      bodyLines.push({
        text: `${widget.title || 'Message Template'}:`,
        sizePt: 12,
        bold: true,
        colorHex: textHex,
      });
      for (const ln of widget.body.split('\n').slice(0, 5)) {
        if (ln.trim()) bodyLines.push({ text: ln.trim(), sizePt: 11, colorHex: mutedHex });
      }
      break;
    case 'quiz': {
      bodyLines.push({ text: `Quiz: ${widget.question}`, sizePt: 12, bold: true, colorHex: textHex });
      const correct = widget.options.find(o => o.id === widget.correctOptionId);
      if (correct) {
        bodyLines.push({
          text: `Answer: ${correct.label}`,
          sizePt: 11,
          bold: true,
          colorHex: greenHex,
        });
      }
      break;
    }
    case 'accordion':
      for (const item of widget.items.slice(0, 4)) {
        if (!item.title.trim()) continue;
        const plain = item.bodyMarkdown.trim()
          ? ` - ${stripMarkdownToPlainText(item.bodyMarkdown).slice(0, 140)}`
          : '';
        bodyLines.push({
          text: `${item.title.trim()}${plain}`,
          sizePt: 11,
          colorHex: mutedHex,
        });
      }
      break;
    case 'links': {
      const safe = widget.items.filter(it => it.label.trim() !== '' && isSafeHref(it.url));
      if (safe.length === 0) break;
      bodyLines.push({
        text: `Links: ${safe.map(l => `${l.label.trim()} (${l.url.trim()})`).join(' | ')}`,
        sizePt: 11,
        colorHex: accentHex,
      });
      break;
    }
  }
}

export function exportGuideToPptxBytes(
  guide: StepGuideV1,
  options: PptxExportOptions = {}
): Uint8Array {
  if (!options.allowUnbakedRedactions) {
    const unbaked = findUnbakedRedactionStepIds(guide);
    if (unbaked.length > 0) {
      throw new UnbakedRedactionError(unbaked);
    }
  }

  const canonical = canonicalizeStepGuide(guide);
  const themeVars = getThemeCssVars(
    GUIDE_THEMES[canonical.theme] ? canonical.theme : 'paper-light',
    canonical.brand?.accentColor
  );
  const bgHex = stripHashHex(themeVars['--sg-bg'], 'f8fafc');
  const surfaceHex = stripHashHex(themeVars['--sg-surface'], 'ffffff');
  const textHex = stripHashHex(themeVars['--sg-text'], '0f172a');
  const mutedHex = stripHashHex(themeVars['--sg-text-muted'], '64748b');
  const codeBgHex = stripHashHex(themeVars['--sg-code-bg'], 'f1f5f9');
  const greenHex = stripHashHex(themeVars['--sg-green'], '047857');
  const accentHex = stripHashHex(
    canonical.brand?.accentColor ?? themeVars['--sg-accent'],
    'ea580c'
  );
  const hideAttr = options.hideAttribution ?? Boolean(canonical.brand?.hideAttribution);
  const footerLine = canonical.brand?.footerText
    ? canonical.brand.footerText
    : hideAttr
      ? ''
      : 'Created offline with Step Guide Studio (https://stepguide.studio)';

  const entries: ZipEntry[] = [];
  const slideFiles: Array<{ index: number; image?: SlideImage }> = [];

  // Slide 1: Cover Slide (with optional brand logo)
  let coverLogo: SlideImage | undefined;
  if (canonical.brand?.logoSrc) {
    const logoMatch = /^data:(image\/png|image\/jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(
      canonical.brand.logoSrc.trim()
    );
    if (logoMatch && logoMatch[1] && logoMatch[2]) {
      const logoBytes = decodeBase64ToBytes(logoMatch[2]);
      const logoDims = readImageDimensionsFromBytes(
        logoBytes,
        logoMatch[1] as 'image/png' | 'image/jpeg'
      );
      const parsedLogo = parseSlideImage(
        canonical.brand.logoSrc,
        logoDims.width,
        logoDims.height,
        1,
        720000,
        540000,
        2200000,
        760000
      );
      if (parsedLogo) {
        coverLogo = { ...parsedLogo, filename: `cover-logo.${parsedLogo.ext}`, x: 720000 };
        entries.push({ name: `ppt/media/${coverLogo.filename}`, data: coverLogo.bytes });
      }
    }
  }

  const coverLines: Array<{ text: string; sizePt: number; bold?: boolean; colorHex?: string }> = [
    { text: canonical.title, sizePt: 36, bold: true, colorHex: textHex },
  ];
  if (canonical.subtitle) {
    coverLines.push({ text: canonical.subtitle, sizePt: 18, colorHex: mutedHex });
  }
  const metaParts: string[] = [`${canonical.steps.length} steps`, `Updated ${canonical.updatedAt.slice(0, 10)}`];
  if (canonical.author) metaParts.unshift(`By ${canonical.author}`);
  coverLines.push({ text: metaParts.join('  |  '), sizePt: 13, colorHex: mutedHex });

  const watermarkLabel = options.watermarkText?.trim().slice(0, 80).toUpperCase() || '';

  const coverShapes = [
    textBoxXml(2, 'AccentBar', 0, 0, SLIDE_W, 180000, [{ text: '', sizePt: 8 }], accentHex),
    ...(coverLogo ? [picXml(5, 'BrandLogo', 'rId2', coverLogo)] : []),
    ...(watermarkLabel
      ? [
          textBoxXml(
            6,
            'WatermarkStamp',
            SLIDE_W - 4300000,
            260000,
            3760000,
            360000,
            [{ text: watermarkLabel, sizePt: 10, bold: true, colorHex: '9a3412' }],
            'ffedd5'
          ),
        ]
      : []),
    textBoxXml(3, 'CoverTitle', 720000, coverLogo ? 1950000 : 1800000, SLIDE_W - 1440000, 3200000, coverLines),
    ...(footerLine
      ? [textBoxXml(4, 'CoverFooter', 720000, SLIDE_H - 580000, SLIDE_W - 1440000, 360000, [{ text: footerLine, sizePt: 10, colorHex: mutedHex }])]
      : []),
  ].join('\n');

  entries.push({
    name: 'ppt/slides/slide1.xml',
    data: TEXT_ENCODER.encode(wrapSlideXml(coverShapes, surfaceHex)),
  });
  const coverRels = [
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`,
    ...(coverLogo
      ? [
          `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${coverLogo.filename}"/>`,
        ]
      : []),
  ].join('');
  entries.push({
    name: 'ppt/slides/_rels/slide1.xml.rels',
    data: TEXT_ENCODER.encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${coverRels}</Relationships>`
    ),
  });
  slideFiles.push({ index: 1, image: coverLogo });

  // Content slides (one per step)
  const stepIndexById = new Map(canonical.steps.map((s, i) => [s.id, i + 1]));

  canonical.steps.forEach((step, idx) => {
    const slideNum = idx + 2;
    const stepNum = idx + 1;
    const shapes: string[] = [];
    let nextId = 2;

    // Header band
    shapes.push(
      textBoxXml(
        nextId++,
        'StepHeader',
        540000,
        280000,
        SLIDE_W - 1080000,
        740000,
        [
          { text: `STEP ${stepNum} OF ${canonical.steps.length}`, sizePt: 11, bold: true, colorHex: accentHex },
          { text: step.title, sizePt: 24, bold: true, colorHex: textHex },
        ]
      )
    );

    let slideImage: SlideImage | undefined;
    const hasMedia = Boolean(step.media?.src);
    if (hasMedia && step.media) {
      const parsed = parseSlideImage(
        step.media.src,
        step.media.width,
        step.media.height,
        slideNum,
        540000,
        1120000,
        7400000,
        4900000
      );
      if (parsed) {
        slideImage = parsed;
        shapes.push(picXml(nextId++, `Step${stepNum}Image`, 'rId2', parsed));
        entries.push({ name: `ppt/media/${parsed.filename}`, data: parsed.bytes });
      }
    }

    // Right column (if image present) or full width (for note/code steps)
    const bodyLines: Array<{ text: string; sizePt: number; bold?: boolean; colorHex?: string; mono?: boolean }> = [];
    if (step.callout) {
      bodyLines.push({
        text: `${step.callout.tone.toUpperCase()}: ${step.callout.text}`,
        sizePt: 12,
        bold: true,
        colorHex: accentHex,
      });
    }
    if (step.bodyMarkdown?.trim()) {
      const plain = stripMarkdownToPlainText(step.bodyMarkdown);
      for (const ln of plain.split('\n').slice(0, 22)) {
        if (ln.trim()) bodyLines.push({ text: ln.trim(), sizePt: 13, colorHex: textHex });
      }
    }
    if (step.codeBlock?.code) {
      for (const ln of step.codeBlock.code.split('\n').slice(0, 20)) {
        bodyLines.push({ text: ln || ' ', sizePt: 11, colorHex: textHex, mono: true });
      }
    }
    const hotspots = step.annotations.filter(a => a.type === 'hotspot' && a.label);
    for (const hs of hotspots) {
      if (hs.type === 'hotspot' && hs.label) {
        bodyLines.push({
          text: `Click (${hs.stepBadge || stepNum}): ${hs.label}`,
          sizePt: 12,
          bold: true,
          colorHex: textHex,
        });
      }
    }
    if (step.choices && step.choices.length > 0) {
      const paths = step.choices
        .map(c => `${c.label} -> Step ${stepIndexById.get(c.targetStepId) ?? '?'}`)
        .join('  |  ');
      bodyLines.push({ text: `Paths: ${paths}`, sizePt: 12, bold: true, colorHex: accentHex });
    }
    for (const widget of step.widgets ?? []) {
      appendWidgetPptxLines(widget, bodyLines, accentHex, textHex, mutedHex, greenHex);
    }

    if (bodyLines.length > 0) {
      const bx = slideImage ? 8140000 : 540000;
      const bw = slideImage ? SLIDE_W - 8680000 : SLIDE_W - 1080000;
      shapes.push(
        textBoxXml(
          nextId++,
          'StepNotes',
          bx,
          1120000,
          bw,
          4900000,
          bodyLines,
          step.codeBlock ? codeBgHex : surfaceHex
        )
      );
    }

    if (watermarkLabel) {
      shapes.push(
        textBoxXml(
          nextId++,
          'SlideWatermark',
          SLIDE_W - 4300000,
          240000,
          3760000,
          320000,
          [{ text: watermarkLabel, sizePt: 9, bold: true, colorHex: '9a3412' }],
          'ffedd5'
        )
      );
    }

    if (footerLine) {
      shapes.push(
        textBoxXml(
          nextId++,
          'SlideFooter',
          540000,
          SLIDE_H - 460000,
          SLIDE_W - 1080000,
          300000,
          [{ text: footerLine, sizePt: 9, colorHex: mutedHex }]
        )
      );
    }

    entries.push({
      name: `ppt/slides/slide${slideNum}.xml`,
      data: TEXT_ENCODER.encode(wrapSlideXml(shapes.join('\n'), bgHex)),
    });

    const rels = [
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`,
      ...(slideImage
        ? [
            `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${slideImage.filename}"/>`,
          ]
        : []),
    ].join('');
    entries.push({
      name: `ppt/slides/_rels/slide${slideNum}.xml.rels`,
      data: TEXT_ENCODER.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`
      ),
    });
    slideFiles.push({ index: slideNum, image: slideImage });
  });

  const hasPng = slideFiles.some(s => s.image?.ext === 'png');
  const hasJpeg = slideFiles.some(s => s.image?.ext === 'jpeg');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasPng ? '<Default Extension="png" ContentType="image/png"/>' : ''}
  ${hasJpeg ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ''}
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slideFiles
    .map(
      s =>
        `<Override PartName="/ppt/slides/slide${s.index}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join('\n  ')}
</Types>`;

  const presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>
    ${slideFiles
      .map((s, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
      .join('\n    ')}
  </p:sldIdLst>
  <p:sldSz cx="${SLIDE_W}" cy="${SLIDE_H}" type="screen16x9"/>
  <p:notesSz cx="${SLIDE_H}" cy="${SLIDE_W}"/>
</p:presentation>`;

  const presRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  ${slideFiles
    .map(
      (s, i) =>
        `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${s.index}.xml"/>`
    )
    .join('\n  ')}
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`;

  const slideMasterXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`;

  const slideMasterRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`;

  const slideLayoutXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`;

  const slideLayoutRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`;

  const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="StepGuide">
  <a:themeElements>
    <a:clrScheme name="StepGuide">
      <a:dk1><a:srgbClr val="0F172A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="334155"/></a:dk2><a:lt2><a:srgbClr val="F8FAFC"/></a:lt2>
      <a:accent1><a:srgbClr val="${accentHex}"/></a:accent1><a:accent2><a:srgbClr val="2563EB"/></a:accent2>
      <a:accent3><a:srgbClr val="047857"/></a:accent3><a:accent4><a:srgbClr val="D97706"/></a:accent4>
      <a:accent5><a:srgbClr val="DC2626"/></a:accent5><a:accent6><a:srgbClr val="7C3AED"/></a:accent6>
      <a:hlink><a:srgbClr val="2563EB"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="StepGuide"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>
    <a:fmtScheme name="StepGuide"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
  </a:themeElements>
</a:theme>`;

  const allEntries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: TEXT_ENCODER.encode(contentTypesXml) },
    { name: '_rels/.rels', data: TEXT_ENCODER.encode(rootRelsXml) },
    { name: 'ppt/presentation.xml', data: TEXT_ENCODER.encode(presentationXml) },
    { name: 'ppt/_rels/presentation.xml.rels', data: TEXT_ENCODER.encode(presRelsXml) },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: TEXT_ENCODER.encode(slideMasterXml) },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: TEXT_ENCODER.encode(slideMasterRelsXml) },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: TEXT_ENCODER.encode(slideLayoutXml) },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: TEXT_ENCODER.encode(slideLayoutRelsXml) },
    { name: 'ppt/theme/theme1.xml', data: TEXT_ENCODER.encode(themeXml) },
    ...entries,
  ];

  return buildZipArchive(allEntries);
}
