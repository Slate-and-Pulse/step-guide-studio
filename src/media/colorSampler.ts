/**
 * Offline dominant brand color sampler for uploaded logos (PNG, WebP, JPEG, SVG).
 * Uses a pure RGBA histogram helper (unit-testable in Node) plus a tiny offscreen
 * <canvas> loader for the browser editor. Zero network calls, zero dependencies.
 */

function toHexByte(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, '0');
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) {
    return { h: 0, s: 0, l };
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  } else if (max === gn) {
    h = ((bn - rn) / d + 2) / 6;
  } else {
    h = ((rn - gn) / d + 4) / 6;
  }
  return { h, s, l };
}

interface ColorBucket {
  weight: number;
  rSum: number;
  gSum: number;
  bSum: number;
}

/**
 * Pure RGBA pixel sampler: finds the dominant saturated, non-neutral brand color
 * while ignoring transparent pixels, near-white, near-black, and low-saturation grays.
 */
export function extractDominantBrandColorFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): string | null {
  const pixelCount = Math.min(Math.floor(rgba.length / 4), Math.max(0, width * height));
  if (pixelCount <= 0) return null;

  const stride = pixelCount > 4096 ? Math.max(1, Math.floor(pixelCount / 4096)) : 1;
  const buckets = new Map<number, ColorBucket>();

  for (let p = 0; p < pixelCount; p += stride) {
    const idx = p * 4;
    const a = rgba[idx + 3]!;
    if (a < 128) continue;

    const r = rgba[idx]!;
    const g = rgba[idx + 1]!;
    const b = rgba[idx + 2]!;

    const { s, l } = rgbToHsl(r, g, b);
    // Skip near-white, near-black, and muted neutral grays
    if (l < 0.1 || l > 0.9 || s < 0.22) continue;

    // 4-bit per channel quantization (4096 buckets)
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const weight = (a / 255) * (1 + s * 1.5);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.weight += weight;
      bucket.rSum += r * weight;
      bucket.gSum += g * weight;
      bucket.bSum += b * weight;
    } else {
      buckets.set(key, {
        weight,
        rSum: r * weight,
        gSum: g * weight,
        bSum: b * weight,
      });
    }
  }

  let best: ColorBucket | null = null;
  for (const bucket of buckets.values()) {
    if (!best || bucket.weight > best.weight) {
      best = bucket;
    }
  }

  if (!best || best.weight <= 0) return null;
  return rgbToHex(best.rSum / best.weight, best.gSum / best.weight, best.bSum / best.weight);
}

/**
 * Samples the dominant saturated brand accent color from an image data URL or URL
 * using a tiny offscreen <canvas>. Returns null for monochrome logos or unreadable sources.
 */
export async function sampleBrandColorFromImageSource(src: string): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  const trimmed = src.trim();
  if (!trimmed) return null;

  return new Promise<string | null>(resolve => {
    const img = new Image();
    if (!trimmed.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      try {
        const naturalW = Math.max(1, img.naturalWidth || img.width || 64);
        const naturalH = Math.max(1, img.naturalHeight || img.height || 64);
        const maxSide = 64;
        const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
        const width = Math.max(1, Math.round(naturalW * scale));
        const height = Math.max(1, Math.round(naturalH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const data = ctx.getImageData(0, 0, width, height).data;
        resolve(extractDominantBrandColorFromRgba(data, width, height));
      } catch {
        // Canvas may be tainted for remote HTTPS logos without CORS headers
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = trimmed;
  });
}
