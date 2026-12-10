import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  type CapturedSnap,
  FREE_CAPTURE_PREVIEW_LIMIT,
} from '../media/screenCaptureSession.js';

interface DocumentPictureInPictureApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

function getDocumentPiP(): DocumentPictureInPictureApi | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi })
    .documentPictureInPicture;
  return api && typeof api.requestWindow === 'function' ? api : null;
}

export function supportsDocumentPiP(): boolean {
  return getDocumentPiP() !== null;
}

function isLinuxDesktop(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Linux/i.test(navigator.userAgent || navigator.platform || '') && !/Android/i.test(navigator.userAgent || '');
}

function formatSurfaceLabel(displaySurface?: string): string {
  switch (displaySurface) {
    case 'monitor':
      return 'Entire Screen';
    case 'window':
      return 'App Window';
    case 'browser':
      return 'Browser Tab';
    default:
      return 'Shared Screen';
  }
}

export interface CaptureFloatingBarHandle {
  openFloatingBar: () => Promise<boolean>;
  focusFloatingBar: () => void;
  isFocused: () => boolean;
  closeFloatingBar: () => void;
}

export interface CaptureOverlayDockProps {
  active: boolean;
  stream: MediaStream | null;
  displaySurface?: string;
  isPro: boolean;
  isPaused: boolean;
  isRecordingClip: boolean;
  autoSnapEnabled: boolean;
  snaps: readonly CapturedSnap[];
  handleRef?: { current: CaptureFloatingBarHandle | null };
  onStartShare: (mediaDevices?: MediaDevices) => Promise<void> | void;
  onSnap: () => void;
  onTogglePause: () => void;
  onToggleAutoSnap: (enabled: boolean) => void;
  onUndoLast: () => void;
  onFinish: () => void;
  onCancel: () => void;
  onRequestPro: (featureLabel: string) => void;
}

/**
 * Floating Multi-Shot Screen Capture Overlay UI.
 * Supports two seamless flows:
 * 1. Hands-free Auto-Snap across multiple tabs and apps (skipping Step Guide Studio itself).
 * 2. Chromium Document Picture-in-Picture Floating Bar with live preview,
 *    which can be opened BEFORE picking a screen and surfaces clear Free limit alerts.
 */
