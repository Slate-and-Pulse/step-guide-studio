import type { MediaMimeType } from '../core/schema.js';

const TEXT_DECODER = new TextDecoder('utf-8');

/**
 * Reads natural pixel dimensions from PNG, WebP (VP8X/VP8/VP8L), JPEG (SOF0/SOF1/SOF2),
 * or SVG headers in pure Uint8Array without external or Node-only dependencies.
 */
export function readImageDimensionsFromBytes(
  bytes: Uint8Array,
  mimeType: MediaMimeType
): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // PNG: 8-byte signature + IHDR width (bytes 16..19) & height (bytes 20..23)
  if (
    mimeType === 'image/png' &&
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return {
      width: Math.max(1, view.getUint32(16, false)),
      height: Math.max(1, view.getUint32(20, false)),
    };
  }

  // WebP: RIFF....WEBP
  if (
    mimeType === 'image/webp' &&
    bytes.length >= 30 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    const chunk = String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!);
    if (chunk === 'VP8X') {
      const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
      const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
      return { width: Math.max(1, width), height: Math.max(1, height) };
    }
    if (chunk === 'VP8 ' && bytes.length >= 30) {
      const width = view.getUint16(26, true) & 0x3fff;
      const height = view.getUint16(28, true) & 0x3fff;
      return { width: Math.max(1, width), height: Math.max(1, height) };
    }
    if (chunk === 'VP8L' && bytes.length >= 25) {
      const bits = view.getUint32(21, true);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { width: Math.max(1, width), height: Math.max(1, height) };
    }
  }

  // JPEG: scan SOF0/SOF1/SOF2 markers
  if (mimeType === 'image/jpeg' && bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1]!;
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue;
      }
      if (offset + 2 > bytes.length) break;
      const segLen = view.getUint16(offset, false);
      if (segLen < 2 || offset + segLen > bytes.length) break;
      if ((marker === 0xc0 || marker === 0xc1 || marker === 0xc2) && offset + 7 < bytes.length) {
        const height = view.getUint16(offset + 3, false);
        const width = view.getUint16(offset + 5, false);
        if (width > 0 && height > 0) return { width, height };
      }
      offset += segLen;
    }
  }

  // SVG: viewBox or width/height attributes
  if (mimeType === 'image/svg+xml') {
    const text = TEXT_DECODER.decode(bytes.subarray(0, Math.min(bytes.length, 4096)));
    const vbMatch = text.match(
      /viewBox\s*=\s*["']\s*[-+]?\d*\.?\d+\s+[-+]?\d*\.?\d+\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*["']/i
    );
    if (vbMatch) {
      return {
        width: Math.max(1, Math.round(Number(vbMatch[1]))),
        height: Math.max(1, Math.round(Number(vbMatch[2]))),
      };
    }
    const wMatch = text.match(/\bwidth\s*=\s*["'](\d+(?:\.\d+)?)/i);
    const hMatch = text.match(/\bheight\s*=\s*["'](\d+(?:\.\d+)?)/i);
    if (wMatch && hMatch) {
      return {
        width: Math.max(1, Math.round(Number(wMatch[1]))),
        height: Math.max(1, Math.round(Number(hMatch[1]))),
      };
    }
  }

  return { width: 1280, height: 720 };
}

/**
 * Node Buffer wrapper around readImageDimensionsFromBytes.
 */
export function readImageDimensionsFromBuffer(
  buf: Uint8Array,
  mimeType: MediaMimeType
): { width: number; height: number } {
  return readImageDimensionsFromBytes(buf, mimeType);
}
