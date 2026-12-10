import {
  type MediaMimeType,
  type StepMedia,
  sanitizeAttachmentFilename,
} from '../core/schema.js';
import { sanitizeSvgMarkup } from '../core/validate.js';
import { bakeAndCompressImageDataUrl } from './redactBaker.js';
import { compareNaturalPaths, filenameToStepTitle } from './zipReader.js';

export { compareNaturalPaths, filenameToStepTitle };

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read file as data URL.'));
      }
    };
    reader.onerror = () => reject(new Error('Error reading file.'));
    reader.readAsDataURL(blob);
  });
}

export async function readFileAsAttachmentData(file: File): Promise<{
  filename: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}> {
  const filename = sanitizeAttachmentFilename(file.name);
  const mimeType = file.type.trim() || 'application/octet-stream';
  const dataUrl = await blobToDataUrl(file);
  return {
    filename,
    mimeType,
    sizeBytes: file.size,
    dataUrl,
  };
}

export async function readDiagramFile(
  file: File
): Promise<{ kind: 'svg'; diagramSvg: string } | { kind: 'image'; media: StepMedia }> {
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  if (isSvg) {
    const rawSvg = await file.text();
    const safeSvg = sanitizeSvgMarkup(rawSvg).svg;
    if (!/<svg\b/i.test(safeSvg)) {
      throw new Error('Selected file does not contain a valid <svg> graphic.');
    }
    return { kind: 'svg', diagramSvg: safeSvg };
  }
  const media = await readImageFileAsMedia(file);
  return { kind: 'image', media };
}

export async function readImageFileAsMedia(
  file: Blob,
  options?: { alt?: string; maxWidth?: number; quality?: number }
): Promise<StepMedia> {
  const alt =
    options?.alt?.trim() ||
    ('name' in file && typeof (file as File).name === 'string' && (file as File).name.trim()
      ? filenameToStepTitle((file as File).name)
      : 'Captured screenshot');

  if (file.type === 'image/svg+xml') {
    const rawSvg = await file.text();
    const safeSvg = sanitizeSvgMarkup(rawSvg).svg;
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`;
    return {
      src: dataUrl,
      mimeType: 'image/svg+xml',
      width: 1280,
      height: 720,
      alt,
    };
  }

  const rawDataUrl = await blobToDataUrl(file);
  const compressed = await bakeAndCompressImageDataUrl(rawDataUrl, [], {
    maxWidth: options?.maxWidth ?? 1600,
    quality: options?.quality ?? 0.84,
    preferredMimeType: 'image/webp',
  });

  return {
    src: compressed.dataUrl,
    mimeType: compressed.mimeType,
    width: compressed.width,
    height: compressed.height,
    alt,
  };
}

function isVideoFrameBlank(video: HTMLVideoElement): boolean {
  if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return true;
  const probe = document.createElement('canvas');
  probe.width = 32;
  probe.height = 18;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(video, 0, 0, 32, 18);
  const data = ctx.getImageData(0, 0, 32, 18).data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const a = data[i + 3] ?? 0;
    if (a > 0 && (r > 3 || g > 3 || b > 3)) {
      return false;
    }
  }
  return true;
}

function waitForDecodedVideoFrame(video: HTMLVideoElement, maxWaitMs = 2000): Promise<void> {
  return new Promise(resolve => {
    const startedAt = Date.now();
    const waitFrameCallback = (cb: () => void) => {
      const rvfc = (
        video as HTMLVideoElement & {
          requestVideoFrameCallback?: (fn: () => void) => number;
        }
      ).requestVideoFrameCallback;
      if (typeof rvfc === 'function') {
        let called = false;
        const done = () => {
          if (called) return;
          called = true;
          window.clearTimeout(timer);
          cb();
        };
        const timer = window.setTimeout(done, 260);
        try {
          rvfc.call(video, done);
        } catch {
          done();
        }
      } else {
        window.setTimeout(cb, 140);
      }
    };

    const poll = () => {
      if (!isVideoFrameBlank(video) || Date.now() - startedAt >= maxWaitMs) {
        resolve();
        return;
      }
      waitFrameCallback(() => {
        if (!isVideoFrameBlank(video) || Date.now() - startedAt >= maxWaitMs) {
          resolve();
          return;
        }
        window.setTimeout(poll, 140);
      });
    };

    if (video.readyState >= 2 && video.videoWidth > 0) {
      waitFrameCallback(poll);
    } else {
      let started = false;
      const onReady = () => {
        if (started) return;
        started = true;
        waitFrameCallback(poll);
      };
      video.addEventListener('loadeddata', onReady, { once: true });
      video.addEventListener('playing', onReady, { once: true });
      window.setTimeout(onReady, 500);
    }
  });
}

/**
 * Captures a single crisp frame from a user-selected browser tab or window
 * via getDisplayMedia and immediately stops all tracks.
 */
export async function captureBrowserTabFrame(options?: {
  maxWidth?: number;
  quality?: number;
}): Promise<StepMedia> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Browser screen capture (getDisplayMedia) is not supported here.');
  }

  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: false,
    preferCurrentTab: false,
    selfBrowserSurface: 'exclude',
  } as DisplayMediaStreamOptions);

  const video = document.createElement('video');
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('aria-hidden', 'true');
  // Keep video attached offscreen while decoding so Linux/Wayland & Chromium GPU compositors upload frames
  video.style.cssText =
    'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;';
  document.body.appendChild(video);

  try {
    await video.play();
    await waitForDecodedVideoFrame(video, 2200);

    const naturalWidth = Math.max(1, video.videoWidth);
    const naturalHeight = Math.max(1, video.videoHeight);
    const maxWidth = options?.maxWidth ?? 1600;
    const scale = naturalWidth > maxWidth ? maxWidth / naturalWidth : 1;
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context for tab capture.');
    }
    ctx.drawImage(video, 0, 0, width, height);

    const quality = options?.quality ?? 0.84;
    let dataUrl = canvas.toDataURL('image/webp', quality);
    let mimeType: MediaMimeType = 'image/webp';
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/png');
      mimeType = 'image/png';
    }

    return {
      src: dataUrl,
      mimeType,
      width,
      height,
      alt: 'Captured browser tab',
    };
  } finally {
    video.pause();
    video.srcObject = null;
    video.remove();
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
}

export function downloadTextOrBlob(
  filename: string,
  content: string | Blob,
  mimeType: string
): void {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
