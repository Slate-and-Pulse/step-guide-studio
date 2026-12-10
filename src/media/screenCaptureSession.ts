/**
 * Multi-Shot Screen Capture Session & Video Keyframe Extractor (100% local).
 *
 * Keeps a single getDisplayMedia() stream alive across an entire 10-20 step capture
 * session (eliminating repeated OS screen-picker prompts), optionally records a local
 * MediaRecorder clip, and provides deterministic visual scene-change detection for
 * promoting video keyframes straight into StepGuide steps.
 */

import type { MediaMimeType, StepMedia } from '../core/schema.js';

export const FREE_CAPTURE_PREVIEW_LIMIT = 3;

export interface CapturedSnap {
  id: string;
  media: StepMedia;
  title: string;
  capturedAtMs: number;
  timeSec?: number;
  source: 'snap' | 'keyframe';
}

export interface ScreenCaptureSessionOptions {
  recordClip?: boolean;
  maxWidth?: number;
  quality?: number;
  mediaDevices?: MediaDevices;
  onStreamEnded?: () => void;
}

/**
 * Computes a normalized [0..1] visual difference score between two same-length RGBA buffers.
 * Pure function suitable for deterministic scene-change detection and unit tests.
 */
export function computeFrameDiffScore(
  prevRgba: Uint8ClampedArray,
  currRgba: Uint8ClampedArray
): number {
  const len = Math.min(prevRgba.length, currRgba.length);
  if (len < 4) return 0;
  let diffSum = 0;
  let pixels = 0;
  for (let i = 0; i + 3 < len; i += 4) {
    const dr = Math.abs(prevRgba[i]! - currRgba[i]!);
    const dg = Math.abs(prevRgba[i + 1]! - currRgba[i + 1]!);
    const db = Math.abs(prevRgba[i + 2]! - currRgba[i + 2]!);
    diffSum += (dr + dg + db) / (3 * 255);
    pixels += 1;
  }
  return pixels > 0 ? diffSum / pixels : 0;
}

/**
 * Given a sequence of timestamped frame diff scores, picks indices representing distinct
 * visual scenes while respecting a minimum gap and max count. Pure & deterministic.
 */
export function selectSceneChangeIndices(
  scores: readonly number[],
  threshold = 0.055,
  maxFrames = 16
): number[] {
  if (scores.length === 0) return [];
  const picked: number[] = [0];
  for (let i = 1; i < scores.length; i += 1) {
    if (picked.length >= maxFrames) break;
    if ((scores[i] ?? 0) >= threshold) {
      picked.push(i);
    }
  }
  return picked;
}

function pickLocalClipMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  for (const mime of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return undefined;
}

export function drawVideoElementToMedia(
  video: HTMLVideoElement,
  options?: { maxWidth?: number; quality?: number; alt?: string }
): StepMedia {
  const naturalWidth = Math.max(1, video.videoWidth || 1280);
  const naturalHeight = Math.max(1, video.videoHeight || 720);
  const maxWidth = options?.maxWidth ?? 1600;
  const scale = naturalWidth > maxWidth ? maxWidth / naturalWidth : 1;
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context to capture frame.');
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
    alt: options?.alt ?? 'Captured screen step',
  };
}

export class MultiShotCaptureSession {
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private paused = false;
  private maxWidth = 1600;
  private quality = 0.84;
  private startedAtMs = 0;
  private surface: string | undefined = undefined;
  private autoSnapTimer: number | null = null;
  private visibilityListener: (() => void) | null = null;
  private suppressUntilMs = 0;
  private lastSampleRgba: Uint8ClampedArray | null = null;
  private hadExternalSnap = false;
  private lastAutoSnapAt = 0;

  get isActive(): boolean {
    return this.stream !== null;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get isRecordingClip(): boolean {
    return this.recorder !== null;
  }

  get mediaStream(): MediaStream | null {
    return this.stream;
  }

  get displaySurface(): string | undefined {
    return this.surface;
  }

  get elapsedSec(): number {
    return this.startedAtMs > 0 ? Math.max(0, (Date.now() - this.startedAtMs) / 1000) : 0;
  }

  async start(options: ScreenCaptureSessionOptions = {}): Promise<void> {
    const devices = options.mediaDevices ?? navigator.mediaDevices;
    if (!devices?.getDisplayMedia) {
      throw new Error('Browser screen capture (getDisplayMedia) is not supported here.');
    }
    this.maxWidth = options.maxWidth ?? 1600;
    this.quality = options.quality ?? 0.84;
    this.paused = false;
    this.chunks = [];
    this.startedAtMs = Date.now();
    this.hadExternalSnap = false;

    const stream = await devices.getDisplayMedia({
      video: true,
      audio: false,
      preferCurrentTab: false,
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
    } as DisplayMediaStreamOptions);
    this.stream = stream;

    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      try {
        const settings = videoTrack.getSettings() as MediaTrackSettings & {
          displaySurface?: string;
        };
        this.surface = settings.displaySurface;
      } catch {
        this.surface = undefined;
      }
      videoTrack.addEventListener('ended', () => {
        options.onStreamEnded?.();
      });
    }

    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('aria-hidden', 'true');
    video.style.cssText =
      'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;';
    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(video);
    }
    await video.play();

