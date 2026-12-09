/**
 * Pure zero-dependency ZIP archive reader for offline image & SVG bundles
 * (e.g., Canva multi-page PNG/JPG exports and Figma frame/SVG export ZIPs).
 *
 * Supports Stored (0) and Deflate (8) via browser/Node-native DecompressionStream('deflate-raw')
 * or an optional injected inflateRaw callback, with zip-slip and zip-bomb guards.
 */

import type { MediaMimeType } from '../core/schema.js';
import { crc32 } from '../export/zipWriter.js';

export const DEFAULT_ZIP_MAX_FILES = 100;
export const DEFAULT_ZIP_MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB per entry
export const DEFAULT_ZIP_MAX_TOTAL_BYTES = 50 * 1024 * 1024; // 50 MB total uncompressed

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const METHOD_STORED = 0;
const METHOD_DEFLATE = 8;

const TEXT_DECODER = new TextDecoder('utf-8', { fatal: false });
const NATURAL_COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

const SUPPORTED_BUNDLE_EXTENSIONS: Record<string, MediaMimeType> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

const IGNORED_OS_FILENAMES = new Set(['thumbs.db', 'desktop.ini', '.ds_store']);

export interface ZipReadOptions {
  maxFiles?: number;
  maxFileBytes?: number;
  maxTotalBytes?: number;
  verifyCrc?: boolean;
  filterPath?: (safePath: string) => boolean;
  inflateRaw?: (compressed: Uint8Array, maxBytes: number) => Uint8Array | Promise<Uint8Array>;
}

export interface ParsedZipEntry {
  path: string;
  filename: string;
  compressionMethod: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  data: Uint8Array;
}

export interface ZipReadResult {
  entries: ParsedZipEntry[];
  skippedCount: number;
  warnings: string[];
}

export interface ZipBundleAsset {
  path: string;
  filename: string;
  title: string;
  mimeType: MediaMimeType;
  kind: 'image' | 'diagram';
  data: Uint8Array;
}

export interface ZipImageBundleResult {
  assets: ZipBundleAsset[];
  skippedCount: number;
  warnings: string[];
}

interface CentralDirRecord {
  rawName: string;
  safePath: string;
  filename: string;
  flags: number;
  method: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

/**
 * Natural numeric comparator so Canva/Figma page exports stay in exact order
 * (e.g. "1.png", "2.png", ..., "10.png" or "Frame 2.svg" before "Frame 10.svg").
 */
export function compareNaturalPaths(a: string, b: string): number {
  return NATURAL_COLLATOR.compare(a, b);
}

/**
 * Derives a clean, human-readable step title from a filename or archive path.
 * Examples:
 * - "01-welcome-screen.png" -> "Welcome screen"
 * - "Frame 3.svg" -> "Frame 3"
 * - "slides/02_Configure_SSO.webp" -> "Configure SSO"
 * - "1.png" -> "Step 1"
 */
export function filenameToStepTitle(filenameOrPath: string, fallbackIndex?: number): string {
  const normalized = filenameOrPath.replace(/\\/g, '/').trim();
  const base = normalized.split('/').pop() ?? normalized;
  const withoutExt = base.replace(/\.[^.]+$/, '').trim();

  if (!withoutExt) {
    return fallbackIndex !== undefined ? `Step ${fallbackIndex}` : 'Untitled Step';
  }

  // Pure numeric names like "1.png" or "02.png" -> "Step 1", "Step 2"
  if (/^\d+$/.test(withoutExt)) {
    const num = Number.parseInt(withoutExt, 10);
    return `Step ${Number.isFinite(num) && num > 0 ? num : (fallbackIndex ?? 1)}`;
  }

  // Strip leading numeric ordering prefix when followed by separator(s):
  // "01-welcome-screen" -> "welcome-screen", "03. Billing" -> "Billing"
  const withoutPrefix = withoutExt.replace(/^\d+\s*[-_.]+\s*/, '').trim();
  const core = withoutPrefix || withoutExt;

  const spaced = core.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) {
    return fallbackIndex !== undefined ? `Step ${fallbackIndex}` : 'Untitled Step';
  }

