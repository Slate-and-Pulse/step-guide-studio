/**
 * Shared 2D Canvas annotation renderer and SVG rasterizer.
 * Used by Video Walkthrough export, Word (.docx) export, and PowerPoint (.pptx) export
 * so visual annotations (hotspots, arrows, highlights, callouts, zoom loupes) and SVG
 * diagrams appear consistently across every Pro export format.
 */

import {
  COORD_MAX,
  type StepAnnotation,
  type StepGuideV1,
  type StepItem,
  canonicalizeStepGuide,
} from '../core/schema.js';
import {
  GUIDE_THEMES,
  getContrastTextColor,
  getThemeCssVars,
  isHexColor,
} from '../core/themes.js';
import { sanitizeSvgMarkup } from '../core/validate.js';

export interface DrawAnnotationsOptions {
  /** Image drawing rectangle inside the target canvas */
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
  /** Source image element (required for zoomLoupe magnified crop rendering) */
  sourceImage?: HTMLImageElement | null;
  /** 1-based step number for fallback hotspot badge text */
  stepNumber: number;
  /** Theme CSS variable map from getThemeCssVars() */
  themeVars: Record<string, string>;
  /** 0..1 animation phase for animated pulsing hotspot rings (omit for static exports) */
  pulsePhase?: number;
  /** Global alpha multiplier (e.g. step fade-in in video export) */
  baseAlpha?: number;
  /** Render compact hotspot labels beside badges (great for static DOCX/PPTX) */
  showHotspotLabels?: boolean;
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function resolveCanvasColor(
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

function hexWithAlpha(hex: string, alpha: number): string {
  if (!isHexColor(hex)) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      if (lines.length + 1 >= maxLines) {
        lines.push(`${current}...`);
        return lines;
      }
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

/**
 * Renders all visual StepAnnotation overlays (highlight, zoomLoupe, arrow, callout, hotspot)
 * onto a 2D canvas within the drawn screenshot bounds.
 */
export function drawStepAnnotationsOnCanvas(
  ctx: CanvasRenderingContext2D,
  annotations: readonly StepAnnotation[],
  opts: DrawAnnotationsOptions
): void {
  const {
    drawX,
    drawY,
    drawW,
    drawH,
    sourceImage,
    stepNumber,
    themeVars,
    pulsePhase,
    baseAlpha = 1,
    showHotspotLabels = false,
  } = opts;

  if (drawW <= 0 || drawH <= 0 || annotations.length === 0) return;

  // Scale stroke/badge typography proportionally for sharp output at any resolution
  const unit = Math.max(0.75, Math.min(1.65, drawW / 1080));

  // 1. Highlights (bottom visual layer)
  for (const ann of annotations) {
    if (ann.type !== 'highlight') continue;
    const c = resolveCanvasColor(ann.color, themeVars);
    const rx = drawX + (ann.x / COORD_MAX) * drawW;
    const ry = drawY + (ann.y / COORD_MAX) * drawH;
    const rw = (ann.w / COORD_MAX) * drawW;
    const rh = (ann.h / COORD_MAX) * drawH;

    ctx.save();
    drawRoundedRect(ctx, rx, ry, rw, rh, 6 * unit);
    ctx.fillStyle = hexWithAlpha(c, 0.14);
    ctx.fill();
    ctx.strokeStyle = c;
    ctx.lineWidth = 3 * unit;
    ctx.stroke();
    ctx.restore();
  }

  // 2. Zoom Loupes (magnified crop overlay)
  if (sourceImage && sourceImage.naturalWidth > 0 && sourceImage.naturalHeight > 0) {
    for (const ann of annotations) {
      if (ann.type !== 'zoomLoupe') continue;
      const sx = (ann.x / COORD_MAX) * sourceImage.naturalWidth;
      const sy = (ann.y / COORD_MAX) * sourceImage.naturalHeight;
      const sw = Math.max(4, (ann.w / COORD_MAX) * sourceImage.naturalWidth);
      const sh = Math.max(4, (ann.h / COORD_MAX) * sourceImage.naturalHeight);

      const zoom = Math.max(1.25, Math.min(4, ann.zoomFactor || 2));
      const baseW = (ann.w / COORD_MAX) * drawW;
      const baseH = (ann.h / COORD_MAX) * drawH;
      const outW = Math.min(drawW * 0.65, baseW * Math.min(zoom, 2.2));
      const outH = Math.min(drawH * 0.65, baseH * Math.min(zoom, 2.2));

      const centerX = drawX + ((ann.x + ann.w / 2) / COORD_MAX) * drawW;
      const centerY = drawY + ((ann.y + ann.h / 2) / COORD_MAX) * drawH;
      const ox = Math.max(drawX + 6, Math.min(drawX + drawW - outW - 6, centerX - outW / 2));
      const oy = Math.max(drawY + 6, Math.min(drawY + drawH - outH - 6, centerY - outH / 2));
      const radius = 10 * unit;
      const accent = themeVars['--sg-accent'] ?? '#2563eb';

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.34)';
      ctx.shadowBlur = 16 * unit;
      ctx.shadowOffsetY = 6 * unit;
      drawRoundedRect(ctx, ox, oy, outW, outH, radius);
      ctx.fillStyle = themeVars['--sg-surface'] ?? '#ffffff';
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRect(ctx, ox, oy, outW, outH, radius);
      ctx.clip();
      ctx.drawImage(sourceImage, sx, sy, sw, sh, ox, oy, outW, outH);
      ctx.restore();

      ctx.save();
      drawRoundedRect(ctx, ox, oy, outW, outH, radius);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3 * unit;
      ctx.stroke();

      // Compact magnification badge
      const badgeLabel = `${Number(zoom.toFixed(1))}x`;
      ctx.font = `700 ${Math.round(11 * unit)}px system-ui, -apple-system, sans-serif`;
      const bw = ctx.measureText(badgeLabel).width + 14 * unit;
      const bh = 20 * unit;
      drawRoundedRect(ctx, ox + outW - bw - 6 * unit, oy + 6 * unit, bw, bh, 999);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.fillStyle = getContrastTextColor(accent);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeLabel, ox + outW - bw / 2 - 6 * unit, oy + 6 * unit + bh / 2);
      ctx.restore();
    }
  }

  // 3. Arrows
  for (const ann of annotations) {
    if (ann.type !== 'arrow') continue;
    const c = resolveCanvasColor(ann.color, themeVars);
    const x1 = drawX + (ann.x1 / COORD_MAX) * drawW;
    const y1 = drawY + (ann.y1 / COORD_MAX) * drawH;
    const x2 = drawX + (ann.x2 / COORD_MAX) * drawW;
    const y2 = drawY + (ann.y2 / COORD_MAX) * drawH;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const head = 15 * unit;
    const tipBackX = x2 - (head * 0.7) * Math.cos(angle);
    const tipBackY = y2 - (head * 0.7) * Math.sin(angle);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // White halo for contrast over dark UI regions
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 6.5 * unit;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(tipBackX, tipBackY);
    ctx.stroke();

    ctx.strokeStyle = c;
    ctx.lineWidth = 3.8 * unit;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(tipBackX, tipBackY);
    ctx.stroke();

    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - head * Math.cos(angle - Math.PI / 6),
      y2 - head * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      x2 - head * Math.cos(angle + Math.PI / 6),
      y2 - head * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5 * unit;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Callouts
  for (const ann of annotations) {
    if (ann.type !== 'callout' || !ann.text.trim()) continue;
    const c = resolveCanvasColor(ann.color, themeVars);
    const ax = drawX + (ann.x / COORD_MAX) * drawW;
    const ay = drawY + (ann.y / COORD_MAX) * drawH;

    ctx.save();
    const fontSize = Math.round(13 * unit);
    const lineHeight = Math.round(17 * unit);
    ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
    const maxBoxW = Math.min(280 * unit, drawW * 0.45);
    const padX = 12 * unit;
    const padY = 8 * unit;
    const lines = wrapLines(ctx, ann.text, maxBoxW - padX * 2, 3);
    if (lines.length === 0) {
      ctx.restore();
      continue;
    }
    const textW = Math.max(...lines.map(l => ctx.measureText(l).width));
    const boxW = Math.min(maxBoxW, textW + padX * 2 + 4 * unit);
    const boxH = lines.length * lineHeight + padY * 2;
    const bx = Math.max(drawX + 6, Math.min(drawX + drawW - boxW - 6, ax - boxW / 2));
    const by = Math.max(drawY + 6, Math.min(drawY + drawH - boxH - 6, ay - boxH / 2));

    ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
    ctx.shadowBlur = 10 * unit;
    ctx.shadowOffsetY = 3 * unit;
    drawRoundedRect(ctx, bx, by, boxW, boxH, 8 * unit);
    ctx.fillStyle = themeVars['--sg-surface'] ?? '#ffffff';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = c;
    ctx.lineWidth = 2 * unit;
    ctx.stroke();

    // Accent indicator bar on left
    drawRoundedRect(ctx, bx + 2 * unit, by + 2 * unit, 4 * unit, boxH - 4 * unit, 2 * unit);
    ctx.fillStyle = c;
    ctx.fill();

    ctx.fillStyle = themeVars['--sg-text'] ?? '#17202a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((ln, i) => {
      ctx.fillText(ln, bx + padX + 4 * unit, by + padY + i * lineHeight);
    });
    ctx.restore();
  }