    await new Promise<void>(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(fallbackTimer);
        resolve();
      };
      const fallbackTimer = window.setTimeout(finish, 1800);
      if (video.readyState >= 2 && video.videoWidth > 0) {
        window.setTimeout(finish, 120);
      } else {
        video.onloadeddata = () => window.setTimeout(finish, 120);
      }
    });
    this.video = video;

    if (options.recordClip) {
      const mimeType = pickLocalClipMime();
      if (mimeType) {
        try {
          const recorder = new MediaRecorder(stream, {
            mimeType,
            videoBitsPerSecond: 2_200_000,
          });
          recorder.ondataavailable = ev => {
            if (ev.data && ev.data.size > 0) {
              this.chunks.push(ev.data);
            }
          };
          recorder.start(500);
          this.recorder = recorder;
        } catch {
          this.recorder = null;
        }
      }
    }
  }

  setPaused(nextPaused: boolean): void {
    this.paused = nextPaused;
    if (this.recorder) {
      try {
        if (nextPaused && this.recorder.state === 'recording') {
          this.recorder.pause();
        } else if (!nextPaused && this.recorder.state === 'paused') {
          this.recorder.resume();
        }
      } catch {
        // Ignore browser-specific pause/resume quirks
      }
    }
  }

  snap(stepNumber: number): CapturedSnap {
    if (!this.video || !this.stream) {
      throw new Error('No active screen capture session.');
    }
    if (this.paused) {
      throw new Error('Capture session is paused. Resume before snapping a step.');
    }
    const media = drawVideoElementToMedia(this.video, {
      maxWidth: this.maxWidth,
      quality: this.quality,
      alt: `Captured step ${stepNumber}`,
    });
    return {
      id: `snap-${Date.now().toString(36)}-${stepNumber}`,
      media,
      title: `Step ${stepNumber}`,
      capturedAtMs: Date.now(),
      source: 'snap',
    };
  }

  startAutoSnap(
    onChangeDetected: () => void,
    options?: {
      intervalMs?: number;
      threshold?: number;
      skipWhenEditorFocused?: boolean;
      isFloatingBarFocused?: () => boolean;
    }
  ): void {
    this.stopAutoSnap();
    if (!this.video || typeof document === 'undefined') return;
    const intervalMs = options?.intervalMs ?? 650;
    const threshold = options?.threshold ?? 0.045;
    const skipWhenEditorFocused = options?.skipWhenEditorFocused ?? true;
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 64;
    sampleCanvas.height = 36;
    const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!sampleCtx) return;

    this.hadExternalSnap = false;
    this.suppressUntilMs = 0;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        this.suppressUntilMs = Date.now() + 1800;
      }
    };
    this.visibilityListener = onVisibilityChange;
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (this.video.readyState >= 2 && this.video.videoWidth > 0) {
      sampleCtx.drawImage(this.video, 0, 0, 64, 36);
      this.lastSampleRgba = new Uint8ClampedArray(sampleCtx.getImageData(0, 0, 64, 36).data);
    }

    this.autoSnapTimer = window.setInterval(() => {
      if (this.paused || !this.video || !this.stream) return;
      if (this.video.readyState < 2 || this.video.videoWidth <= 0) return;

      const now = Date.now();
      // When sharing Entire Screen or a Window, skip frames while Step Guide Studio itself
      // is the visible focused tab (or just returned to visibility, or its PiP bar is focused
      // while Step Guide Studio is visible) so the app never captures screenshots of itself.
      const isWholeScreenOrWindow = this.surface !== 'browser';
      const mainTabVisible = document.visibilityState === 'visible';
      const mainTabFocused =
        mainTabVisible &&
        (now < this.suppressUntilMs ||
          (typeof document.hasFocus === 'function' && document.hasFocus()) ||
          Boolean(options?.isFloatingBarFocused?.()));
      if (skipWhenEditorFocused && isWholeScreenOrWindow && mainTabFocused) {
        return;
      }

      if (now - this.lastAutoSnapAt < 1300) return;

      sampleCtx.drawImage(this.video, 0, 0, 64, 36);
      const curr = new Uint8ClampedArray(sampleCtx.getImageData(0, 0, 64, 36).data);

      // Capture immediately on the first frame after leaving the editor tab
      if (!this.hadExternalSnap && !mainTabFocused) {
        this.hadExternalSnap = true;
        this.lastSampleRgba = curr;
        this.lastAutoSnapAt = now;
        onChangeDetected();
        return;
      }

      if (this.lastSampleRgba) {
        const diff = computeFrameDiffScore(this.lastSampleRgba, curr);
        if (diff >= threshold) {
          this.lastSampleRgba = curr;
          this.lastAutoSnapAt = now;
          onChangeDetected();
          return;
        }
      }
      this.lastSampleRgba = curr;
    }, intervalMs);
  }

  stopAutoSnap(): void {
    if (this.autoSnapTimer !== null) {
      window.clearInterval(this.autoSnapTimer);
      this.autoSnapTimer = null;
    }
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
    this.suppressUntilMs = 0;
    this.lastSampleRgba = null;
  }

  async stop(): Promise<Blob | null> {
    this.stopAutoSnap();
    const recorder = this.recorder;
    const stream = this.stream;
    this.recorder = null;
    this.stream = null;
    this.paused = false;

    let clipBlob: Blob | null = null;
    if (recorder && recorder.state !== 'inactive') {
      clipBlob = await new Promise<Blob | null>(resolve => {
        const mime = recorder.mimeType || 'video/webm';
        recorder.onstop = () => {
          resolve(this.chunks.length > 0 ? new Blob(this.chunks, { type: mime }) : null);
        };
        recorder.onerror = () => resolve(null);
        try {
          recorder.stop();
        } catch {
          resolve(null);
        }
      });
    } else if (this.chunks.length > 0) {
      clipBlob = new Blob(this.chunks, { type: 'video/webm' });
    }

    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
      this.video.remove();
      this.video = null;
    }
    this.chunks = [];
    return clipBlob;
  }
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const finiteDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
    const target = finiteDur !== null ? Math.max(0, Math.min(finiteDur, timeSec)) : Math.max(0, timeSec);
    if (Math.abs(video.currentTime - target) < 0.02 && video.readyState >= 2) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, 1500);
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Could not seek video frame.'));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.currentTime = target;
  });
}

