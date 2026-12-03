import type { MediaMimeType, RedactionAnnotation } from '../core/schema.js';
import { applyRedactionsToRgba, type RedactRgbaOptions } from './redactPixels.js';

export interface BakeImageOptions extends RedactRgbaOptions {
  maxWidth?: number;
  quality?: number;
  preferredMimeType?: 'image/webp' | 'image/png';
}

export interface BakedImageResult {
  dataUrl: string;
  mimeType: MediaMimeType;
  width: number;
  height: number;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode source image for redaction baking.'));
    img.src = src;
  });
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  preferredMimeType: 'image/webp' | 'image/png',
  quality: number
): { dataUrl: string; mimeType: MediaMimeType } {
  const clampedQuality = Math.max(0.4, Math.min(0.98, quality));
  if (preferredMimeType === 'image/webp') {
    const webp = canvas.toDataURL('image/webp', clampedQuality);
    if (webp.startsWith('data:image/webp')) {
      return { dataUrl: webp, mimeType: 'image/webp' };
    }
  }
  return {
    dataUrl: canvas.toDataURL('image/png'),
    mimeType: 'image/png',
  };
}

/**
 * Browser-side destructive redaction & downscaling pipeline.
 * Draws the source image into an offscreen HTMLCanvasElement (stripping EXIF/metadata),
 * destructively overwrites all redacted rectangles directly in RGBA ImageData,
 * and re-encodes to WebP (with PNG fallback).
 */
export async function bakeAndCompressImageDataUrl(
  src: string,
  redactions: readonly RedactionAnnotation[],
  options?: BakeImageOptions
): Promise<BakedImageResult> {
  const img = await loadHtmlImage(src);
  const naturalWidth = Math.max(1, img.naturalWidth || img.width);
  const naturalHeight = Math.max(1, img.naturalHeight || img.height);
  const maxWidth = options?.maxWidth ?? 1600;
  const scale = naturalWidth > maxWidth ? maxWidth / naturalWidth : 1;
  const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for redaction baking.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  if (redactions.length > 0) {
    const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
    const { data: baked } = applyRedactionsToRgba(
      imageData.data,
      targetWidth,
      targetHeight,
      redactions,
      options
    );
    imageData.data.set(baked);
    ctx.putImageData(imageData, 0, 0);
  }

  const encoded = encodeCanvas(
    canvas,
    options?.preferredMimeType ?? 'image/webp',
    options?.quality ?? 0.82
  );

  return {
    dataUrl: encoded.dataUrl,
    mimeType: encoded.mimeType,
    width: targetWidth,
    height: targetHeight,
  };
}