  // 5. Hotspots (top visual layer)
  for (const ann of annotations) {
    if (ann.type !== 'hotspot') continue;
    const c = resolveCanvasColor(ann.color, themeVars, '--sg-hotspot');
    const cx = drawX + (ann.x / COORD_MAX) * drawW;
    const cy = drawY + (ann.y / COORD_MAX) * drawH;
    const radius = 15 * unit;

    ctx.save();
    if (pulsePhase !== undefined) {
      const pulse = (pulsePhase * 2) % 1;
      ctx.save();
      ctx.globalAlpha = baseAlpha * (1 - pulse) * 0.72;
      ctx.strokeStyle = c;
      ctx.lineWidth = 3 * unit;
      ctx.beginPath();
      ctx.arc(cx, cy, radius + pulse * 24 * unit, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      // Static soft halo ring so hotspot stands out crisply in Word/PPTX
      ctx.fillStyle = hexWithAlpha(c, 0.22);
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 6 * unit, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5 * unit;
    ctx.stroke();

    const contrast = isHexColor(c) ? getContrastTextColor(c) : '#ffffff';
    ctx.fillStyle = contrast;
    ctx.font = `700 ${Math.round(13 * unit)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ann.stepBadge || String(stepNumber), cx, cy + 0.5);

    if (showHotspotLabels && ann.label?.trim()) {
      const label = ann.label.trim();
      const fontSize = Math.round(12 * unit);
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
      const padX = 9 * unit;
      const pillH = 24 * unit;
      const pillW = Math.min(240 * unit, ctx.measureText(label).width + padX * 2);
      const preferRight = cx + radius + 10 * unit + pillW <= drawX + drawW - 6;
      const px = preferRight
        ? cx + radius + 8 * unit
        : Math.max(drawX + 6, cx - radius - 8 * unit - pillW);
      const py = Math.max(drawY + 6, Math.min(drawY + drawH - pillH - 6, cy - pillH / 2));

      ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
      ctx.shadowBlur = 8 * unit;
      ctx.shadowOffsetY = 2 * unit;
      drawRoundedRect(ctx, px, py, pillW, pillH, 999);
      ctx.fillStyle = themeVars['--sg-surface'] ?? '#ffffff';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.8 * unit;
      ctx.stroke();

      ctx.fillStyle = themeVars['--sg-text'] ?? '#17202a';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px + padX, py + pillH / 2, pillW - padX * 2);
    }
    ctx.restore();
  }
}

function loadBrowserImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Rasterizes an inline SVG string or `data:image/svg+xml` URL to a crisp PNG data URL.
 * Used so SVG diagrams and SVG brand logos embed natively into DOCX, PPTX, and Video.
 */
export async function rasterizeSvgToPngDataUrl(
  svgOrDataUrl: string,
  options?: { width?: number; height?: number; bgHex?: string }
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (typeof document === 'undefined') return null;

  let dataUrl = svgOrDataUrl.trim();
  if (!dataUrl.startsWith('data:image/svg+xml')) {
    const safeSvg = sanitizeSvgMarkup(dataUrl).svg;
    if (!/<svg\b/i.test(safeSvg)) return null;
    dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`;
  }

  const img = await loadBrowserImage(dataUrl);
  if (!img) return null;

  const natW = Math.max(1, img.naturalWidth || options?.width || 1200);
  const natH = Math.max(1, img.naturalHeight || options?.height || 680);
  const maxW = options?.width ?? 1400;
  const scale = natW > maxW ? maxW / natW : Math.min(2, maxW / natW);
  const outW = Math.max(1, Math.round(natW * scale));
  const outH = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (options?.bgHex) {
    ctx.fillStyle = options.bgHex;
    ctx.fillRect(0, 0, outW, outH);
  }
  ctx.drawImage(img, 0, 0, outW, outH);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: outW,
    height: outH,
  };
}

/**
 * Composites visual annotations (hotspots, arrows, highlights, callouts, zoomLoupes)
 * directly onto an already redaction-baked screenshot PNG/JPEG, returning a PNG data URL.
 */
export async function compositeAnnotationsOntoImage(
  src: string,
  annotations: readonly StepAnnotation[],
  stepNumber: number,
  themeVars: Record<string, string>,
  showHotspotLabels = true
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (typeof document === 'undefined') return null;
  const img = await loadBrowserImage(src);
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  drawStepAnnotationsOnCanvas(ctx, annotations, {
    drawX: 0,
    drawY: 0,
    drawW: canvas.width,
    drawH: canvas.height,
    sourceImage: img,
    stepNumber,
    themeVars,
    showHotspotLabels,
  });

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
  };
}

