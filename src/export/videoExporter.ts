/**
 * 100% local, zero-dependency animated Video Step-Reel exporter (Canvas + MediaRecorder).
 * Renders each baked step onto a 1280x720 HD canvas with smooth progress bar,
 * full visual annotations (hotspots, arrows, highlights, callouts, zoom loupes),
 * rasterized SVG diagrams, and animated pulsing hotspot rings.
 */

import { stripMarkdownToPlainText } from '../core/safeMarkdown.js';
import type { StepGuideV1, StepItem } from '../core/schema.js';
import { GUIDE_THEMES, getThemeCssVars } from '../core/themes.js';
import {
  drawExportWatermarkOnCanvas,
  drawRoundedRect,
  drawStepAnnotationsOnCanvas,
  rasterizeSvgToPngDataUrl,
} from '../media/annotationRenderer.js';

export interface VideoReelOptions {
  secondsPerStep?: number;
  width?: number;
  height?: number;
  fps?: number;
  watermarkText?: string;
  signal?: AbortSignal;
  onProgress?: (currentStep: number, totalSteps: number, progress?: number) => void;
}

export interface VideoReelResult {
  blob: Blob;
  mimeType: string;
  ext: 'webm' | 'mp4';
  durationMs: number;
}

function pickSupportedRecorderMime(): { mimeType: string; ext: 'webm' | 'mp4' } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: Array<{ mimeType: string; ext: 'webm' | 'mp4' }> = [
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
    { mimeType: 'video/mp4', ext: 'mp4' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return null;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const words = text.split(/\s+/).filter(Boolean);
  let line = '';
  let drawn = 0;
  let curY = y;
  for (let i = 0; i < words.length; i += 1) {
    const test = line ? `${line} ${words[i]}` : words[i]!;
    if (ctx.measureText(test).width > maxWidth && line) {
      drawn += 1;
      const out = drawn === maxLines && i < words.length ? `${line}...` : line;
      ctx.fillText(out, x, curY);
      curY += lineHeight;
      if (drawn >= maxLines) return curY;
      line = words[i]!;
    } else {
      line = test;
    }
  }
  if (line && drawn < maxLines) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

function drawStepFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  guide: StepGuideV1,
  step: StepItem,
  stepIndex: number,
  totalSteps: number,
  img: HTMLImageElement | null,
  logoImg: HTMLImageElement | null,
  phase: number,
  vars: Record<string, string>,
  watermarkText?: string
): void {
  const bg = vars['--sg-bg'] ?? '#f6f7f9';
  const surface = vars['--sg-surface'] ?? '#ffffff';
  const border = vars['--sg-border'] ?? '#d7dde6';
  const text = vars['--sg-text'] ?? '#17202a';
  const muted = vars['--sg-text-muted'] ?? '#516072';
  const accent = vars['--sg-accent'] ?? '#2563eb';
  const accentContrast = vars['--sg-accent-contrast'] ?? '#ffffff';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Smooth fade-in at start of each step
  const alpha = Math.min(1, phase / 0.14);
  ctx.save();
  ctx.globalAlpha = alpha;

  // Top progress bar
  const progress = (stepIndex + phase) / Math.max(1, totalSteps);
  ctx.fillStyle = border;
  ctx.fillRect(0, 0, w, 6);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, Math.round(w * progress), 6);

  // Header area
  const padX = 48;
  ctx.fillStyle = accent;
  drawRoundedRect(ctx, padX, 28, 126, 30, 15);
  ctx.fill();
  ctx.fillStyle = accentContrast;
  ctx.font = '700 14px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Step ${stepIndex + 1} of ${totalSteps}`, padX + 16, 43);

  const logoReserve = logoImg && logoImg.naturalWidth > 0 ? 150 : 0;
  ctx.fillStyle = muted;
  ctx.font = '600 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(guide.title, padX + 144, 43, Math.max(120, w - padX * 2 - 150 - logoReserve));

  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const maxLogoH = 30;
    const maxLogoW = 130;
    const lScale = Math.min(maxLogoW / logoImg.naturalWidth, maxLogoH / logoImg.naturalHeight);
    const lw = logoImg.naturalWidth * lScale;
    const lh = logoImg.naturalHeight * lScale;
    ctx.drawImage(logoImg, w - padX - lw, 28 + (maxLogoH - lh) / 2, lw, lh);
  }

  ctx.fillStyle = text;
  ctx.font = '700 28px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(step.title, padX, 70, w - padX * 2);

  // Main stage card
  const stageX = padX;
  const stageY = 114;
  const stageW = w - padX * 2;
  const stageH = h - 168;

  ctx.fillStyle = surface;
  drawRoundedRect(ctx, stageX, stageY, stageW, stageH, 16);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const innerPad = 14;
    const maxW = stageW - innerPad * 2;
    const maxH = stageH - innerPad * 2;
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const drawX = stageX + (stageW - drawW) / 2;
    const drawY = stageY + (stageH - drawH) / 2;

    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    drawStepAnnotationsOnCanvas(ctx, step.annotations, {
      drawX,
      drawY,
      drawW,
      drawH,
      sourceImage: img,
      stepNumber: stepIndex + 1,
      themeVars: vars,
      pulsePhase: phase,
      baseAlpha: alpha,
      showHotspotLabels: true,
    });
  } else {
    // Note / Code text card
    let curY = stageY + 34;
    if (step.callout) {
      ctx.fillStyle = accent;
      ctx.font = '700 18px system-ui, sans-serif';
      curY = drawWrappedText(
        ctx,
        `${step.callout.tone.toUpperCase()}: ${step.callout.text}`,
        stageX + 36,
        curY,
        stageW - 72,
        26,
        3
      );
      curY += 14;
    }
    if (step.bodyMarkdown?.trim()) {
      ctx.fillStyle = text;
      ctx.font = '500 20px system-ui, sans-serif';
      curY = drawWrappedText(
        ctx,
        stripMarkdownToPlainText(step.bodyMarkdown),
        stageX + 36,
        curY,
        stageW - 72,
        30,
        9
      );
      curY += 12;
    }
    if (step.codeBlock?.code) {
      ctx.fillStyle = vars['--sg-code-bg'] ?? '#f1f5f9';
      drawRoundedRect(
        ctx,
        stageX + 36,
        curY,
        stageW - 72,
        Math.min(260, stageY + stageH - curY - 24),
        10
      );
      ctx.fill();
      ctx.fillStyle = text;
      ctx.font = '500 16px ui-monospace, SFMono-Regular, Menlo, monospace';
      const lines = step.codeBlock.code.split('\n').slice(0, 10);
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, stageX + 52, curY + 18 + idx * 22, stageW - 104);
      });
    }
  }

  // Bottom footer bar
  ctx.fillStyle = muted;
  ctx.font = '500 13px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  const footerText =
    guide.brand?.footerText ||
    (guide.brand?.hideAttribution ? '' : 'Created offline with Step Guide Studio (stepguide.studio)');
  if (footerText) {
    ctx.fillText(footerText, padX, h - 26);
  }

  // Optional diagonal compliance or Pro-preview watermark
  if (watermarkText?.trim()) {
    drawExportWatermarkOnCanvas(ctx, w, h, watermarkText.trim());
  }

  ctx.restore();
}

