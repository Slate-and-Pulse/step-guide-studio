import {
  type RedactionAnnotation,
  type StepGuideV1,
  type StepItem,
  type ViewMode,
  canonicalizeStepGuide,
} from '../core/schema.js';
import { GUIDE_THEMES, serializeThemeCssBlock } from '../core/themes.js';
import { sanitizeSvgMarkup } from '../core/validate.js';
import { bakeAndCompressImageDataUrl, type BakeImageOptions } from '../media/redactBaker.js';
import { stripRedactionAnnotations } from '../media/redactPixels.js';

export class UnbakedRedactionError extends Error {
  readonly stepIds: readonly string[];

  constructor(stepIds: readonly string[]) {
    super(
      `Cannot export guide with unbaked redactions on step(s): ${stepIds.join(', ')}. Bake redactions into image pixels before exporting.`
    );
    this.name = 'UnbakedRedactionError';
    this.stepIds = stepIds;
  }
}

export interface HtmlExportOptions {
  viewerJs: string;
  viewerCss: string;
  defaultViewMode?: ViewMode;
  allowUnbakedRedactions?: boolean;
}

export function findUnbakedRedactionStepIds(guide: StepGuideV1): string[] {
  const ids: string[] = [];
  for (const step of guide.steps) {
    const hasRedactions = step.annotations.some(a => a.type === 'redaction');
    if (hasRedactions && !step.media?.redactionsBaked) {
      ids.push(step.id);
    }
  }
  return ids;
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safely escapes JSON so it can never break out of a <script type="application/json"> tag.
 */
export function escapeJsonForScriptTag(jsonString: string): string {
  return jsonString
    .replace(/<\/script/gi, '<\\/script')
    .replace(/<!--/g, '<\\!--')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeInlineScript(jsSource: string): string {
  return jsSource.replace(/<\/script/gi, '<\\/script');
}

function sanitizeGuideForExport(guide: StepGuideV1, defaultViewMode?: ViewMode): StepGuideV1 {
  const canonical = canonicalizeStepGuide({
    ...guide,
    defaultViewMode: defaultViewMode ?? guide.defaultViewMode,
    steps: guide.steps.map(step => {
      const sanitizedStep: StepItem = {
        ...step,
        annotations: step.annotations.filter(a => a.type !== 'redaction'),
      };
      if (sanitizedStep.diagramSvg) {
        sanitizedStep.diagramSvg = sanitizeSvgMarkup(sanitizedStep.diagramSvg).svg;
      }
      return sanitizedStep;
    }),
  });
  return canonical;
}

/**
 * Browser-side helper that destructively bakes every redaction rectangle and
 * downscales/WebP-compresses all image steps prior to HTML/Markdown export.
 */
export async function prepareBakedGuideForExport(
  guide: StepGuideV1,
  options?: BakeImageOptions
): Promise<StepGuideV1> {
  const bakedSteps: StepItem[] = [];

  for (const step of guide.steps) {
    if (!step.media) {
      bakedSteps.push(step);
      continue;
    }

    const redactions = step.annotations.filter(
      (a): a is RedactionAnnotation => a.type === 'redaction'
    );

    const baked = await bakeAndCompressImageDataUrl(step.media.src, redactions, options);
    const updatedStep: StepItem = {
      ...step,
      media: {
        ...step.media,
        src: baked.dataUrl,
        mimeType: baked.mimeType,
        width: baked.width,
        height: baked.height,
        redactionsBaked: true,
      },
    };
    bakedSteps.push(stripRedactionAnnotations(updatedStep, baked.dataUrl));
  }

  return canonicalizeStepGuide({
    ...guide,
    steps: bakedSteps,
  });
}

/**
 * Generates a complete, self-contained, zero-network single-file Interactive HTML walkthrough.
 * Enforces that all redactions have already been destructively baked into pixels.
 */
export function exportGuideToInteractiveHtml(
  guide: StepGuideV1,
  options: HtmlExportOptions
): string {
  const unbaked = findUnbakedRedactionStepIds(guide);
  if (unbaked.length > 0 && !options.allowUnbakedRedactions) {
    throw new UnbakedRedactionError(unbaked);
  }

  const exportGuide = sanitizeGuideForExport(guide, options.defaultViewMode);
  const theme = GUIDE_THEMES[exportGuide.theme] ?? GUIDE_THEMES['paper-light'];
  const themeCss = serializeThemeCssBlock(
    exportGuide.theme,
    ':root',
    exportGuide.brand?.accentColor
  );
  const safeTitle = escapeHtmlText(exportGuide.title);
  const safeJson = escapeJsonForScriptTag(JSON.stringify(exportGuide));
  const safeViewerJs = escapeInlineScript(options.viewerJs);
  const safeViewerCss = options.viewerCss.replace(/<\/style/gi, '<\\/style');

  const csp =
    "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline';";

  return [
    '<!DOCTYPE html>',
    `<html lang="en" data-sg-theme="${escapeHtmlText(exportGuide.theme)}">`,
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    `  <meta http-equiv="Content-Security-Policy" content="${csp}">`,
    `  <meta name="color-scheme" content="${theme.colorScheme}">`,
    `  <title>${safeTitle} | Step Guide Studio</title>`,
    '  <style>',
    themeCss,
    safeViewerCss,
    '  </style>',
    '</head>',
    '<body>',
    '  <noscript>',
    `    <div style="max-width:720px;margin:24px auto;padding:16px 20px;font-family:system-ui,sans-serif;border:1px solid #cbd5e1;border-radius:12px;background:#ffffff;color:#0f172a;"><strong>JavaScript is required for Interactive Tour mode.</strong> Enable JavaScript in your browser to step through ${safeTitle}.</div>`,
    '  </noscript>',
    '  <div id="app"></div>',
    `  <script type="application/json" id="stepguide-data">${safeJson}</script>`,
    `  <script>${safeViewerJs}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