  // Capitalize the first character while preserving interior casing/acronyms (e.g. "SSO", "Frame 3")
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Detects supported bundle image/diagram MIME type from a filename or path.
 */
export function detectBundleAssetMime(filePath: string): MediaMimeType | null {
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = lower.slice(dot);
  return SUPPORTED_BUNDLE_EXTENSIONS[ext] ?? null;
}

/**
 * Validates and normalizes an archive entry path against zip-slip traversal and OS metadata noise.
 * Returns null if the entry should be skipped.
 */
export function sanitizeZipEntryPath(
  rawPath: string
): { safePath: string; filename: string } | { skipReason: 'directory' | 'metadata' | 'unsafe' } {
  if (!rawPath || /[\u0000-\u001F\u007F]/.test(rawPath)) {
    return { skipReason: 'unsafe' };
  }

  const normalized = rawPath.replace(/\\/g, '/');
  if (normalized.endsWith('/')) {
    return { skipReason: 'directory' };
  }

  // Reject absolute paths and Windows drive prefixes
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    return { skipReason: 'unsafe' };
  }

  const rawSegments = normalized.split('/').filter(s => s.length > 0 && s !== '.');
  if (rawSegments.length === 0) {
    return { skipReason: 'directory' };
  }

  for (const seg of rawSegments) {
    if (seg === '..') {
      return { skipReason: 'unsafe' };
    }
    const lowerSeg = seg.toLowerCase();
    if (lowerSeg === '__macosx' || seg.startsWith('.') || IGNORED_OS_FILENAMES.has(lowerSeg)) {
      return { skipReason: 'metadata' };
    }
  }

  const safePath = rawSegments.join('/');
  const filename = rawSegments[rawSegments.length - 1]!;
  return { safePath, filename };
}

function findEocdOffset(bytes: Uint8Array, view: DataView): number {
  const minLen = 22;
  if (bytes.byteLength < minLen) return -1;
  const minOffset = Math.max(0, bytes.byteLength - 22 - 65535);
  for (let pos = bytes.byteLength - 22; pos >= minOffset; pos -= 1) {
    if (view.getUint32(pos, true) === EOCD_SIGNATURE) {
      const commentLen = view.getUint16(pos + 20, true);
      if (pos + 22 + commentLen === bytes.byteLength) {
        return pos;
      }
    }
  }
  return -1;
}

async function inflateRawWithWebStream(
  compressed: Uint8Array,
  maxBytes: number,
  entryName: string
): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error(
      'This browser/runtime does not support DecompressionStream("deflate-raw") for compressed ZIP archives.'
    );
  }

  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();

  // Write compressed bytes asynchronously while draining readable stream so large entries never deadlock
  const writePromise = (async () => {
    try {
      await writer.write(new Uint8Array(compressed));
      await writer.close();
    } catch {
      // Reader may cancel early on size cap or corrupt stream
    }
  })();

  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error(
          `ZIP entry "${entryName}" exceeds uncompressed size limit (${Math.round(maxBytes / (1024 * 1024))} MB).`
        );
      }
      chunks.push(value);
    }
  } finally {
    await writePromise;
  }

  const out = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return out;
}