export function CaptureOverlayDock({
  active,
  stream,
  displaySurface,
  isPro,
  isPaused,
  isRecordingClip,
  autoSnapEnabled,
  snaps,
  handleRef,
  onStartShare,
  onSnap,
  onTogglePause,
  onToggleAutoSnap,
  onUndoLast,
  onFinish,
  onCancel,
  onRequestPro,
}: CaptureOverlayDockProps): JSX.Element | null {
  const pipWinRef = useRef<Window | null>(null);
  const dockVideoRef = useRef<HTMLVideoElement | null>(null);
  const wasActiveRef = useRef<boolean>(false);
  const [pipOpen, setPipOpen] = useState<boolean>(false);
  const supportsPiP = supportsDocumentPiP();
  const onLinux = isLinuxDesktop();

  // Keep latest state and callbacks accessible to PiP window listeners without recreating window
  const latestRef = useRef({
    active,
    stream,
    displaySurface,
    isPro,
    isPaused,
    isRecordingClip,
    autoSnapEnabled,
    snapsLength: snaps.length,
    onStartShare,
    onSnap,
    onTogglePause,
    onToggleAutoSnap,
    onUndoLast,
    onFinish,
    onCancel,
    onRequestPro,
  });
  latestRef.current = {
    active,
    stream,
    displaySurface,
    isPro,
    isPaused,
    isRecordingClip,
    autoSnapEnabled,
    snapsLength: snaps.length,
    onStartShare,
    onSnap,
    onTogglePause,
    onToggleAutoSnap,
    onUndoLast,
    onFinish,
    onCancel,
    onRequestPro,
  };

  const syncPiPWindow = (win: Window | null) => {
    if (!win || win.closed) return;
    const doc = win.document;
    const state = latestRef.current;
    const limitReached = !state.isPro && state.snapsLength >= FREE_CAPTURE_PREVIEW_LIMIT;

    if (!state.active) {
      doc.title = 'Step Guide Studio - Floating Bar';
    } else if (limitReached) {
      doc.title = `LIMIT REACHED (${state.snapsLength}/${FREE_CAPTURE_PREVIEW_LIMIT}) - Step Guide`;
    } else if (!state.isPro) {
      doc.title = `[${state.snapsLength}/${FREE_CAPTURE_PREVIEW_LIMIT}] Step Guide Capture`;
    } else {
      doc.title = `[${state.snapsLength}] Step Guide Capture`;
    }

    const setupEl = doc.getElementById('sg-pip-setup');
    const liveEl = doc.getElementById('sg-pip-live');
    if (setupEl) setupEl.hidden = state.active;
    if (liveEl) liveEl.hidden = !state.active;

    const limitBanner = doc.getElementById('sg-pip-limit-banner');
    if (limitBanner) {
      limitBanner.hidden = !limitReached;
    }

    const videoEl = doc.getElementById('sg-pip-video') as HTMLVideoElement | null;
    if (videoEl) {
      if (state.active && state.stream) {
        if (videoEl.srcObject !== state.stream) {
          videoEl.srcObject = state.stream;
          void videoEl.play().catch(() => {});
        }
      } else if (videoEl.srcObject) {
        videoEl.srcObject = null;
      }
    }

    const titleEl = doc.getElementById('sg-pip-title');
    if (titleEl) {
      titleEl.textContent = limitReached
        ? `Free Limit Reached (${FREE_CAPTURE_PREVIEW_LIMIT}/${FREE_CAPTURE_PREVIEW_LIMIT})`
        : state.isPaused
          ? 'Paused'
          : `Capturing ${formatSurfaceLabel(state.displaySurface)}`;
    }

    const countEl = doc.getElementById('sg-pip-count');
    if (countEl) {
      const limitSuffix = !state.isPro ? ` / ${FREE_CAPTURE_PREVIEW_LIMIT} free` : '';
      countEl.textContent = `${state.snapsLength} step${state.snapsLength === 1 ? '' : 's'}${limitSuffix}`;
      countEl.className = limitReached ? 'pill pill-limit' : 'pill';
    }

    const hintEl = doc.getElementById('sg-pip-hint');
    if (hintEl) {
      if (limitReached) {
        hintEl.textContent =
          `You captured all ${FREE_CAPTURE_PREVIEW_LIMIT} free preview steps. Click Finish to open them in the editor, Undo to replace one, or Unlock Pro.`;
      } else if (state.isPaused) {
        hintEl.textContent = 'Paused. Click Resume to keep capturing steps.';
      } else if (state.autoSnapEnabled) {
        hintEl.textContent =
          'Auto-Snap ON: switch to any tab or app and screens capture automatically. Press Snap Step anytime.';
      } else {
        hintEl.textContent =
          'Manual mode: captures only when you click Snap Step (or press S).';
      }
    }

    const autoBtn = doc.getElementById('sg-pip-autosnap') as HTMLButtonElement | null;
    if (autoBtn) {
      autoBtn.textContent = limitReached
        ? 'Auto-Snap (Pro)'
        : state.autoSnapEnabled
          ? 'Auto-Snap: ON'
          : 'Auto-Snap: OFF';
      autoBtn.className = !limitReached && state.autoSnapEnabled ? 'auto-on' : '';
      autoBtn.disabled = limitReached;
      autoBtn.setAttribute('aria-pressed', String(!limitReached && state.autoSnapEnabled));
    }

    const pauseBtn = doc.getElementById('sg-pip-pause') as HTMLButtonElement | null;
    if (pauseBtn) {
      pauseBtn.textContent = state.isPaused ? 'Resume' : 'Pause';
    }

    const snapBtn = doc.getElementById('sg-pip-snap') as HTMLButtonElement | null;
    if (snapBtn) {
      snapBtn.disabled = state.isPaused;
      snapBtn.textContent = limitReached ? 'Snap Step (Pro)' : 'Snap Step (S)';
    }

    const undoBtn = doc.getElementById('sg-pip-undo') as HTMLButtonElement | null;
    if (undoBtn) {
      undoBtn.disabled = state.snapsLength === 0;
    }

    const finishBtn = doc.getElementById('sg-pip-finish') as HTMLButtonElement | null;
    if (finishBtn) {
      finishBtn.textContent =
        state.snapsLength > 0 ? `Finish (${state.snapsLength})` : 'Finish';
    }

    const statusDot = doc.getElementById('sg-pip-dot');
    if (statusDot) {
      statusDot.style.background = limitReached ? '#f59e0b' : state.isPaused ? '#eab308' : '#ef4444';
    }
  };

  const openFloatingBar = async (): Promise<boolean> => {
    const api = getDocumentPiP();
    if (!api) return false;
    if (pipWinRef.current && !pipWinRef.current.closed) {
      pipWinRef.current.focus();
      syncPiPWindow(pipWinRef.current);
      return true;
    }
    try {
      const pipWin = await api.requestWindow({ width: 490, height: 274 });
      pipWinRef.current = pipWin;
      setPipOpen(true);

      const doc = pipWin.document;
      doc.title = 'Step Guide Studio - Floating Bar';
      const style = doc.createElement('style');
      style.textContent = `
        * { box-sizing: border-box; }
        body { margin: 0; padding: 12px; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; font-size: 12px; }
        [hidden] { display: none !important; }
        .panel { display: flex; flex-direction: column; gap: 9px; }
        .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .badge { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; font-size: 13px; }
        .dot { width: 9px; height: 9px; border-radius: 999px; background: #ef4444; display: inline-block; flex-shrink: 0; }
        .pill { background: #1e293b; border: 1px solid #334155; border-radius: 999px; padding: 2px 8px; font-size: 11px; font-weight: 600; color: #e2e8f0; }
        .pill-limit { background: #78350f; border-color: #f59e0b; color: #fef3c7; }
        .limit-banner { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 8px; background: #78350f; border: 1px solid #f59e0b; color: #fef3c7; font-size: 11.5px; line-height: 1.35; }
        .limit-banner strong { color: #ffffff; }
        .linux-note { padding: 7px 9px; border-radius: 7px; background: #1e293b; border: 1px solid #334155; color: #cbd5e1; font-size: 11px; line-height: 1.35; }
        .linux-note strong { color: #f8fafc; }
        .preview-row { display: flex; align-items: center; gap: 10px; }
        .preview-video { width: 120px; height: 68px; border-radius: 7px; object-fit: cover; background: #020617; border: 1px solid #334155; flex-shrink: 0; }
        .hint { font-size: 11.5px; color: #cbd5e1; line-height: 1.4; margin: 0; }
        .steps-list { margin: 0; padding-left: 16px; display: flex; flex-direction: column; gap: 4px; color: #cbd5e1; font-size: 11.5px; line-height: 1.4; }
        .steps-list strong { color: #f8fafc; }
        .row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
        button { border: 1px solid #334155; background: #1e293b; color: #f8fafc; border-radius: 7px; padding: 6px 10px; font-size: 12px; font-weight: 600; cursor: pointer; }
        button:hover:not(:disabled) { background: #334155; }
        button:disabled { opacity: 0.45; cursor: not-allowed; }
        button.primary { background: #ea580c; border-color: #ea580c; color: #ffffff; flex: 1; }
        button.primary:hover:not(:disabled) { background: #c2410c; }
        button.auto-on { background: #1d4ed8; border-color: #3b82f6; color: #ffffff; }
        button.auto-on:hover:not(:disabled) { background: #1e40af; }
        button.finish { background: #047857; border-color: #047857; color: #ffffff; }
        button.finish:hover:not(:disabled) { background: #065f46; }
        button.pro-btn { background: #f59e0b; border-color: #fbbf24; color: #0f172a; padding: 5px 9px; font-size: 11px; flex-shrink: 0; }
        button.pro-btn:hover { background: #fbbf24; }
      `;
      doc.head.appendChild(style);

      // Setup Panel (shown before screen sharing starts)
      const setupPanel = doc.createElement('div');
      setupPanel.id = 'sg-pip-setup';
      setupPanel.className = 'panel';

      const setupTop = doc.createElement('div');
      setupTop.className = 'top';
      const setupTitle = doc.createElement('span');
      setupTitle.className = 'badge';
      setupTitle.textContent = 'Floating Capture Bar';
      setupTop.append(setupTitle);

      const setupList = doc.createElement('ol');
      setupList.className = 'steps-list';
      const li1 = doc.createElement('li');
      const li1Strong = doc.createElement('strong');
      li1Strong.textContent = 'Pick Entire Screen';
      li1.append(
        li1Strong,
        doc.createTextNode(' to move freely across browser tabs and desktop apps (or pick a single Window / Tab).')
      );
      const li2 = doc.createElement('li');
      li2.textContent =
        'Click Snap Step (or press S) to capture each step. Nothing is captured automatically unless you enable Auto-Snap.';
      setupList.append(li1, li2);

      const setupRow = doc.createElement('div');
      setupRow.className = 'row';
      const startBtn = doc.createElement('button');
      startBtn.id = 'sg-pip-start';
      startBtn.className = 'primary';
      startBtn.textContent = 'Choose Screen / Window to Share';
      startBtn.addEventListener('click', () => {
        const pipDevices = pipWin.navigator?.mediaDevices;
        void Promise.resolve(latestRef.current.onStartShare(pipDevices)).then(() => {
          // Bring floating bar back in front after browser screen-picker dialog closes
          window.setTimeout(() => {
            if (pipWinRef.current && !pipWinRef.current.closed) {
              pipWinRef.current.focus();
            }
          }, 120);
        });
      });
      const closeBtn = doc.createElement('button');
      closeBtn.textContent = 'Close';
      closeBtn.addEventListener('click', () => {
        try {
          pipWin.close();
        } catch {
          // Ignore
        }
      });
      setupRow.append(startBtn, closeBtn);
      setupPanel.append(setupTop, setupList);

      if (onLinux) {
        const linuxNote = doc.createElement('div');
        linuxNote.className = 'linux-note';
        const linuxStrong = doc.createElement('strong');
        linuxStrong.textContent = 'Linux tip: ';
        linuxNote.append(
          linuxStrong,
          doc.createTextNode(
            'On Linux/Wayland, right-click this bar title bar -> Always on Top to keep it above other windows.'
          )
        );
        setupPanel.append(linuxNote);
      }
      setupPanel.append(setupRow);

      // Live Capture Panel (shown while stream is active)
      const livePanel = doc.createElement('div');
      livePanel.id = 'sg-pip-live';
      livePanel.className = 'panel';

      const top = doc.createElement('div');
      top.className = 'top';
      const badge = doc.createElement('span');
      badge.className = 'badge';
      const dot = doc.createElement('span');
      dot.id = 'sg-pip-dot';
      dot.className = 'dot';
      const titleSpan = doc.createElement('span');
      titleSpan.id = 'sg-pip-title';
      badge.append(dot, titleSpan);

      const countSpan = doc.createElement('span');
      countSpan.id = 'sg-pip-count';
      countSpan.className = 'pill';
      top.append(badge, countSpan);

      const limitBanner = doc.createElement('div');
      limitBanner.id = 'sg-pip-limit-banner';
      limitBanner.className = 'limit-banner';
      limitBanner.hidden = true;
      const limitCopy = doc.createElement('span');
      const limitStrong = doc.createElement('strong');
      limitStrong.textContent = `Free limit reached (${FREE_CAPTURE_PREVIEW_LIMIT}/${FREE_CAPTURE_PREVIEW_LIMIT}). `;
      limitCopy.append(
        limitStrong,
        doc.createTextNode('Click Finish to keep these steps, or unlock Pro for unlimited capture.')
      );
      const limitProBtn = doc.createElement('button');
      limitProBtn.className = 'pro-btn';
      limitProBtn.textContent = 'Unlock Pro';
      limitProBtn.addEventListener('click', () => {
        window.focus();
        latestRef.current.onRequestPro('Unlimited Multi-Shot Screen Capture');
      });
      limitBanner.append(limitCopy, limitProBtn);

      const previewRow = doc.createElement('div');
      previewRow.className = 'preview-row';
      const videoEl = doc.createElement('video');
      videoEl.id = 'sg-pip-video';
      videoEl.className = 'preview-video';
      videoEl.autoplay = true;
      videoEl.muted = true;
      videoEl.playsInline = true;

      const hint = doc.createElement('p');
      hint.id = 'sg-pip-hint';
      hint.className = 'hint';
      previewRow.append(videoEl, hint);

      const row = doc.createElement('div');
      row.className = 'row';

      const snapBtn = doc.createElement('button');
      snapBtn.id = 'sg-pip-snap';
      snapBtn.className = 'primary';
      snapBtn.textContent = 'Snap Step (S)';
      snapBtn.addEventListener('click', () => latestRef.current.onSnap());

      const autoBtn = doc.createElement('button');
      autoBtn.id = 'sg-pip-autosnap';
      autoBtn.addEventListener('click', () =>
        latestRef.current.onToggleAutoSnap(!latestRef.current.autoSnapEnabled)
      );

      const pauseBtn = doc.createElement('button');
      pauseBtn.id = 'sg-pip-pause';
      pauseBtn.addEventListener('click', () => latestRef.current.onTogglePause());

      const undoBtn = doc.createElement('button');
      undoBtn.id = 'sg-pip-undo';
      undoBtn.textContent = 'Undo';
      undoBtn.addEventListener('click', () => latestRef.current.onUndoLast());

      const finishBtn = doc.createElement('button');
      finishBtn.id = 'sg-pip-finish';
      finishBtn.className = 'finish';
      finishBtn.textContent = 'Finish';
      finishBtn.addEventListener('click', () => latestRef.current.onFinish());

      row.append(snapBtn, autoBtn, pauseBtn, undoBtn, finishBtn);
      livePanel.append(top, limitBanner, previewRow, row);

      doc.body.append(setupPanel, livePanel);
      syncPiPWindow(pipWin);
      pipWin.focus();

      pipWin.addEventListener('keydown', ev => {
        if (!latestRef.current.active) return;
        if (ev.key === 's' || ev.key === 'S' || ev.key === ' ') {
          ev.preventDefault();
          latestRef.current.onSnap();
        }
      });
      pipWin.addEventListener('pagehide', () => {
        pipWinRef.current = null;
        setPipOpen(false);
      });
      return true;
    } catch {
      setPipOpen(false);
      return false;
    }
  };

  // Expose imperative handle so EditorApp can open or focus Floating Bar directly
  useEffect(() => {
    if (!handleRef) return;
    handleRef.current = {
      openFloatingBar,
      focusFloatingBar: () => {
        if (pipWinRef.current && !pipWinRef.current.closed) {
          try {
            pipWinRef.current.focus();
          } catch {
            // Ignore
          }
        }
      },
      isFocused: () => {
        const w = pipWinRef.current;
        return Boolean(w && !w.closed && typeof w.document?.hasFocus === 'function' && w.document.hasFocus());
      },
      closeFloatingBar: () => {
        if (pipWinRef.current && !pipWinRef.current.closed) {
          try {
            pipWinRef.current.close();
          } catch {
            // Ignore
          }
        }
        pipWinRef.current = null;
        setPipOpen(false);
      },
    };
    return () => {
      handleRef.current = null;
    };
  });

  // Auto-close PiP window only when an active capture session finishes or cancels
  useEffect(() => {
    if (wasActiveRef.current && !active && pipWinRef.current) {
      try {
        pipWinRef.current.close();
      } catch {
        // Ignore already-closed window
      }
      pipWinRef.current = null;
      setPipOpen(false);
    }
    wasActiveRef.current = active;
  }, [active]);

  // Keep in-app live preview video bound to the active MediaStream
  useEffect(() => {
    const el = dockVideoRef.current;
    if (!el) return;
    if (active && stream) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
        void el.play().catch(() => {});
      }
    } else if (el.srcObject) {
      el.srcObject = null;
    }
  }, [active, stream]);

  // Keep PiP window UI synchronized with latest state
  useEffect(() => {
    syncPiPWindow(pipWinRef.current);
  }, [active, stream, displaySurface, isPaused, isPro, autoSnapEnabled, snaps.length]);

  if (!active) return null;

  const limitReached = !isPro && snaps.length >= FREE_CAPTURE_PREVIEW_LIMIT;
  const surfaceLabel = formatSurfaceLabel(displaySurface);

  const guidanceText = limitReached
    ? `You have captured all ${FREE_CAPTURE_PREVIEW_LIMIT} free preview steps. Click Finish & Open in Editor to add them to your guide, Undo Last to replace one, or Unlock Pro for unlimited capture.`
    : isPaused
      ? 'Capture is paused. Click Resume when you are ready to keep capturing.'
      : autoSnapEnabled
        ? displaySurface === 'browser'
          ? 'Auto-Snap is ON for your shared tab. Switch to that tab and walk through your steps - changes capture automatically.'
          : 'Auto-Snap is ON: switch freely to any other tab or app now. Each new screen captures automatically (Step Guide Studio is skipped). Click your browser "Stop sharing" button or Finish when done.'
        : supportsPiP && !pipOpen
          ? 'Manual mode: click Pop Out Floating Bar so Snap Step stays accessible over other tabs and apps, or turn Auto-Snap back on.'
          : 'Manual mode: switch to your shared screen and click Snap Step for each frame.';

  return (
    <aside
      class={limitReached ? 'sg-capture-dock sg-capture-dock-limit' : 'sg-capture-dock'}
      role="region"
      aria-label="Live screen capture controls"
      data-testid="capture-overlay-dock"
    >
      <div class="sg-capture-dock-head">
        <div class="sg-capture-dock-status">
          <span
            class={
              limitReached
                ? 'sg-capture-dot sg-capture-dot-limit'
                : isPaused
                  ? 'sg-capture-dot sg-capture-dot-paused'
                  : 'sg-capture-dot sg-capture-dot-live'
            }
            aria-hidden="true"
          />
          <strong>
            {limitReached
              ? `Free Limit Reached (${FREE_CAPTURE_PREVIEW_LIMIT} / ${FREE_CAPTURE_PREVIEW_LIMIT})`
              : isPaused
                ? 'Paused'
                : `Capturing ${surfaceLabel}`}
          </strong>
          {isRecordingClip && !limitReached ? <span class="sg-meta-chip">Clip Backup ON</span> : null}
          <span
            class={limitReached ? 'sg-meta-chip sg-meta-chip-limit' : 'sg-meta-chip'}
            data-testid="capture-snap-count"
          >
            {snaps.length} step{snaps.length === 1 ? '' : 's'}
            {!isPro ? ` / ${FREE_CAPTURE_PREVIEW_LIMIT} free` : ''}
          </span>
        </div>
        <button
          type="button"
          class="sg-btn sg-btn-ghost sg-btn-xs"
          onClick={onCancel}
          aria-label="Cancel capture session"
        >
          Cancel
        </button>
      </div>

      {limitReached ? (
        <div class="sg-capture-limit-banner" role="status" data-testid="capture-limit-banner">
          <div class="sg-capture-limit-copy">
            <strong>Free preview limit reached ({FREE_CAPTURE_PREVIEW_LIMIT} of {FREE_CAPTURE_PREVIEW_LIMIT} steps).</strong>{' '}
            <span>Auto-Snap has paused. Finish now to add these {FREE_CAPTURE_PREVIEW_LIMIT} steps, Undo Last to swap one, or upgrade to Pro for unlimited live capture.</span>
          </div>
          <button
            type="button"
            class="sg-btn sg-btn-primary sg-btn-xs"
            data-testid="capture-limit-unlock-btn"
            onClick={() => onRequestPro('Unlimited Multi-Shot Screen Capture')}
          >
            Unlock Pro
          </button>
        </div>
      ) : null}

      <div class="sg-capture-dock-body">
        <video
          ref={dockVideoRef}
          class="sg-capture-live-preview"
          autoPlay
          muted
          playsInline
          aria-label="Live shared screen preview"
          data-testid="capture-live-preview"
        />
        <div class="sg-capture-dock-guide">
          {!limitReached ? <p class="sg-capture-dock-tip">{guidanceText}</p> : null}
          {onLinux && pipOpen ? (
            <p class="sg-capture-dock-tip">
              <strong>Linux tip:</strong> If your desktop window manager puts the Floating Bar behind other apps, right-click its title bar -&gt; <em>Always on Top</em>. Auto-Snap continues automatically even when hidden.
            </p>
          ) : null}
          <div class="sg-capture-dock-actions">
            <button
              type="button"
              class={limitReached ? 'sg-btn sg-btn-secondary sg-btn-sm' : 'sg-btn sg-btn-primary sg-btn-sm'}
              disabled={isPaused}
              data-testid="capture-snap-btn"
              onClick={onSnap}
            >
              {limitReached ? 'Snap Step (Pro)' : 'Snap Step'}
            </button>
            {supportsPiP ? (
              <button
                type="button"
                class={pipOpen ? 'sg-btn sg-btn-ghost sg-btn-sm' : 'sg-btn sg-btn-secondary sg-btn-sm'}
                data-testid="capture-pip-btn"
                onClick={() => void openFloatingBar()}
              >
                {pipOpen ? 'Focus Floating Bar' : 'Pop Out Floating Bar'}
              </button>
            ) : null}
            <label
              class={
                !limitReached && autoSnapEnabled
                  ? 'sg-capture-autosnap-toggle sg-capture-autosnap-active'
                  : 'sg-capture-autosnap-toggle'
              }
              title={
                limitReached
                  ? `Free preview limit (${FREE_CAPTURE_PREVIEW_LIMIT} steps) reached - unlock Pro for unlimited Auto-Snap`
                  : 'Automatically snap a step whenever the shared screen changes while you are on another tab or app'
              }
            >
              <input
                type="checkbox"
                data-testid="capture-autosnap-checkbox"
                checked={!limitReached && autoSnapEnabled}
                disabled={limitReached}
                onChange={e => onToggleAutoSnap((e.currentTarget as HTMLInputElement).checked)}
              />
              <span>{limitReached ? 'Auto-Snap (Pro)' : 'Auto-Snap on Change'}</span>
            </label>
            <button
              type="button"
              class="sg-btn sg-btn-sm"
              data-testid="capture-pause-btn"
              onClick={onTogglePause}
            >
              {isPaused ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              class="sg-btn sg-btn-ghost sg-btn-sm"
              disabled={snaps.length === 0}
              data-testid="capture-undo-btn"
              onClick={onUndoLast}
            >
              Undo Last
            </button>
            <button
              type="button"
              class={limitReached ? 'sg-btn sg-btn-primary sg-btn-sm' : 'sg-btn sg-btn-secondary sg-btn-sm'}
              data-testid="capture-finish-btn"
              onClick={onFinish}
            >
              Finish &amp; Open in Editor
            </button>
          </div>
        </div>
      </div>

      {snaps.length > 0 ? (
        <div class="sg-capture-thumb-strip" aria-label="Captured steps preview">
          {snaps.map((snap, idx) => (
            <div key={snap.id} class="sg-capture-thumb-item">
              <img src={snap.media.src} alt={snap.title} />
              <span>{idx + 1}</span>
            </div>
          ))}
        </div>
      ) : null}
    </aside>
  );
}
