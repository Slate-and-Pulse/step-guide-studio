import type { RedactionAnnotation, StepGuideV1, StepItem } from '../core/schema.js';
import { decodePngToRgba, encodeRgbaToPng } from './nodePngCodec.js';
import { applyRedactionsToRgba, stripRedactionAnnotations } from './redactPixels.js';

export interface NodeBakeResult {
  guide: StepGuideV1;
  bakedStepIds: string[];
  skippedStepIds: string[];
}

function decodeBase64PngDataUrl(dataUrl: string): Buffer | null {
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) return null;
  return Buffer.from(dataUrl.slice(prefix.length), 'base64');
}

/**
 * Headless Node redaction baker for CLI, MCP, and VS Code LM tools.
 * Destructively overwrites pixels inside every redaction box on PNG screenshots,
 * strips redaction metadata, and sets `media.redactionsBaked = true`.
 */
export function bakeStepGuideRedactionsInNode(guide: StepGuideV1): NodeBakeResult {
  const bakedStepIds: string[] = [];
  const skippedStepIds: string[] = [];

  const nextSteps: StepItem[] = guide.steps.map(step => {
    const redactions = step.annotations.filter(
      (a): a is RedactionAnnotation => a.type === 'redaction'
    );
    if (!step.media || redactions.length === 0 || step.media.redactionsBaked) {
      return step;
    }

    const pngBuf = decodeBase64PngDataUrl(step.media.src);
    if (!pngBuf) {
      skippedStepIds.push(step.id);
      return step;
    }

    const decoded = decodePngToRgba(pngBuf);
    const bakedRgba = applyRedactionsToRgba(
      decoded.rgba,
      decoded.width,
      decoded.height,
      redactions
    );
    const bakedPng = encodeRgbaToPng(bakedRgba.data, decoded.width, decoded.height);
    const bakedDataUrl = `data:image/png;base64,${bakedPng.toString('base64')}`;

    bakedStepIds.push(step.id);
    return stripRedactionAnnotations({
      ...step,
      media: {
        ...step.media,
        src: bakedDataUrl,
        mimeType: 'image/png',
        width: decoded.width,
        height: decoded.height,
        redactionsBaked: true,
      },
    });
  });

  return {
    guide: {
      ...guide,
      steps: nextSteps,
    },
    bakedStepIds,
    skippedStepIds,
  };
}