function parseCentralDirectoryRecords(
  bytes: Uint8Array,
  options?: Pick<ZipReadOptions, 'maxFiles' | 'filterPath'>
): {
  view: DataView;
  records: CentralDirRecord[];
  skippedCount: number;
  warnings: string[];
} {
  const maxFiles = options?.maxFiles ?? DEFAULT_ZIP_MAX_FILES;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEocdOffset(bytes, view);
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP archive: End of Central Directory record not found.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported. Export a standard ZIP archive.');
  }
  if (cdOffset + cdSize > eocdOffset) {
    throw new Error('Invalid ZIP archive: Central Directory extends past end of file.');
  }

  const warnings: string[] = [];
  let skippedCount = 0;
  const records: CentralDirRecord[] = [];

  let cursor = cdOffset;
  const cdEnd = cdOffset + cdSize;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > cdEnd) {
      throw new Error('Invalid ZIP archive: truncated Central Directory entry.');
    }
    if (view.getUint32(cursor, true) !== CENTRAL_DIR_SIGNATURE) {
      throw new Error('Invalid ZIP archive: corrupt Central Directory signature.');
    }

    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const recordEnd = cursor + 46 + nameLen + extraLen + commentLen;
    if (recordEnd > cdEnd) {
      throw new Error('Invalid ZIP archive: Central Directory entry exceeds bounds.');
    }

    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLen);
    const rawName = TEXT_DECODER.decode(nameBytes);
    cursor = recordEnd;

    const sanitized = sanitizeZipEntryPath(rawName);
    if ('skipReason' in sanitized) {
      if (sanitized.skipReason === 'unsafe') {
        skippedCount += 1;
        warnings.push(`Skipped unsafe path in ZIP: "${rawName}"`);
      } else if (sanitized.skipReason === 'metadata') {
        skippedCount += 1;
      }
      continue;
    }

    if (options?.filterPath && !options.filterPath(sanitized.safePath)) {
      skippedCount += 1;
      continue;
    }

    records.push({
      rawName,
      safePath: sanitized.safePath,
      filename: sanitized.filename,
      flags,
      method,
      crc,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
  }

  records.sort((a, b) => compareNaturalPaths(a.safePath, b.safePath));

  if (records.length > maxFiles) {
    throw new Error(
      `ZIP archive contains ${records.length} matching files (maximum allowed is ${maxFiles}).`
    );
  }

  return { view, records, skippedCount, warnings };
}

/**
 * Parses a ZIP archive (Stored method 0 and Deflate method 8) with zip-slip and zip-bomb guards.
 * Entries are returned in natural numeric path order.
 */
