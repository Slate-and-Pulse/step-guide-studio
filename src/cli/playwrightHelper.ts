import fs from 'node:fs';
import path from 'node:path';
import {
  type CalloutTone,
  type GuideThemeId,
  type RedactionMode,
  type StepAnnotation,
  type StepGuideV1,
  type StepItem,
  createEmptyGuide,
  nextAnnotationId,
  nextStepId,
  serializeStepGuide,
  toPermille,
} from '../core/schema.js';

export interface PlaywrightBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlaywrightLikeLocator {
  boundingBox(): Promise<PlaywrightBox | null>;
}

export interface PlaywrightLikePage {
  viewportSize(): { width: number; height: number } | null;
  url(): string;
  screenshot(options?: { type?: 'png' | 'jpeg' }): Promise<Buffer>;
  locator(selector: string): PlaywrightLikeLocator;
}

export interface CaptureStepOptions {
  title: string;
  note?: string;
  clickSelector?: string;
  hotspotLabel?: string;
  redactSelectors?: readonly string[];
  redactionMode?: RedactionMode;
  callout?: { tone: CalloutTone; text: string };
  inlineImage?: boolean;
}

/**
 * Thin Playwright / browser-agent recorder helper that emits deterministic .stepguide files
 * with normalized 0..10000 hotspot and PII redaction coordinates directly from DOM bounds.
 */
export class StepGuideRecorder {
  readonly guide: StepGuideV1;
  private readonly outputFilePath: string;
  private readonly assetsDirName: string;

  constructor(options: {
    outputFilePath: string;
    title: string;
    subtitle?: string;
    author?: string;
    theme?: GuideThemeId;
    assetsDirName?: string;
  }) {
    this.outputFilePath = path.resolve(options.outputFilePath);
    this.assetsDirName = options.assetsDirName ?? 'assets';
    this.guide = createEmptyGuide({
      title: options.title,
      subtitle: options.subtitle,
      author: options.author,
      theme: options.theme ?? 'paper-light',
    });
  }

  async captureStep(
    page: PlaywrightLikePage,
    options: CaptureStepOptions
  ): Promise<StepItem> {
    const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
    const pngBuffer = await page.screenshot({ type: 'png' });
    const stepId = nextStepId(this.guide.steps);
    const annotations: StepAnnotation[] = [];

    if (options.clickSelector) {
      const box = await page.locator(options.clickSelector).boundingBox();
      if (box) {
        annotations.push({
          id: nextAnnotationId(annotations, 'hs'),
          type: 'hotspot',
          x: toPermille(box.x + box.width / 2, viewport.width),
          y: toPermille(box.y + box.height / 2, viewport.height),
          label: options.hotspotLabel || options.title,
          stepBadge: String(this.guide.steps.length + 1),
          advanceOnClick: true,
        });
      }
    }

    for (const selector of options.redactSelectors ?? []) {
      const box = await page.locator(selector).boundingBox();
      if (!box) continue;
      annotations.push({
        id: nextAnnotationId(annotations, 'red'),
        type: 'redaction',
        x: toPermille(box.x, viewport.width),
        y: toPermille(box.y, viewport.height),
        w: Math.max(1, toPermille(box.width, viewport.width)),
        h: Math.max(1, toPermille(box.height, viewport.height)),
        mode: options.redactionMode ?? 'pixelate',
        strength: 7,
      });
    }

    let mediaSrc: string;
    if (options.inlineImage) {
      mediaSrc = `data:image/png;base64,${pngBuffer.toString('base64')}`;
    } else {
      const assetsAbsDir = path.join(path.dirname(this.outputFilePath), this.assetsDirName);
      fs.mkdirSync(assetsAbsDir, { recursive: true });
      const filename = `${stepId}.png`;
      fs.writeFileSync(path.join(assetsAbsDir, filename), pngBuffer);
      mediaSrc = `./${this.assetsDirName}/${filename}`;
    }

    const step: StepItem = {
      id: stepId,
      kind: 'image',
      title: options.title,
      bodyMarkdown: options.note,
      callout: options.callout,
      media: {
        src: mediaSrc,
        mimeType: 'image/png',
        width: viewport.width,
        height: viewport.height,
        alt: options.title,
      },
      annotations,
      metadata: {
        url: page.url(),
        selector: options.clickSelector,
        source: 'playwright',
      },
    };

    this.guide.steps.push(step);
    return step;
  }

  addCodeStep(options: {
    title: string;
    language: string;
    code: string;
    caption?: string;
    note?: string;
  }): StepItem {
    const step: StepItem = {
      id: nextStepId(this.guide.steps),
      kind: 'code',
      title: options.title,
      bodyMarkdown: options.note,
      codeBlock: {
        language: options.language,
        code: options.code,
        caption: options.caption,
      },
      annotations: [],
      metadata: { source: 'playwright' },
    };
    this.guide.steps.push(step);
    return step;
  }

  save(): string {
    fs.mkdirSync(path.dirname(this.outputFilePath), { recursive: true });
    this.guide.updatedAt = new Date().toISOString();
    fs.writeFileSync(this.outputFilePath, serializeStepGuide(this.guide), 'utf8');
    return this.outputFilePath;
  }
}