/**
 * Samples frames across a locally recorded video element and extracts keyframes where
 * visual scene changes exceed `changeThreshold`.
 * Handles Chrome MediaRecorder WebM blobs whose `video.duration` reports `Infinity`.
 */
export async function extractKeyframesFromVideo(
  video: HTMLVideoElement,
  options?: {
    sampleIntervalSec?: number;
    changeThreshold?: number;
    maxFrames?: number;
    maxWidth?: number;
    fallbackDurationSec?: number;
  }
): Promise<CapturedSnap[]> {
  let duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  if (duration <= 0 && options?.fallbackDurationSec && options.fallbackDurationSec > 0.2) {
    duration = options.fallbackDurationSec;
  }
  if (duration <= 0) {
    const media = drawVideoElementToMedia(video, {
      maxWidth: options?.maxWidth ?? 1600,
      alt: 'Keyframe 1',
    });
    return [
      {
        id: `kf-0`,
        media,
        title: 'Captured Frame 1',
        capturedAtMs: Date.now(),
        timeSec: 0,
        source: 'keyframe',
      },
    ];
  }

  const maxFrames = options?.maxFrames ?? 12;
  const interval = options?.sampleIntervalSec ?? Math.max(0.5, Math.min(2.0, duration / 24));
  const threshold = options?.changeThreshold ?? 0.055;

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = 64;
  sampleCanvas.height = 36;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!sampleCtx) return [];

  const timestamps: number[] = [];
  for (let t = 0; t < duration - 0.05; t += interval) {
    timestamps.push(Number(t.toFixed(2)));
    if (timestamps.length >= 60) break;
  }
  if (timestamps.length === 0) timestamps.push(0);

  const scores: number[] = [];
  let prevRgba: Uint8ClampedArray | null = null;
  for (const t of timestamps) {
    await seekVideo(video, t);
    sampleCtx.drawImage(video, 0, 0, 64, 36);
    const curr = new Uint8ClampedArray(sampleCtx.getImageData(0, 0, 64, 36).data);
    scores.push(prevRgba ? computeFrameDiffScore(prevRgba, curr) : 1);
    prevRgba = curr;
  }

  const selected = selectSceneChangeIndices(scores, threshold, maxFrames);
  const snaps: CapturedSnap[] = [];
  for (let i = 0; i < selected.length; i += 1) {
    const idx = selected[i]!;
    const t = timestamps[idx] ?? 0;
    await seekVideo(video, t);
    const media = drawVideoElementToMedia(video, {
      maxWidth: options?.maxWidth ?? 1600,
      alt: `Keyframe ${i + 1} (${t.toFixed(1)}s)`,
    });
    snaps.push({
      id: `kf-${idx}-${Date.now().toString(36)}`,
      media,
      title: `Scene ${i + 1} (${t.toFixed(1)}s)`,
      capturedAtMs: Date.now(),
      timeSec: t,
      source: 'keyframe',
    });
  }
  return snaps;
}
