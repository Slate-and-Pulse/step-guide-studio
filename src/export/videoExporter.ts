/**
 * 100% local, zero-dependency animated Video Step-Reel exporter (Canvas + MediaRecorder).
 * Renders each baked step onto a 1280x720 HD canvas with smooth progress bar,
 * annotations, and animated pulsing hotspot rings, exporting a .webm or .mp4 video locally.
 */

import { stripMarkdownToPlainText } from '../core/safeMarkdown.js';
import { COORD_MAX, type StepGuideV1, type StepItem } from '../core/schema.js';
import { GUIDE_THEMES, getThemeCssVars, isHexColor } from '../core/themes.js';

export interface VideoReelOptions {
  secondsPerStep?: number;
  width?: number;
  height?: number;
  fps?: number;
  onProgress?: (currentStep: number, totalSteps: number) => void;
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

function resolveCanvasColor(
  color: string | undefined,
  vars: Record<string, string>,
  fallbackKey = '--sg-accent'
): string {
  if (!color) return vars[fallbackKey] ?? '#ea580c';
  if (isHexColor(color)) return color;
  if (color === 'amber') return vars['--sg-amber'] ?? '#d97706';
  if (color === 'green') return vars['--sg-green'] ?? '#047857';
  if (color === 'red') return vars['--sg-red'] ?? '#dc2626';
  return vars['--sg-accent'] ?? '#2563eb';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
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
  phase: number, // 0..1 animation progress within this step
  vars: Record<string, string>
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

  ctx.fillStyle = muted;
  ctx.font = '600 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(guide.title, padX + 144, 43);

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

    // Draw vector annotations over baked image
    for (const ann of step.annotations) {
      if (ann.type === 'highlight') {
        const c = resolveCanvasColor(ann.color, vars);
        const rx = drawX + (ann.x / COORD_MAX) * drawW;
        const ry = drawY + (ann.y / COORD_MAX) * drawH;
        const rw = (ann.w / COORD_MAX) * drawW;
        const rh = (ann.h / COORD_MAX) * drawH;
        ctx.strokeStyle = c;
        ctx.lineWidth = 3;
        ctx.strokeRect(rx, ry, rw, rh);
      } else if (ann.type === 'arrow') {
        const c = resolveCanvasColor(ann.color, vars);
        const x1 = drawX + (ann.x1 / COORD_MAX) * drawW;
        const y1 = drawY + (ann.y1 / COORD_MAX) * drawH;
        const x2 = drawX + (ann.x2 / COORD_MAX) * drawW;
        const y2 = drawY + (ann.y2 / COORD_MAX) * drawH;
        ctx.strokeStyle = c;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const head = 14;
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
      } else if (ann.type === 'hotspot') {
        const c = resolveCanvasColor(ann.color, vars, '--sg-hotspot');
        const cx = drawX + (ann.x / COORD_MAX) * drawW;
        const cy = drawY + (ann.y / COORD_MAX) * drawH;
        const pulse = (phase * 2) % 1;
        // Expanding pulse ring
        ctx.save();
        ctx.globalAlpha = alpha * (1 - pulse) * 0.7;
        ctx.strokeStyle = c;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 14 + pulse * 24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        // Core badge
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(cx, cy, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ann.stepBadge || String(stepIndex + 1), cx, cy + 0.5);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
      }
    }
  } else {
    // Note / Code / Diagram text card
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
      drawRoundedRect(ctx, stageX + 36, curY, stageW - 72, Math.min(260, stageY + stageH - curY - 24), 10);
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
  const secondsPerStep = Math.max(1.2, options.secondsPerStep ?? 2.4);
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

  // Preload all baked step images
  const images = await Promise.all(
    bakedGuide.steps.map(step => (step.media?.src ? loadImg(step.media.src) : Promise.resolve(null)))
  );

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
  recorder.start();

  for (let s = 0; s < bakedGuide.steps.length; s += 1) {
    options.onProgress?.(s + 1, bakedGuide.steps.length);
    const step = bakedGuide.steps[s]!;
    const img = images[s] ?? null;
    for (let f = 0; f < framesPerStep; f += 1) {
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
        phase,
        themeVars
      );
      await new Promise<void>(r => window.setTimeout(r, frameDelayMs));
    }
  }

  recorder.stop();
  stream.getTracks().forEach(t => t.stop());
  const blob = await stoppedPromise;

  return {
    blob,
    mimeType: format.mimeType,
    ext: format.ext,
    durationMs: Math.round(bakedGuide.steps.length * secondsPerStep * 1000),
  };
}