export async function readZipArchive(
  bytes: Uint8Array,
  options?: ZipReadOptions
): Promise<ZipReadResult> {
  const maxFileBytes = options?.maxFileBytes ?? DEFAULT_ZIP_MAX_FILE_BYTES;
  const maxTotalBytes = options?.maxTotalBytes ?? DEFAULT_ZIP_MAX_TOTAL_BYTES;
  const verifyCrc = options?.verifyCrc ?? true;

  const parsed = parseCentralDirectoryRecords(bytes, options);
  let skippedCount = parsed.skippedCount;
  const parsedWarnings = parsed.warnings;

  const entries: ParsedZipEntry[] = [];
  let runningTotalBytes = 0;

  for (const rec of parsed.records) {
    if ((rec.flags & 0x0001) !== 0) {
      skippedCount += 1;
      parsedWarnings.push(`Skipped password-protected entry "${rec.safePath}".`);
      continue;
    }

    if (rec.uncompressedSize > maxFileBytes) {
      throw new Error(
        `ZIP entry "${rec.safePath}" exceeds single-file size limit (${Math.round(maxFileBytes / (1024 * 1024))} MB).`
      );
    }

    if (rec.localHeaderOffset + 30 > bytes.byteLength) {
      throw new Error(`Invalid ZIP archive: local header out of range for "${rec.safePath}".`);
    }
    if (parsed.view.getUint32(rec.localHeaderOffset, true) !== LOCAL_HEADER_SIGNATURE) {
      throw new Error(`Invalid ZIP archive: bad local header signature for "${rec.safePath}".`);
    }

    const localNameLen = parsed.view.getUint16(rec.localHeaderOffset + 26, true);
    const localExtraLen = parsed.view.getUint16(rec.localHeaderOffset + 28, true);
    const dataStart = rec.localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + rec.compressedSize;
    if (dataEnd > bytes.byteLength) {
      throw new Error(`Invalid ZIP archive: compressed data truncated for "${rec.safePath}".`);
    }

    const compressedSlice = bytes.subarray(dataStart, dataEnd);
    const remainingBudget = maxTotalBytes - runningTotalBytes;
    const entryBudget = Math.min(maxFileBytes, remainingBudget);

    let data: Uint8Array;
    if (rec.method === METHOD_STORED) {
      if (compressedSlice.byteLength > entryBudget) {
        throw new Error(
          `ZIP archive exceeds uncompressed size limit (${Math.round(maxTotalBytes / (1024 * 1024))} MB total).`
        );
      }
      data = compressedSlice.slice();
    } else if (rec.method === METHOD_DEFLATE) {
      if (options?.inflateRaw) {
        data = await options.inflateRaw(compressedSlice, entryBudget);
        if (data.byteLength > entryBudget) {
          throw new Error(
            `ZIP entry "${rec.safePath}" exceeds uncompressed size limit (${Math.round(entryBudget / (1024 * 1024))} MB).`
          );
        }
      } else {
        data = await inflateRawWithWebStream(compressedSlice, entryBudget, rec.safePath);
      }
    } else {
      skippedCount += 1;
      parsedWarnings.push(
        `Skipped "${rec.safePath}" (unsupported ZIP compression method ${rec.method}).`
      );
      continue;
    }

    runningTotalBytes += data.byteLength;
    if (runningTotalBytes > maxTotalBytes) {
      throw new Error(
        `ZIP archive exceeds total uncompressed size limit (${Math.round(maxTotalBytes / (1024 * 1024))} MB).`
      );
    }

    if (verifyCrc) {
      const actualCrc = crc32(data);
      if (actualCrc !== rec.crc) {
        throw new Error(
          `Corrupt ZIP entry "${rec.safePath}": CRC-32 mismatch (expected 0x${rec.crc.toString(16)}, got 0x${actualCrc.toString(16)}).`
        );
      }
    }

    entries.push({
      path: rec.safePath,
      filename: rec.filename,
      compressionMethod: rec.method,
      crc: rec.crc,
      compressedSize: rec.compressedSize,
      uncompressedSize: data.byteLength,
      data,
    });
  }

  return { entries, skippedCount, warnings: parsedWarnings };
}