export function drawExportWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  watermarkText: string
): void {
  const label = watermarkText.trim().slice(0, 80);
  if (!label || width <= 0 || height <= 0) return;

  ctx.save();
  const fontSize = Math.max(18, Math.min(44, Math.round(Math.min(width, height) * 0.048)));
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const stepX = Math.max(360, ctx.measureText(label).width + 140);
  const stepY = Math.max(180, fontSize * 5.2);

  ctx.translate(width / 2, height / 2);
  ctx.rotate((-24 * Math.PI) / 180);

  const span = Math.hypot(width, height);
  for (let y = -span / 2; y <= span / 2; y += stepY) {
    for (let x = -span / 2; x <= span / 2; x += stepX) {
      ctx.lineWidth = Math.max(2, fontSize * 0.12);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.strokeText(label, x, y);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.fillText(label, x, y);
    }
  }
  ctx.restore();
}

/**
 * Stamps a clean diagonal watermark onto every image step in an already redaction-baked guide.
 * Used for both Pro "CONFIDENTIAL - INTERNAL ONLY" compliance stamps and Free watermarked Pro previews.
 */
export async function applyWatermarkToGuideMedia(
  bakedGuide: StepGuideV1,
  watermarkText: string,
  preferredMimeType: 'image/webp' | 'image/png' = 'image/webp'
): Promise<StepGuideV1> {
  const label = watermarkText.trim();
  if (!label || typeof document === 'undefined') return bakedGuide;

  const nextSteps: StepItem[] = [];
  for (const step of bakedGuide.steps) {
    if (!step.media?.src) {
      nextSteps.push(step);
      continue;
    }
    const img = await loadBrowserImage(step.media.src);
    if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
      nextSteps.push(step);
      continue;
    }
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      nextSteps.push(step);
      continue;
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    drawExportWatermarkOnCanvas(ctx, canvas.width, canvas.height, label);

    let dataUrl =
      preferredMimeType === 'image/webp'
        ? canvas.toDataURL('image/webp', 0.86)
        : canvas.toDataURL('image/png');
    let mimeType: 'image/webp' | 'image/png' = preferredMimeType;
    if (preferredMimeType === 'image/webp' && !dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/png');
      mimeType = 'image/png';
    }
    nextSteps.push({
      ...step,
      media: {
        ...step.media,
        src: dataUrl,
        mimeType,
        width: canvas.width,
        height: canvas.height,
      },
    });
  }

  return canonicalizeStepGuide({
    ...bakedGuide,
    steps: nextSteps,
  });
}

