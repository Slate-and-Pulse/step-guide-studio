import type { MediaMimeType } from '../core/schema.js';

/**
 * Reads natural pixel dimensions from PNG, WebP (VP8X/VP8/VP8L), JPEG (SOF0/SOF2),
 * or SVG headers in pure Node/Buffer without external dependencies.
 */
export function readImageDimensionsFromBuffer(
  buf: Buffer,
  mimeType: MediaMimeType
): { width: number; height: number } {
  // PNG: 8-byte signature + IHDR width (bytes 16..19) & height (bytes 20..23)
  if (
    mimeType === 'image/png' &&
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }

  // WebP: RIFF....WEBP
  if (
    mimeType === 'image/webp' &&
    buf.length >= 30 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      const width = 1 + buf.readUIntLE(24, 3);
      const height = 1 + buf.readUIntLE(27, 3);
      return { width, height };
    }
    if (chunk === 'VP8 ' && buf.length >= 30) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      return { width, height };
    }
    if (chunk === 'VP8L' && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { width, height };
    }
  }

  // JPEG: scan SOF0/SOF1/SOF2 markers
  if (mimeType === 'image/jpeg' && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buf[offset + 1]!;
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue;
      }
      if (offset + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buf.length) break;
      if (
        (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) &&
        offset + 7 < buf.length
      ) {
        const height = buf.readUInt16BE(offset + 3);
        const width = buf.readUInt16BE(offset + 5);
        if (width > 0 && height > 0) return { width, height };
      }
      offset += segLen;
    }
  }

  // SVG: viewBox or width/height attributes
  if (mimeType === 'image/svg+xml') {
    const text = buf.toString('utf8', 0, Math.min(buf.length, 4096));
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