export function readImageBundleFromZipSync(
  bytes: Uint8Array,
  options: Omit<ZipReadOptions, 'filterPath' | 'inflateRaw'> & {
    inflateRawSync: (compressed: Uint8Array, maxBytes: number) => Uint8Array;
    svgAsImage?: boolean;
  }
): ZipImageBundleResult {
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_ZIP_MAX_FILE_BYTES;
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_ZIP_MAX_TOTAL_BYTES;
  const verifyCrc = options.verifyCrc ?? true;

  const parsed = parseCentralDirectoryRecords(bytes, {
    maxFiles: options.maxFiles,
    filterPath: safePath => detectBundleAssetMime(safePath) !== null,
  });

  let skippedCount = parsed.skippedCount;
  const warnings = parsed.warnings;
  const assets: ZipBundleAsset[] = [];
  let runningTotalBytes = 0;

  for (const rec of parsed.records) {
    if ((rec.flags & 0x0001) !== 0) {
      skippedCount += 1;
      warnings.push(`Skipped password-protected entry "${rec.safePath}".`);
      continue;
    }
    if (rec.uncompressedSize > maxFileBytes) {
      throw new Error(
        `ZIP entry "${rec.safePath}" exceeds single-file size limit (${Math.round(maxFileBytes / (1024 * 1024))} MB).`
      );
    }
    if (rec.localHeaderOffset + 30 > bytes.byteLength) {
      throw new Error(`Invalid ZIP archive: local header out of range for "${rec.safePath}".`);
    }
    if (parsed.view.getUint32(rec.localHeaderOffset, true) !== LOCAL_HEADER_SIGNATURE) {
      throw new Error(`Invalid ZIP archive: bad local header signature for "${rec.safePath}".`);
    }

    const localNameLen = parsed.view.getUint16(rec.localHeaderOffset + 26, true);
    const localExtraLen = parsed.view.getUint16(rec.localHeaderOffset + 28, true);
    const dataStart = rec.localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + rec.compressedSize;
    if (dataEnd > bytes.byteLength) {
      throw new Error(`Invalid ZIP archive: compressed data truncated for "${rec.safePath}".`);
    }

    const compressedSlice = bytes.subarray(dataStart, dataEnd);
    const remainingBudget = maxTotalBytes - runningTotalBytes;
    const entryBudget = Math.min(maxFileBytes, remainingBudget);

    let data: Uint8Array;
    if (rec.method === METHOD_STORED) {
      if (compressedSlice.byteLength > entryBudget) {
        throw new Error(
          `ZIP archive exceeds uncompressed size limit (${Math.round(maxTotalBytes / (1024 * 1024))} MB total).`
        );
      }
      data = compressedSlice.slice();
    } else if (rec.method === METHOD_DEFLATE) {
      data = options.inflateRawSync(compressedSlice, entryBudget);
      if (data.byteLength > entryBudget) {
        throw new Error(
          `ZIP entry "${rec.safePath}" exceeds uncompressed size limit (${Math.round(entryBudget / (1024 * 1024))} MB).`
        );
      }
    } else {
      skippedCount += 1;
      warnings.push(
        `Skipped "${rec.safePath}" (unsupported ZIP compression method ${rec.method}).`
      );
      continue;
    }

    runningTotalBytes += data.byteLength;
    if (runningTotalBytes > maxTotalBytes) {
      throw new Error(
        `ZIP archive exceeds total uncompressed size limit (${Math.round(maxTotalBytes / (1024 * 1024))} MB).`
      );
    }
    if (verifyCrc) {
      const actualCrc = crc32(data);
      if (actualCrc !== rec.crc) {
        throw new Error(
          `Corrupt ZIP entry "${rec.safePath}": CRC-32 mismatch (expected 0x${rec.crc.toString(16)}, got 0x${actualCrc.toString(16)}).`
        );
      }
    }

    const mimeType = detectBundleAssetMime(rec.safePath) ?? 'image/png';
    const isSvg = mimeType === 'image/svg+xml';
    assets.push({
      path: rec.safePath,
      filename: rec.filename,
      title: filenameToStepTitle(rec.filename, assets.length + 1),
      mimeType,
      kind: isSvg && !options.svgAsImage ? 'diagram' : 'image',
      data,
    });
  }

  return { assets, skippedCount, warnings };
}

/**
 * Extracts supported image & SVG assets (.png, .jpg, .jpeg, .webp, .svg) from a ZIP archive
 * in natural numeric page order, ready to convert into image/diagram guide steps.
 */
export async function readImageBundleFromZip(
  bytes: Uint8Array,
  options?: Omit<ZipReadOptions, 'filterPath'> & { svgAsImage?: boolean }
): Promise<ZipImageBundleResult> {
  const result = await readZipArchive(bytes, {
    ...options,
    filterPath: safePath => detectBundleAssetMime(safePath) !== null,
  });

  const assets: ZipBundleAsset[] = result.entries.map((entry, idx) => {
    const mimeType = detectBundleAssetMime(entry.path) ?? 'image/png';
    const isSvg = mimeType === 'image/svg+xml';
    return {
      path: entry.path,
      filename: entry.filename,
      title: filenameToStepTitle(entry.filename, idx + 1),
      mimeType,
      kind: isSvg && !options?.svgAsImage ? 'diagram' : 'image',
      data: entry.data,
    };
  });

  return {
    assets,
    skippedCount: result.skippedCount,
    warnings: result.warnings,
  };
}
