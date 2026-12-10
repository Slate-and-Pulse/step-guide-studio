import type { JSX, RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  type CapturedSnap,
  FREE_CAPTURE_PREVIEW_LIMIT,
  drawVideoElementToMedia,
  extractKeyframesFromVideo,
} from '../../media/screenCaptureSession.js';

export interface KeyframeExtractorDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
  clipUrl: string | null;
  fallbackDurationSec?: number;
  autoDetectOnLoad?: boolean;
  isPro: boolean;
  onLoadLocalVideoFile: (file: File) => void;
  onImportSnaps: (snaps: CapturedSnap[]) => void;
  onRequestPro: (featureLabel: string) => void;
}

/**
 * Screen Recording -> Keyframe Step Extractor dialog.
 * Lets users scrub a locally recorded clip (or local .webm/.mp4 file), auto-detect
 * visual scene changes, or grab frames at the playhead and promote them to guide steps.
 */
export function KeyframeExtractorDialog({
  dialogRef,
  clipUrl,
  fallbackDurationSec,
  autoDetectOnLoad = false,
  isPro,
  onLoadLocalVideoFile,
  onImportSnaps,
  onRequestPro,
}: KeyframeExtractorDialogProps): JSX.Element {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoDetectedUrlRef = useRef<string | null>(null);
  const [frames, setFrames] = useState<CapturedSnap[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [extracting, setExtracting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sensitivity, setSensitivity] = useState<number>(0.055);

  // Reset extracted frames whenever a new clip is loaded
  useEffect(() => {
    setFrames([]);
    setSelectedIds(new Set());
    setErrorMsg(null);
    autoDetectedUrlRef.current = null;
  }, [clipUrl]);

  const handleAutoDetect = async () => {
    const video = videoRef.current;
    if (!video || !clipUrl) return;
    setErrorMsg(null);
    setExtracting(true);
    try {
      const detected = await extractKeyframesFromVideo(video, {
        changeThreshold: sensitivity,
        maxFrames: isPro ? 16 : FREE_CAPTURE_PREVIEW_LIMIT,
        ...(fallbackDurationSec && fallbackDurationSec > 0 ? { fallbackDurationSec } : {}),
      });
      setFrames(detected);
      setSelectedIds(new Set(detected.map(d => d.id)));
      if (detected.length === 0) {
        setErrorMsg('No frames could be extracted from this video clip.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setExtracting(false);
    }
  };

  const handleGrabPlayhead = () => {
    const video = videoRef.current;
    if (!video || !clipUrl) return;
    if (!isPro && frames.length >= FREE_CAPTURE_PREVIEW_LIMIT) {
      onRequestPro('Unlimited Screen Recording Keyframe Extraction');
      return;
    }
    setErrorMsg(null);
    try {
      const t = Number((video.currentTime || 0).toFixed(1));
      const media = drawVideoElementToMedia(video, {
        maxWidth: 1600,
        alt: `Captured frame at ${t}s`,
      });
      const snap: CapturedSnap = {
        id: `kf-manual-${Date.now().toString(36)}-${frames.length + 1}`,
        media,
        title: `Scene ${frames.length + 1} (${t}s)`,
        capturedAtMs: Date.now(),
        timeSec: t,
        source: 'keyframe',
      };
      setFrames(prev => [...prev, snap]);
      setSelectedIds(prev => new Set([...prev, snap.id]));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const toggleSelected = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedFrames = frames.filter(f => selectedIds.has(f.id));

  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog sg-keyframe-dialog"
      aria-labelledby="sg-keyframe-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <h1 id="sg-keyframe-title" class="sg-dialog-title">
          Screen Recording Keyframe Extractor
        </h1>
        <form method="dialog">
          <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
            Close
          </button>
        </form>
      </div>

      <div class="sg-dialog-body">
        <input
          ref={fileInputRef}
          type="file"
          accept="video/webm,video/mp4,video/*"
          data-testid="keyframe-video-input"
          hidden
          onChange={e => {
            const file = (e.currentTarget as HTMLInputElement).files?.[0];
            if (file) onLoadLocalVideoFile(file);
            (e.currentTarget as HTMLInputElement).value = '';
          }}
        />

        {errorMsg ? (
          <div class="sg-dialog-error" role="alert">
            {errorMsg}
          </div>
        ) : null}

        <p class="sg-dialog-note" style={{ marginTop: 0 }}>
          Scrub your local recording or run automatic scene-change detection to promote crisp
          keyframes straight into editable steps.{' '}
          {!isPro
            ? `Free preview extracts up to ${FREE_CAPTURE_PREVIEW_LIMIT} keyframes; unlock Pro for unlimited steps.`
            : null}
        </p>

        {clipUrl ? (
          <div class="sg-keyframe-player-wrap">
            <video
              ref={videoRef}
              src={clipUrl}
              controls
              muted
              playsInline
              class="sg-keyframe-video"
              onLoadedData={() => {
                if (autoDetectOnLoad && clipUrl && autoDetectedUrlRef.current !== clipUrl) {
                  autoDetectedUrlRef.current = clipUrl;
                  void handleAutoDetect();
                }
              }}
            />
          </div>
        ) : (
          <div class="sg-keyframe-empty">
            <p class="sg-muted-hint">
              No screen recording clip loaded yet. Record one with Multi-Shot Capture or open a
              local <code>.webm</code> / <code>.mp4</code> recording from your computer.
            </p>
            <button
              type="button"
              class="sg-btn sg-btn-secondary sg-btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              Open Local Video File (.webm / .mp4)
            </button>
          </div>
        )}

        <div class="sg-keyframe-controls">
          <button
            type="button"
            class="sg-btn sg-btn-primary sg-btn-sm"
            disabled={!clipUrl || extracting}
            data-testid="keyframe-autodetect-btn"
            onClick={() => void handleAutoDetect()}
          >
            {extracting ? 'Scanning scenes...' : 'Auto-Detect Scene Changes'}
          </button>
          <button
            type="button"
            class="sg-btn sg-btn-secondary sg-btn-sm"
            disabled={!clipUrl || extracting}
            data-testid="keyframe-grab-btn"
            onClick={handleGrabPlayhead}
          >
            + Grab Playhead Frame
          </button>
          {clipUrl ? (
            <button
              type="button"
              class="sg-btn sg-btn-ghost sg-btn-xs"
              onClick={() => fileInputRef.current?.click()}
            >
              Change Video
            </button>
          ) : null}
          <label class="sg-inline-row" style={{ marginLeft: 'auto', fontSize: '0.78rem' }}>
            <span>Sensitivity</span>
            <select
              class="sg-select"
              aria-label="Scene change sensitivity"
              value={sensitivity}
              onChange={e => setSensitivity(Number((e.currentTarget as HTMLSelectElement).value))}
            >
              <option value={0.03}>High (more steps)</option>
              <option value={0.055}>Balanced</option>
              <option value={0.1}>Low (major screens only)</option>
            </select>
          </label>
        </div>

        {!isPro && frames.length >= FREE_CAPTURE_PREVIEW_LIMIT ? (
          <div class="sg-capture-limit-banner" role="status" style={{ marginBottom: '12px' }}>
            <div class="sg-capture-limit-copy">
              <strong>
                Free preview limit reached ({FREE_CAPTURE_PREVIEW_LIMIT} of {FREE_CAPTURE_PREVIEW_LIMIT} keyframes).
              </strong>{' '}
              <span>
                Add these {FREE_CAPTURE_PREVIEW_LIMIT} steps to your guide now, or unlock Pro for
                unlimited keyframe extraction.
              </span>
            </div>
            <button
              type="button"
              class="sg-btn sg-btn-primary sg-btn-xs"
              onClick={() => onRequestPro('Unlimited Screen Recording Keyframe Extraction')}
            >
              Unlock Pro
            </button>
          </div>
        ) : null}

        {frames.length > 0 ? (
          <div class="sg-keyframe-grid" data-testid="keyframe-grid">
            {frames.map(frame => {
              const checked = selectedIds.has(frame.id);
              return (
                <label
                  key={frame.id}
                  class={checked ? 'sg-keyframe-card sg-keyframe-card-selected' : 'sg-keyframe-card'}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSelected(frame.id)}
                  />
                  <img src={frame.media.src} alt={frame.title} />
                  <span>{frame.title}</span>
                </label>
              );
            })}
          </div>
        ) : null}

        <div class="sg-dialog-actions-row" style={{ justifyContent: 'flex-end', marginTop: '14px' }}>
          <button
            type="button"
            class="sg-btn sg-btn-primary"
            disabled={selectedFrames.length === 0}
            data-testid="keyframe-import-btn"
            onClick={() => {
              onImportSnaps(selectedFrames);
              dialogRef.current?.close();
            }}
          >
            Add {selectedFrames.length} Step{selectedFrames.length === 1 ? '' : 's'} to Guide
          </button>
        </div>
      </div>
    </dialog>
  );
}
