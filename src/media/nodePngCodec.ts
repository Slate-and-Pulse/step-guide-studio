import zlib from 'node:zlib';

export interface DecodedPng {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Precomputed CRC-32 table (IEEE 802.3) for PNG chunk encoding
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Pure-Node zero-dependency PNG decoder supporting 8-bit non-interlaced
 * Grayscale (0), RGB (2), Indexed (3), Grayscale+Alpha (4), and RGBA (6).
 */
export function decodePngToRgba(pngBuffer: Buffer): DecodedPng {
  if (pngBuffer.length < 33 || !pngBuffer.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Invalid PNG signature.');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Buffer | null = null;
  let trns: Buffer | null = null;
  const idatChunks: Buffer[] = [];

  let offset = 8;
  while (offset + 12 <= pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > pngBuffer.length) {
      throw new Error(`Truncated PNG chunk: ${type}`);
    }
    const chunkData = pngBuffer.subarray(dataStart, dataEnd);

    if (type === 'IHDR') {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8]!;
      colorType = chunkData[9]!;
      const compression = chunkData[10]!;
      const filter = chunkData[11]!;
      interlace = chunkData[12]!;
      if (compression !== 0 || filter !== 0) {
        throw new Error('Unsupported PNG compression or filter method.');
      }
      if (bitDepth !== 8) {
        throw new Error(`Unsupported PNG bit depth ${bitDepth} (only 8-bit PNGs are supported).`);
      }
      if (interlace !== 0) {
        throw new Error('Interlaced Adam7 PNGs are not supported by headless redaction baker.');
      }
    } else if (type === 'PLTE') {
      palette = chunkData;
    } else if (type === 'tRNS') {
      trns = chunkData;
    } else if (type === 'IDAT') {
      idatChunks.push(chunkData);
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || idatChunks.length === 0) {
    throw new Error('Malformed PNG: missing IHDR or IDAT data.');
  }

  const bpp =
    colorType === 0
      ? 1
      : colorType === 2
        ? 3
        : colorType === 3
          ? 1
          : colorType === 4
            ? 2
            : colorType === 6
              ? 4
              : 0;
  if (bpp === 0) {
    throw new Error(`Unsupported PNG color type: ${colorType}`);
  }

  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const expectedLen = (stride + 1) * height;
  if (inflated.length < expectedLen) {
    throw new Error('PNG IDAT stream shorter than expected image dimensions.');
  }

  const raw = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filterType = inflated[y * (stride + 1)]!;
    const srcRowStart = y * (stride + 1) + 1;
    const dstRowStart = y * stride;
    const prevRowStart = (y - 1) * stride;

    for (let i = 0; i < stride; i++) {
      const filt = inflated[srcRowStart + i]!;
      const left = i >= bpp ? raw[dstRowStart + i - bpp]! : 0;
      const up = y > 0 ? raw[prevRowStart + i]! : 0;
      const upLeft = y > 0 && i >= bpp ? raw[prevRowStart + i - bpp]! : 0;

      let recon = 0;
      switch (filterType) {
        case 0:
          recon = filt;
          break;
        case 1:
          recon = (filt + left) & 0xff;
          break;
        case 2:
          recon = (filt + up) & 0xff;
          break;
        case 3:
          recon = (filt + ((left + up) >>> 1)) & 0xff;
          break;
        case 4:
          recon = (filt + paethPredictor(left, up, upLeft)) & 0xff;
          break;
        default:
          throw new Error(`Unsupported PNG scanline filter type: ${filterType}`);
      }
      raw[dstRowStart + i] = recon;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dstIdx = (y * width + x) * 4;
      const srcIdx = y * stride + x * bpp;
      if (colorType === 6) {
        rgba[dstIdx] = raw[srcIdx]!;
        rgba[dstIdx + 1] = raw[srcIdx + 1]!;
        rgba[dstIdx + 2] = raw[srcIdx + 2]!;
        rgba[dstIdx + 3] = raw[srcIdx + 3]!;
      } else if (colorType === 2) {
        rgba[dstIdx] = raw[srcIdx]!;
        rgba[dstIdx + 1] = raw[srcIdx + 1]!;
        rgba[dstIdx + 2] = raw[srcIdx + 2]!;
        rgba[dstIdx + 3] = 255;
      } else if (colorType === 0) {
        const g = raw[srcIdx]!;
        rgba[dstIdx] = g;
        rgba[dstIdx + 1] = g;
        rgba[dstIdx + 2] = g;
        rgba[dstIdx + 3] = 255;
      } else if (colorType === 4) {
        const g = raw[srcIdx]!;
        rgba[dstIdx] = g;
        rgba[dstIdx + 1] = g;
        rgba[dstIdx + 2] = g;
        rgba[dstIdx + 3] = raw[srcIdx + 1]!;
      } else if (colorType === 3) {
        if (!palette) throw new Error('Indexed PNG missing PLTE chunk.');
        const pIdx = raw[srcIdx]!;
        const base = pIdx * 3;
        rgba[dstIdx] = palette[base] ?? 0;
        rgba[dstIdx + 1] = palette[base + 1] ?? 0;
        rgba[dstIdx + 2] = palette[base + 2] ?? 0;
        rgba[dstIdx + 3] = trns && pIdx < trns.length ? trns[pIdx]! : 255;
      }
    }
  }

  return { width, height, rgba };
}

/**
 * Pure-Node zero-dependency 8-bit RGBA PNG encoder.
 */
export function encodeRgbaToPng(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const scanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const dst = y * (stride + 1);
    scanlines[dst] = 0; // filter None
    const srcStart = y * stride;
    for (let i = 0; i < stride; i++) {
      scanlines[dst + 1 + i] = rgba[srcStart + i]!;
    }
  }

  const compressed = zlib.deflateSync(scanlines, { level: 6 });

  return Buffer.concat([
    PNG_SIG,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}
