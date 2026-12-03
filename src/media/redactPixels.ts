import {
  COORD_MAX,
  type RedactionAnnotation,
  type StepItem,
  clampCoord,
} from '../core/schema.js';

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RedactRgbaOptions {
  solidColor?: readonly [number, number, number];
}

export function permilleRectToPixels(
  rect: Pick<RedactionAnnotation, 'x' | 'y' | 'w' | 'h'>,
  imageWidth: number,
  imageHeight: number
): PixelRect {
  const x0 = Math.max(
    0,
    Math.min(imageWidth, Math.floor((clampCoord(rect.x) / COORD_MAX) * imageWidth))
  );
  const y0 = Math.max(
    0,
    Math.min(imageHeight, Math.floor((clampCoord(rect.y) / COORD_MAX) * imageHeight))
  );
  const x1 = Math.max(
    x0,
    Math.min(
      imageWidth,
      Math.ceil(((clampCoord(rect.x) + clampCoord(rect.w)) / COORD_MAX) * imageWidth)
    )
  );
  const y1 = Math.max(
    y0,
    Math.min(
      imageHeight,
      Math.ceil(((clampCoord(rect.y) + clampCoord(rect.h)) / COORD_MAX) * imageHeight)
    )
  );
  return {
    x: x0,
    y: y0,
    w: Math.max(0, x1 - x0),
    h: Math.max(0, y1 - y0),
  };
}

function computeBlockSize(
  strength: number | undefined,
  imageWidth: number,
  rect: PixelRect
): number {
  const s = Math.max(1, Math.min(10, Math.round(strength ?? 6)));
  // Scale block size with image resolution so high-DPI captures stay strongly redacted
  const resolutionScale = Math.max(1, imageWidth / 1000);
  const desired = Math.round((6 + s * 2.4) * resolutionScale);
  const minDimension = Math.max(1, Math.min(rect.w, rect.h));
  return Math.max(6, Math.min(desired, Math.max(6, minDimension)));
}

function applyPixelate(
  data: Uint8ClampedArray,
  imageWidth: number,
  rect: PixelRect,
  blockSize: number
): void {
  const endY = rect.y + rect.h;
  const endX = rect.x + rect.w;

  for (let by = rect.y; by < endY; by += blockSize) {
    const blockEndY = Math.min(endY, by + blockSize);
    for (let bx = rect.x; bx < endX; bx += blockSize) {
      const blockEndX = Math.min(endX, bx + blockSize);
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let count = 0;

      for (let py = by; py < blockEndY; py += 1) {
        for (let px = bx; px < blockEndX; px += 1) {
          const idx = (py * imageWidth + px) * 4;
          rSum += data[idx] ?? 0;
          gSum += data[idx + 1] ?? 0;
          bSum += data[idx + 2] ?? 0;
          count += 1;
        }
      }

      if (count === 0) continue;
      const rAvg = Math.round(rSum / count);
      const gAvg = Math.round(gSum / count);
      const bAvg = Math.round(bSum / count);

      for (let py = by; py < blockEndY; py += 1) {
        for (let px = bx; px < blockEndX; px += 1) {
          const idx = (py * imageWidth + px) * 4;
          data[idx] = rAvg;
          data[idx + 1] = gAvg;
          data[idx + 2] = bAvg;
          data[idx + 3] = 255;
        }
      }
    }
  }
}