/**
 * Prepares an already redaction-baked guide for static Office exports (Word .docx / PowerPoint .pptx):
 * - Composites visual annotations onto every screenshot PNG
 * - Rasterizes diagram SVG steps to PNG media so diagrams render in Word & PowerPoint
 * - Rasterizes SVG/WebP brand logos to PNG so white-label logos embed cleanly
 * - Optionally stamps a diagonal compliance or Pro-preview watermark onto screenshots
 */
export async function prepareStaticVisualsForOfficeExport(
  bakedGuide: StepGuideV1,
  options?: { watermarkText?: string }
): Promise<StepGuideV1> {
  if (typeof document === 'undefined') return bakedGuide;

  const themeVars = getThemeCssVars(
    GUIDE_THEMES[bakedGuide.theme] ? bakedGuide.theme : 'paper-light',
    bakedGuide.brand?.accentColor
  );

  // Rasterize brand logo to PNG if present and not already PNG/JPEG
  let nextBrand = bakedGuide.brand;
  if (
    bakedGuide.brand?.logoSrc &&
    !/^data:image\/(?:png|jpeg);base64,/i.test(bakedGuide.brand.logoSrc)
  ) {
    let logoPng: string | null = null;
    if (bakedGuide.brand.logoSrc.startsWith('data:image/svg+xml')) {
      const r = await rasterizeSvgToPngDataUrl(bakedGuide.brand.logoSrc, {
        width: 320,
        height: 120,
      });
      logoPng = r?.dataUrl ?? null;
    } else if (bakedGuide.brand.logoSrc.startsWith('data:image/')) {
      const img = await loadBrowserImage(bakedGuide.brand.logoSrc);
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const c = document.createElement('canvas');
        c.width = Math.min(320, img.naturalWidth);
        c.height = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * c.width));
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, c.width, c.height);
          logoPng = c.toDataURL('image/png');
        }
      }
    }
    if (logoPng) {
      nextBrand = { ...bakedGuide.brand, logoSrc: logoPng };
    }
  }

  const nextSteps: StepItem[] = [];
  for (let i = 0; i < bakedGuide.steps.length; i += 1) {
    const step = bakedGuide.steps[i]!;
    const visualAnns = step.annotations.filter(a => a.type !== 'redaction');

    if (step.media?.src && visualAnns.length > 0) {
      const composited = await compositeAnnotationsOntoImage(
        step.media.src,
        visualAnns,
        i + 1,
        themeVars,
        true
      );
      if (composited) {
        nextSteps.push({
          ...step,
          media: {
            ...step.media,
            src: composited.dataUrl,
            mimeType: 'image/png',
            width: composited.width,
            height: composited.height,
          },
        });
        continue;
      }
    }

    if (step.kind === 'diagram' && step.diagramSvg && !step.media?.src) {
      const rasterized = await rasterizeSvgToPngDataUrl(step.diagramSvg, {
        width: 1280,
        bgHex: themeVars['--sg-surface'] ?? '#ffffff',
      });
      if (rasterized) {
        nextSteps.push({
          ...step,
          media: {
            src: rasterized.dataUrl,
            mimeType: 'image/png',
            width: rasterized.width,
            height: rasterized.height,
            alt: step.title,
            redactionsBaked: true,
          },
        });
        continue;
      }
    }

    nextSteps.push(step);
  }

  const prepared = canonicalizeStepGuide({
    ...bakedGuide,
    brand: nextBrand,
    steps: nextSteps,
  });

  if (options?.watermarkText?.trim()) {
    return applyWatermarkToGuideMedia(prepared, options.watermarkText.trim(), 'image/png');
  }
  return prepared;
}