/**
 * Records a baked StepGuideV1 into an animated HD video reel completely locally in the browser.
 */
export async function exportGuideToVideoReel(
  bakedGuide: StepGuideV1,
  options: VideoReelOptions = {}
): Promise<VideoReelResult> {
  const format = pickSupportedRecorderMime();
  if (!format) {
    throw new Error('Video recording (MediaRecorder) is not supported in this browser.');
  }
  if (bakedGuide.steps.length === 0) {
    throw new Error('Add at least one step before exporting a video reel.');
  }

  const width = options.width ?? 1280;
  const height = options.height ?? 720;
  const fps = options.fps ?? 24;
  const secondsPerStep = Math.max(1.2, Math.min(8, options.secondsPerStep ?? 2.2));
  const framesPerStep = Math.round(fps * secondsPerStep);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas for video reel rendering.');
  }

  const themeVars = getThemeCssVars(
    GUIDE_THEMES[bakedGuide.theme] ? bakedGuide.theme : 'paper-light',
    bakedGuide.brand?.accentColor
  );

  // Preload step images (including rasterized SVG diagrams) and optional brand logo
  const [images, logoImg] = await Promise.all([
    Promise.all(
      bakedGuide.steps.map(async step => {
        if (step.media?.src) return loadImg(step.media.src);
        if (step.kind === 'diagram' && step.diagramSvg) {
          const rasterized = await rasterizeSvgToPngDataUrl(step.diagramSvg, {
            width: 1180,
            bgHex: themeVars['--sg-surface'] ?? '#ffffff',
          });
          if (rasterized) return loadImg(rasterized.dataUrl);
        }
        return null;
      })
    ),
    bakedGuide.brand?.logoSrc ? loadImg(bakedGuide.brand.logoSrc) : Promise.resolve(null),
  ]);

  if (options.signal?.aborted) {
    throw new Error('Video export cancelled.');
  }

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: format.mimeType,
    videoBitsPerSecond: 2_500_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = e => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stoppedPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: format.mimeType }));
    recorder.onerror = () => reject(new Error('MediaRecorder failed during video reel export.'));
  });

  const frameDelayMs = Math.round(1000 / fps);
  const totalFrames = Math.max(1, bakedGuide.steps.length * framesPerStep);
  recorder.start();

  try {
    for (let s = 0; s < bakedGuide.steps.length; s += 1) {
      const step = bakedGuide.steps[s]!;
      const img = images[s] ?? null;
      for (let f = 0; f < framesPerStep; f += 1) {
        if (options.signal?.aborted) {
          throw new Error('Video export cancelled.');
        }
        if (f === 0 || f === framesPerStep - 1 || f % 4 === 0) {
          const fraction = Math.min(1, (s * framesPerStep + f + 1) / totalFrames);
          options.onProgress?.(s + 1, bakedGuide.steps.length, fraction);
        }
        const phase = framesPerStep > 1 ? f / (framesPerStep - 1) : 1;
        drawStepFrame(
          ctx,
          width,
          height,
          bakedGuide,
          step,
          s,
          bakedGuide.steps.length,
          img,
          logoImg,
          phase,
          themeVars,
          options.watermarkText
        );
        await new Promise<void>(r => window.setTimeout(r, frameDelayMs));
      }
    }
  } finally {
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    stream.getTracks().forEach(t => t.stop());
  }

  const blob = await stoppedPromise;

  return {
    blob,
    mimeType: format.mimeType,
    ext: format.ext,
    durationMs: Math.round(bakedGuide.steps.length * secondsPerStep * 1000),
  };
}