function applySolid(
  data: Uint8ClampedArray,
  imageWidth: number,
  rect: PixelRect,
  rgb: readonly [number, number, number]
): void {
  const endY = rect.y + rect.h;
  const endX = rect.x + rect.w;
  const [r, g, b] = rgb;

  for (let py = rect.y; py < endY; py += 1) {
    for (let px = rect.x; px < endX; px += 1) {
      const idx = (py * imageWidth + px) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
}

/**
 * Destructive blur: first destroys high-frequency glyph detail via coarse block averaging,
 * then runs multi-pass separable box blur over the redacted region.
 */
function applyDestructiveBlur(
  data: Uint8ClampedArray,
  imageWidth: number,
  rect: PixelRect,
  strength: number | undefined
): void {
  const blockSize = Math.max(8, Math.round(computeBlockSize(strength, imageWidth, rect) * 0.85));
  applyPixelate(data, imageWidth, rect, blockSize);

  const radius = Math.max(3, Math.round(blockSize * 0.6));
  const passes = 2;
  const regionLen = rect.w * rect.h * 4;
  if (regionLen === 0) return;

  const temp = new Uint8ClampedArray(regionLen);

  for (let pass = 0; pass < passes; pass += 1) {
    // Horizontal pass into temp
    for (let ly = 0; ly < rect.h; ly += 1) {
      const py = rect.y + ly;
      for (let lx = 0; lx < rect.w; lx += 1) {
        const minX = Math.max(0, lx - radius);
        const maxX = Math.min(rect.w - 1, lx + radius);
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        const count = maxX - minX + 1;
        for (let sx = minX; sx <= maxX; sx += 1) {
          const srcIdx = (py * imageWidth + (rect.x + sx)) * 4;
          rSum += data[srcIdx] ?? 0;
          gSum += data[srcIdx + 1] ?? 0;
          bSum += data[srcIdx + 2] ?? 0;
        }
        const dstIdx = (ly * rect.w + lx) * 4;
        temp[dstIdx] = Math.round(rSum / count);
        temp[dstIdx + 1] = Math.round(gSum / count);
        temp[dstIdx + 2] = Math.round(bSum / count);
        temp[dstIdx + 3] = 255;
      }
    }

    // Vertical pass from temp back into data
    for (let lx = 0; lx < rect.w; lx += 1) {
      const px = rect.x + lx;
      for (let ly = 0; ly < rect.h; ly += 1) {
        const minY = Math.max(0, ly - radius);
        const maxY = Math.min(rect.h - 1, ly + radius);
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        const count = maxY - minY + 1;
        for (let sy = minY; sy <= maxY; sy += 1) {
          const srcIdx = (sy * rect.w + lx) * 4;
          rSum += temp[srcIdx] ?? 0;
          gSum += temp[srcIdx + 1] ?? 0;
          bSum += temp[srcIdx + 2] ?? 0;
        }
        const dstIdx = ((rect.y + ly) * imageWidth + px) * 4;
        data[dstIdx] = Math.round(rSum / count);
        data[dstIdx + 1] = Math.round(gSum / count);
        data[dstIdx + 2] = Math.round(bSum / count);
        data[dstIdx + 3] = 255;
      }
    }
  }
}

/**
 * Pure RGBA buffer destructive redaction engine.
 * Returns a new Uint8ClampedArray with every redaction rectangle permanently baked
 * into pixels. Pixels outside all redaction rectangles remain byte-identical.
 */
export function applyRedactionsToRgba(
  sourceRgba: Uint8ClampedArray,
  imageWidth: number,
  imageHeight: number,
  redactions: readonly RedactionAnnotation[],
  options?: RedactRgbaOptions
): { data: Uint8ClampedArray; appliedRects: PixelRect[] } {
  const expectedLength = imageWidth * imageHeight * 4;
  if (sourceRgba.length !== expectedLength) {
    throw new Error(
      `Invalid RGBA buffer length: expected ${expectedLength} for ${imageWidth}x${imageHeight}, got ${sourceRgba.length}.`
    );
  }

  const out = new Uint8ClampedArray(sourceRgba);
  const appliedRects: PixelRect[] = [];
  const solidRgb = options?.solidColor ?? [24, 30, 41];

  for (const redaction of redactions) {
    const rect = permilleRectToPixels(redaction, imageWidth, imageHeight);
    if (rect.w <= 0 || rect.h <= 0) continue;

    switch (redaction.mode) {
      case 'pixelate': {
        const blockSize = computeBlockSize(redaction.strength, imageWidth, rect);
        applyPixelate(out, imageWidth, rect, blockSize);
        break;
      }
      case 'solid': {
        applySolid(out, imageWidth, rect, solidRgb);
        break;
      }
      case 'blur': {
        applyDestructiveBlur(out, imageWidth, rect, redaction.strength);
        break;
      }
    }
    appliedRects.push(rect);
  }

  return { data: out, appliedRects };
}

/**
 * Returns a copy of a step with all redaction annotations stripped and
 * media.redactionsBaked marked true (used after destructive pixel baking).
 */
export function stripRedactionAnnotations(step: StepItem, bakedSrc?: string): StepItem {
  const nextAnnotations = step.annotations.filter(a => a.type !== 'redaction');
  return {
    ...step,
    media: step.media
      ? {
          ...step.media,
          src: bakedSrc ?? step.media.src,
          redactionsBaked: true,
        }
      : undefined,
    annotations: nextAnnotations,
  };
}
