import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { isSafeHref } from '../core/safeMarkdown.js';
import type {
  GuideThemeId,
  StepFileRef,
  StepGuideV1,
  StepItem,
  ViewMode,
} from '../core/schema.js';
import { GUIDE_THEMES, THEME_LIST, getThemeCssVars } from '../core/themes.js';
import { attachDialogLightDismiss } from '../ui/dialogUtils.js';
import { IconMaximize, IconMinimize } from '../ui/Icons.js';
import { SafeMarkdownView, countChecklistStats } from '../ui/SafeMarkdownView.js';
import { StepMediaStage } from './StepMediaStage.js';
import { StepWidgetsView, countWidgetChecklistStats } from './StepWidgetsView.js';

export interface ViewerAppProps {
  guide: StepGuideV1;
  initialMode?: ViewMode;
  standalone?: boolean;
  canPrint?: boolean;
  printTitleHeader?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onCopyText?: (text: string) => Promise<boolean>;
  onOpenFileRef?: (fileRef: StepFileRef) => void;
}

const SAFE_LOGO_SRC_RE = /^(?:data:image\/(?:png|jpeg|webp|svg\+xml);|https:\/\/)/i;

function applyThemeToDocument(themeId: GuideThemeId, accentColor?: string): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const theme = GUIDE_THEMES[themeId] ?? GUIDE_THEMES['paper-light'];
  const vars = getThemeCssVars(themeId, accentColor);
  root.setAttribute('data-sg-theme', theme.id);
  root.style.colorScheme = theme.colorScheme;
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', theme.colorScheme);
  }
}

function CalloutBanner({ step }: { step: StepItem }): JSX.Element | null {
  if (!step.callout) return null;
  const label =
    step.callout.tone === 'warning'
      ? 'Warning'
      : step.callout.tone === 'tip'
        ? 'Tip'
        : 'Note';
  return (
    <div class={`sg-callout-box sg-callout-${step.callout.tone}`} role="note">
      <strong class="sg-callout-label">{label}: </strong>
      <span>{step.callout.text}</span>
    </div>
  );
}

function formatFileRefLabel(fileRef: StepFileRef): string {
  const linePart =
    fileRef.startLine !== undefined
      ? fileRef.endLine !== undefined && fileRef.endLine > fileRef.startLine
        ? `:${fileRef.startLine}-${fileRef.endLine}`
        : `:${fileRef.startLine}`
      : '';
  return `${fileRef.path}${linePart}`;
}

function StepMetaStrip({
  step,
  onOpenFileRef,
}: {
  step: StepItem;
  onOpenFileRef?: (fileRef: StepFileRef) => void;
}): JSX.Element | null {
  const source = step.metadata?.source;
  const selector = step.metadata?.selector;
  const fileRef = step.metadata?.fileRef;
  if (!source && !selector && !fileRef) return null;
  const refLabel = fileRef ? formatFileRefLabel(fileRef) : '';
  return (
    <div class="sg-step-meta-strip">
      {fileRef ? (
        onOpenFileRef ? (
          <button
            type="button"
            class="sg-file-ref-btn"
            title={`Open ${refLabel} in editor`}
            onClick={() => onOpenFileRef(fileRef)}
          >
            <span>Open</span>
            <code>{refLabel}</code>
            {fileRef.symbol ? <span class="sg-file-ref-sym">({fileRef.symbol})</span> : null}
          </button>
        ) : (
          <span class="sg-file-ref-badge">
            <code>{refLabel}</code>
            {fileRef.symbol ? <span class="sg-file-ref-sym">({fileRef.symbol})</span> : null}
          </span>
        )
      ) : null}
      {source ? <span class="sg-meta-chip">Source: {source}</span> : null}
      {selector ? (
        <span class="sg-meta-selector">
          Selector: <code>{selector}</code>
        </span>
      ) : null}
    </div>
  );
}

export function ViewerApp({
  guide,
  initialMode,
  standalone = true,
  canPrint = true,
  printTitleHeader = false,
  isFullscreen,
  onToggleFullscreen,
  onCopyText,
  onOpenFileRef,
}: ViewerAppProps): JSX.Element {
  const [mode, setMode] = useState<ViewMode>(initialMode ?? guide.defaultViewMode);
  const [themeId, setThemeId] = useState<GuideThemeId>(guide.theme);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [completed, setCompleted] = useState<boolean>(false);
  const [nudgeHotspot, setNudgeHotspot] = useState<boolean>(false);
  const [liveMessage, setLiveMessage] = useState<string>('');
  const [checkedOverrides, setCheckedOverrides] = useState<Record<string, boolean>>({});
  const [visitHistory, setVisitHistory] = useState<number[]>([]);
  const [standaloneFs, setStandaloneFs] = useState<boolean>(false);
  const [lightboxTarget, setLightboxTarget] = useState<{
    step: StepItem;
    stepNumber: number;
  } | null>(null);

  const effectiveFullscreen = onToggleFullscreen ? Boolean(isFullscreen) : standaloneFs;

  useEffect(() => {
    if (onToggleFullscreen || typeof document === 'undefined') return;
    const onFsChange = () => {
      setStandaloneFs(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [onToggleFullscreen]);

  const handleFullscreenToggle = () => {
    if (onToggleFullscreen) {
      onToggleFullscreen();
      return;
    }
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {
        setStandaloneFs(false);
      });
    } else {
      const target = document.documentElement;
      if (target?.requestFullscreen) {
        void target.requestFullscreen().catch(() => {
          setStandaloneFs(prev => !prev);
        });
      } else {
        setStandaloneFs(prev => !prev);
      }
    }
  };

  const nudgeTimerRef = useRef<number | undefined>(undefined);
  const tourCardRef = useRef<HTMLElement | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const completeHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const lightboxDialogRef = useRef<HTMLDialogElement | null>(null);
  const pendingFocusRef = useRef<boolean>(false);

  const totalSteps = guide.steps.length;
  const clampedIndex = totalSteps > 0 ? Math.min(stepIndex, totalSteps - 1) : 0;
  const currentStep = guide.steps[clampedIndex];

  useEffect(() => {
    if (standalone) {
      applyThemeToDocument(themeId, guide.brand?.accentColor);
    }
  }, [themeId, guide.brand?.accentColor, standalone]);

  useEffect(() => {
    setStepIndex(0);
    setCompleted(false);
    setThemeId(guide.theme);
    setMode(initialMode ?? guide.defaultViewMode);
    setCheckedOverrides({});
    setVisitHistory([]);
    setLightboxTarget(null);
  }, [guide.id, guide.theme, guide.defaultViewMode, initialMode]);

  useEffect(() => {
    return attachDialogLightDismiss(lightboxDialogRef.current);
  }, []);

  const openLightbox = (step: StepItem, stepNumber: number) => {
    setLightboxTarget({ step, stepNumber });
    const dlg = lightboxDialogRef.current;
    if (dlg && !dlg.open) {
      dlg.showModal();
    }
  };

  useEffect(() => {
    const dlg = lightboxDialogRef.current;
    if (!dlg) return;
    if (lightboxTarget && !dlg.open) {
      dlg.showModal();
    } else if (!lightboxTarget && dlg.open) {
      dlg.close();
    }
  }, [lightboxTarget]);

  const goToStep = (nextIndex: number) => {
    if (totalSteps === 0) return;
    pendingFocusRef.current = true;
    if (nextIndex >= totalSteps) {
      setCompleted(true);
      setLiveMessage(`Completed all ${totalSteps} steps of ${guide.title}.`);
      return;
    }
    const safeIdx = Math.max(0, Math.min(totalSteps - 1, nextIndex));
    if (safeIdx === 0) setVisitHistory([]);
    setCompleted(false);
    setStepIndex(safeIdx);
    const target = guide.steps[safeIdx];
    if (target) {
      setLiveMessage(`Step ${safeIdx + 1} of ${totalSteps}: ${target.title}`);
    }
  };

  const goToChoiceTarget = (targetStepId: string) => {
    const idx = guide.steps.findIndex(s => s.id === targetStepId);
    if (idx < 0) return;
    setVisitHistory(prev => [...prev, clampedIndex]);
    goToStep(idx);
  };

  const goBackStep = () => {
    if (completed) {
      goToStep(totalSteps - 1);
      return;
    }
    if (visitHistory.length > 0) {
      const prevIdx = visitHistory[visitHistory.length - 1]!;
      setVisitHistory(prev => prev.slice(0, -1));
      goToStep(prevIdx);
      return;
    }
    if (clampedIndex > 0) {
      goToStep(clampedIndex - 1);
    }
  };

  useEffect(() => {
    if (mode !== 'tour' || !pendingFocusRef.current) return;
    pendingFocusRef.current = false;
    if (completed) {
      completeHeadingRef.current?.focus({ preventScroll: true });
      return;
    }
    const card = tourCardRef.current;
    if (card) {
      const rect = card.getBoundingClientRect();
      if (rect.top < 72 || rect.bottom > window.innerHeight) {
        card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
    stepHeadingRef.current?.focus({ preventScroll: true });
  }, [clampedIndex, completed, mode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (lightboxDialogRef.current?.open) return;
      const target = e.target as HTMLElement | null;
      const isTextControl = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );
      if (isTextControl) return;

      if (e.key === 'Escape' && effectiveFullscreen && onToggleFullscreen) {
        e.preventDefault();
        onToggleFullscreen();
        return;
      }

      if (
        (e.key === 'f' || e.key === 'F') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        handleFullscreenToggle();
        return;
      }

      if (mode !== 'tour' || totalSteps === 0) return;
      if (target?.closest('.sg-controls')) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToStep(completed ? 0 : clampedIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (completed) {
          goToStep(totalSteps - 1);
        } else if (clampedIndex > 0) {
          goToStep(clampedIndex - 1);
        }
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToStep(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToStep(totalSteps - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, clampedIndex, completed, totalSteps, effectiveFullscreen, onToggleFullscreen]);

  const triggerNudge = () => {
    if (nudgeTimerRef.current) {
      window.clearTimeout(nudgeTimerRef.current);
    }
    setNudgeHotspot(true);
    setLiveMessage('Click the highlighted hotspot or press Next to continue.');
    nudgeTimerRef.current = window.setTimeout(() => setNudgeHotspot(false), 1400);
  };

  const handleToggleChecklistItem = (key: string, nextChecked: boolean) => {
    setCheckedOverrides(prev => ({ ...prev, [key]: nextChecked }));
    setLiveMessage(nextChecked ? 'Marked checklist item complete.' : 'Unchecked checklist item.');
  };

  const handleCopyCode = async (code: string): Promise<boolean> => {
    if (onCopyText) {
      try {
        const ok = await onCopyText(code);
        if (ok) {
          setLiveMessage('Copied snippet to clipboard.');
          return true;
        }
      } catch {
        // Fallback below
      }
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        setLiveMessage('Copied snippet to clipboard.');
        return true;
      }
    } catch {
      // Fallback below
    }
    if (typeof document !== 'undefined' && document.body) {
      try {
        const active = document.activeElement as HTMLElement | null;
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, code.length);
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        active?.focus?.();
        if (ok) {
          setLiveMessage('Copied snippet to clipboard.');
          return true;
        }
      } catch {
        // Ignore fallback failure
      }
    }
    setLiveMessage('Copy unavailable in this browser context.');
    return false;
  };

  const handlePrint = () => {
    setMode('guide');
    window.setTimeout(() => window.print(), 80);
  };

  const activeTheme = GUIDE_THEMES[themeId] ?? GUIDE_THEMES['paper-light'];
  const themeVars = getThemeCssVars(themeId, guide.brand?.accentColor);
  const shellStyle: JSX.CSSProperties = standalone
    ? ({ colorScheme: activeTheme.colorScheme } as unknown as JSX.CSSProperties)
    : ({
        ...themeVars,
        colorScheme: activeTheme.colorScheme,
      } as unknown as JSX.CSSProperties);
  const progressValue = completed
    ? totalSteps
    : totalSteps > 0
      ? clampedIndex + 1
      : 0;

  // Compute aggregate interactive checklist stats across the guide (Markdown + Checklist widgets)
  let totalTasks = 0;
  let doneTasks = 0;
  for (const s of guide.steps) {
    if (s.bodyMarkdown) {
      const st = countChecklistStats(s.bodyMarkdown, s.id, checkedOverrides);
      totalTasks += st.total;
      doneTasks += st.done;
    }
    const wst = countWidgetChecklistStats(s, checkedOverrides);
    totalTasks += wst.total;
    doneTasks += wst.done;
  }

  const safeBrandLogo =
    guide.brand?.logoSrc && SAFE_LOGO_SRC_RE.test(guide.brand.logoSrc.trim())
      ? guide.brand.logoSrc.trim()
      : null;
  const safeBrandCta =
    guide.brand?.ctaLabel?.trim() &&
    guide.brand?.ctaUrl?.trim() &&
    isSafeHref(guide.brand.ctaUrl.trim())
      ? { label: guide.brand.ctaLabel.trim(), url: guide.brand.ctaUrl.trim() }
      : null;
  const formattedUpdated = guide.updatedAt ? guide.updatedAt.slice(0, 10) : null;

  return (
    <div
      class={[
        'sg-viewer-shell',
        standalone ? '' : 'sg-viewer-embedded',
        effectiveFullscreen ? 'sg-viewer-fullscreen' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-sg-theme={themeId}
      style={shellStyle}
    >
      <a href="#sg-main-content" class="sg-skip-link visually-hidden">
        Skip to guide content
      </a>

      <div class="visually-hidden" aria-live="polite" aria-atomic="true">
        {liveMessage}
      </div>

      <div class="sg-sticky-chrome">
        {standalone ? (
          <>
            <header class="sg-topbar">
              <div class="sg-title-group sg-title-group-brand">
                {safeBrandLogo ? (
                  <img
                    src={safeBrandLogo}
                    alt=""
                    class="sg-viewer-brand-logo"
                    draggable={false}
                  />
                ) : null}
                <div class="sg-title-text-wrap">
                  <h1 class="sg-guide-title">{guide.title}</h1>
                  {guide.subtitle ? <p class="sg-guide-subtitle">{guide.subtitle}</p> : null}
                  <div class="sg-guide-meta">
                    {guide.author ? <span>By {guide.author}</span> : null}
                    <span>
                      {totalSteps} {totalSteps === 1 ? 'step' : 'steps'}
                    </span>
                    {formattedUpdated ? <span>Updated {formattedUpdated}</span> : null}
                    {totalTasks > 0 ? (
                      <span class="sg-task-progress-pill">
                        {doneTasks}/{totalTasks} checked
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <nav class="sg-controls" aria-label="Guide view and theme controls">
                <div class="sg-segmented" role="group" aria-label="View mode">
                  <button
                    type="button"
                    class={mode === 'tour' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'}
                    aria-pressed={mode === 'tour'}
                    onClick={() => setMode('tour')}
                  >
                    Interactive Tour
                  </button>
                  <button
                    type="button"
                    class={mode === 'guide' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'}
                    aria-pressed={mode === 'guide'}
                    onClick={() => setMode('guide')}
                  >
                    Scrollable Guide
                  </button>
                </div>

                <label class="sg-theme-select-wrap">
                  <span class="visually-hidden">Theme</span>
                  <select
                    class="sg-select"
                    value={themeId}
                    onChange={e =>
                      setThemeId((e.currentTarget as HTMLSelectElement).value as GuideThemeId)
                    }
                  >
                    {THEME_LIST.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>

                {canPrint ? (
                  <button type="button" class="sg-btn sg-btn-ghost" onClick={handlePrint}>
                    Print / PDF
                  </button>
                ) : null}

                <button
                  type="button"
                  class="sg-btn sg-btn-ghost sg-fs-icon-btn"
                  aria-pressed={effectiveFullscreen}
                  aria-label={effectiveFullscreen ? 'Exit full screen' : 'Full screen view'}
                  title={effectiveFullscreen ? 'Exit full screen (Esc)' : 'Full screen view (F)'}
                  onClick={handleFullscreenToggle}
                >
                  {effectiveFullscreen ? <IconMinimize size={15} /> : <IconMaximize size={15} />}
                </button>
              </nav>
            </header>

            {mode === 'tour' && totalSteps > 0 ? (
              <nav class="sg-tour-nav-bar" aria-label="Step navigation">
                <div class="sg-tour-nav-inner">
                  <button
                    type="button"
                    class="sg-btn sg-btn-ghost sg-tour-nav-btn"
                    disabled={!completed && clampedIndex === 0 && visitHistory.length === 0}
                    onClick={goBackStep}
                  >
                    Previous
                  </button>

                  <div class="sg-tour-nav-center">
                    <span class="sg-progress-text">
                      {completed
                        ? `Completed (${totalSteps} of ${totalSteps})`
                        : `Step ${clampedIndex + 1} of ${totalSteps}`}
                    </span>

                    {totalSteps <= 10 ? (
                      <div class="sg-step-dots" role="group" aria-label="Jump to step">
                        {guide.steps.map((s, idx) => (
                          <button
                            key={s.id}
                            type="button"
                            class={
                              !completed && idx === clampedIndex
                                ? 'sg-step-dot sg-step-dot-active'
                                : 'sg-step-dot'
                            }
                            title={`Step ${idx + 1}: ${s.title}`}
                            aria-label={`Go to step ${idx + 1}: ${s.title}`}
                            aria-current={!completed && idx === clampedIndex ? 'step' : undefined}
                            onClick={() => goToStep(idx)}
                          />
                        ))}
                      </div>
                    ) : (
                      <label class="sg-step-jump-wrap">
                        <span class="visually-hidden">Jump to step</span>
                        <select
                          class="sg-select sg-step-jump-select"
                          aria-label="Jump to step"
                          value={completed ? totalSteps - 1 : clampedIndex}
                          onChange={e =>
                            goToStep(Number((e.currentTarget as HTMLSelectElement).value))
                          }
                        >
                          {guide.steps.map((s, idx) => (
                            <option key={s.id} value={idx}>
                              {idx + 1}. {s.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>

                  <button
                    type="button"
                    class="sg-btn sg-btn-primary sg-tour-nav-btn"
                    onClick={() => goToStep(completed ? 0 : clampedIndex + 1)}
                  >
                    {completed
                      ? 'Replay'
                      : clampedIndex === totalSteps - 1
                        ? 'Finish'
                        : 'Next Step'}
                  </button>
                </div>
                <progress
                  class="sg-progress-bar sg-tour-nav-progress"
                  max={totalSteps}
                  value={progressValue}
                  aria-label="Guide progress"
                />
              </nav>
            ) : null}
          </>
        ) : (
          <nav
            class={
              effectiveFullscreen
                ? 'sg-tour-nav-bar sg-preview-bar sg-preview-bar-fullscreen'
                : 'sg-tour-nav-bar sg-preview-bar'
            }
            aria-label="Preview and step controls"
          >
            <div class="sg-preview-bar-inner">
              <div class="sg-preview-bar-left sg-controls">
                {effectiveFullscreen ? (
                  <span class="sg-preview-fs-title" title={guide.title}>
                    {guide.title}
                  </span>
                ) : null}
                <div class="sg-segmented sg-segmented-compact" role="group" aria-label="View mode">
                  <button
                    type="button"
                    class={mode === 'tour' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'}
                    aria-pressed={mode === 'tour'}
                    onClick={() => setMode('tour')}
                  >
                    Interactive Tour
                  </button>
                  <button
                    type="button"
                    class={mode === 'guide' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'}
                    aria-pressed={mode === 'guide'}
                    onClick={() => setMode('guide')}
                  >
                    Scrollable Guide
                  </button>
                </div>
              </div>

              {mode === 'tour' && totalSteps > 0 ? (
                <div class="sg-preview-bar-center">
                  <button
                    type="button"
                    class="sg-btn sg-btn-ghost sg-tour-nav-btn"
                    disabled={!completed && clampedIndex === 0 && visitHistory.length === 0}
                    onClick={goBackStep}
                  >
                    Previous
                  </button>

                  <div class="sg-tour-nav-center">
                    <span class="sg-progress-text">
                      {completed
                        ? `Completed (${totalSteps} of ${totalSteps})`
                        : `Step ${clampedIndex + 1} of ${totalSteps}`}
                    </span>

                    {totalSteps <= 10 ? (
                      <div class="sg-step-dots" role="group" aria-label="Jump to step">
                        {guide.steps.map((s, idx) => (
                          <button
                            key={s.id}
                            type="button"
                            class={
                              !completed && idx === clampedIndex
                                ? 'sg-step-dot sg-step-dot-active'
                                : 'sg-step-dot'
                            }
                            title={`Step ${idx + 1}: ${s.title}`}
                            aria-label={`Go to step ${idx + 1}: ${s.title}`}
                            aria-current={!completed && idx === clampedIndex ? 'step' : undefined}
                            onClick={() => goToStep(idx)}
                          />
                        ))}
                      </div>
                    ) : (
                      <label class="sg-step-jump-wrap">
                        <span class="visually-hidden">Jump to step</span>
                        <select
                          class="sg-select sg-step-jump-select"
                          aria-label="Jump to step"
                          value={completed ? totalSteps - 1 : clampedIndex}
                          onChange={e =>
                            goToStep(Number((e.currentTarget as HTMLSelectElement).value))
                          }
                        >
                          {guide.steps.map((s, idx) => (
                            <option key={s.id} value={idx}>
                              {idx + 1}. {s.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>

                  <button
                    type="button"
                    class="sg-btn sg-btn-primary sg-tour-nav-btn"
                    onClick={() => goToStep(completed ? 0 : clampedIndex + 1)}
                  >
                    {completed
                      ? 'Replay'
                      : clampedIndex === totalSteps - 1
                        ? 'Finish'
                        : 'Next Step'}
                  </button>
                </div>
              ) : (
                <div class="sg-preview-bar-center">
                  <span class="sg-topbar-count">
                    {totalSteps} {totalSteps === 1 ? 'step' : 'steps'}
                  </span>
                  {totalTasks > 0 ? (
                    <span class="sg-task-progress-pill">
                      {doneTasks}/{totalTasks} checked
                    </span>
                  ) : null}
                </div>
              )}

              <div class="sg-preview-bar-right sg-controls">
                <button
                  type="button"
                  class={
                    effectiveFullscreen
                      ? 'sg-btn sg-btn-ghost sg-tour-nav-btn sg-fs-exit-btn'
                      : 'sg-btn sg-btn-ghost sg-fs-icon-btn'
                  }
                  aria-pressed={effectiveFullscreen}
                  aria-label={effectiveFullscreen ? 'Exit full screen preview' : 'Full screen preview'}
                  title={effectiveFullscreen ? 'Exit full screen (Esc)' : 'Full screen preview (F)'}
                  onClick={handleFullscreenToggle}
                >
                  {effectiveFullscreen ? (
                    <>
                      <IconMinimize size={15} />
                      <span>Exit</span>
                    </>
                  ) : (
                    <IconMaximize size={15} />
                  )}
                </button>
              </div>
            </div>
            {mode === 'tour' && totalSteps > 0 ? (
              <progress
                class="sg-progress-bar sg-tour-nav-progress"
                max={totalSteps}
                value={progressValue}
                aria-label="Guide progress"
              />
            ) : null}
          </nav>
        )}
      </div>

      {!standalone && printTitleHeader ? (
        <header class="sg-print-doc-head">
          {safeBrandLogo ? (
            <img src={safeBrandLogo} alt="" class="sg-viewer-brand-logo" draggable={false} />
          ) : null}
          <div>
            <h1>{guide.title}</h1>
            {guide.subtitle ? <p>{guide.subtitle}</p> : null}
            <div class="sg-print-doc-meta">
              {guide.author ? <span>By {guide.author}</span> : null}
              <span>
                {totalSteps} {totalSteps === 1 ? 'step' : 'steps'}
              </span>
              {formattedUpdated ? <span>Updated {formattedUpdated}</span> : null}
            </div>
          </div>
        </header>
      ) : null}

      <main id="sg-main-content" class="sg-main" tabindex={-1}>
        {totalSteps === 0 ? (
          <section class="sg-empty-state">
            <h2>No steps in this guide yet</h2>
            <p>Add screenshots, notes, code blocks, or diagrams in Step Guide Studio.</p>
          </section>
        ) : mode === 'tour' ? (
          <section class="sg-tour-container" aria-label="Interactive walkthrough">
            {completed ? (
              <div class="sg-complete-card">
                <div class="sg-complete-badge" aria-hidden="true">
                  ✓
                </div>
                <h2 ref={completeHeadingRef} tabIndex={-1}>
                  Walkthrough Complete
                </h2>
                <p>
                  You finished all {totalSteps} steps of <strong>{guide.title}</strong>.
                </p>
                {totalTasks > 0 ? (
                  <p class="sg-complete-tasks">
                    Checklist progress: <strong>{doneTasks} of {totalTasks}</strong> completed.
                  </p>
                ) : null}
                <div class="sg-complete-actions">
                  {safeBrandCta ? (
                    <a
                      href={safeBrandCta.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="sg-btn sg-btn-primary"
                      style={{ textDecoration: 'none' }}
                    >
                      {safeBrandCta.label}
                    </a>
                  ) : null}
                  <button
                    type="button"
                    class={safeBrandCta ? 'sg-btn sg-btn-ghost' : 'sg-btn sg-btn-primary'}
                    onClick={() => goToStep(0)}
                  >
                    Replay Tour
                  </button>
                  <button
                    type="button"
                    class="sg-btn sg-btn-ghost"
                    onClick={() => setMode('guide')}
                  >
                    View Scrollable Guide
                  </button>
                </div>
              </div>
            ) : currentStep ? (
              <article ref={tourCardRef} class="sg-tour-card">
                <div class="sg-step-head">
                  <span class="sg-step-pill">Step {clampedIndex + 1}</span>
                  <h2 ref={stepHeadingRef} class="sg-step-title" tabIndex={-1}>
                    {currentStep.title}
                  </h2>
                </div>

                {currentStep.bodyMarkdown ? (
                  <SafeMarkdownView
                    markdown={currentStep.bodyMarkdown}
                    onCopyCode={handleCopyCode}
                    interactiveChecklists={true}
                    checklistScope={currentStep.id}
                    checkedOverrides={checkedOverrides}
                    onToggleChecklistItem={handleToggleChecklistItem}
                  />
                ) : null}

                <CalloutBanner step={currentStep} />

                <StepMediaStage
                  step={currentStep}
                  stepNumber={clampedIndex + 1}
                  frameStyle={guide.frameStyle}
                  interactive={true}
                  nudgeHotspot={nudgeHotspot}
                  onHotspotClick={advance => {
                    if (advance) {
                      goToStep(clampedIndex + 1);
                    }
                  }}
                  onStageBackgroundClick={
                    currentStep.annotations.some(a => a.type === 'hotspot')
                      ? triggerNudge
                      : undefined
                  }
                  onCopyCode={handleCopyCode}
                  onOpenLightbox={openLightbox}
                />

                <StepWidgetsView
                  step={currentStep}
                  interactive={true}
                  checkedOverrides={checkedOverrides}
                  onToggleChecklistItem={handleToggleChecklistItem}
                  onCopyText={handleCopyCode}
                />

                <StepMetaStrip step={currentStep} onOpenFileRef={onOpenFileRef} />

                {currentStep.choices && currentStep.choices.length > 0 ? (
                  <div class="sg-choice-group" role="group" aria-label="Choose next path">
                    <span class="sg-choice-heading">Choose your path:</span>
                    <div class="sg-choice-buttons">
                      {currentStep.choices.map(ch => {
                        const targetIdx = guide.steps.findIndex(s => s.id === ch.targetStepId);
                        if (targetIdx < 0) return null;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            class="sg-choice-btn"
                            onClick={() => goToChoiceTarget(ch.targetStepId)}
                          >
                            <span class="sg-choice-label">{ch.label}</span>
                            <span class="sg-choice-target" aria-hidden="true">
                              Step {targetIdx + 1} →
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </article>
            ) : null}
          </section>
        ) : (
          <div class="sg-guide-view">
            {totalSteps >= 4 ? (
              <details class="sg-guide-toc" open={totalSteps <= 10}>
                <summary class="sg-guide-toc-summary">
                  Jump to step ({totalSteps} steps)
                </summary>
                <nav aria-label="Guide table of contents">
                  <ol class="sg-guide-toc-list">
                    {guide.steps.map((step, idx) => (
                      <li key={step.id}>
                        <a href={`#step-${step.id}`} class="sg-guide-toc-link">
                          <span class="sg-toc-num">{idx + 1}</span>
                          <span class="sg-toc-title">{step.title}</span>
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>
              </details>
            ) : null}

            <ol class="sg-guide-list">
              {guide.steps.map((step, idx) => (
                <li key={step.id} id={`step-${step.id}`} class="sg-guide-step-card">
                  <div class="sg-step-head">
                    <span class="sg-step-pill">Step {idx + 1}</span>
                    <h2 class="sg-step-title">{step.title}</h2>
                  </div>
                  {step.bodyMarkdown ? (
                    <SafeMarkdownView
                      markdown={step.bodyMarkdown}
                      onCopyCode={handleCopyCode}
                      interactiveChecklists={true}
                      checklistScope={step.id}
                      checkedOverrides={checkedOverrides}
                      onToggleChecklistItem={handleToggleChecklistItem}
                    />
                  ) : null}
                  <CalloutBanner step={step} />
                  <StepMediaStage
                    step={step}
                    stepNumber={idx + 1}
                    frameStyle={guide.frameStyle}
                    interactive={false}
                    onCopyCode={handleCopyCode}
                    onOpenLightbox={openLightbox}
                  />
                  <StepWidgetsView
                    step={step}
                    interactive={true}
                    checkedOverrides={checkedOverrides}
                    onToggleChecklistItem={handleToggleChecklistItem}
                    onCopyText={handleCopyCode}
                  />
                  <StepMetaStrip step={step} onOpenFileRef={onOpenFileRef} />
                  {step.choices && step.choices.length > 0 ? (
                    <div class="sg-choice-guide-strip">
                      <strong>Next paths:</strong>{' '}
                      {step.choices.map((ch, cIdx) => {
                        const targetIdx = guide.steps.findIndex(s => s.id === ch.targetStepId);
                        if (targetIdx < 0) return null;
                        return (
                          <span key={ch.id}>
                            {cIdx > 0 ? ' · ' : ''}
                            <a href={`#step-${ch.targetStepId}`} class="sg-md-link">
                              {ch.label} (Step {targetIdx + 1})
                            </a>
                          </span>
                        );
                      })}
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        )}
      </main>

      {!guide.brand?.hideAttribution ? (
        <footer class="sg-footer">
          {guide.brand?.footerText ? <span>{guide.brand.footerText} · </span> : null}
          <span>
            Created offline with{' '}
            <a
              href="https://stepguide.studio"
              target="_blank"
              rel="noopener noreferrer"
              class="sg-footer-link"
            >
              Step Guide Studio
            </a>{' '}
            - zero cloud uploads.
          </span>
        </footer>
      ) : guide.brand.footerText ? (
        <footer class="sg-footer">
          <span>{guide.brand.footerText}</span>
        </footer>
      ) : null}

      {/* Full-size Screenshot Lightbox Dialog */}
      <dialog
        ref={lightboxDialogRef}
        class="sg-lightbox-dialog"
        aria-label={
          lightboxTarget
            ? `Full-size preview: Step ${lightboxTarget.stepNumber} - ${lightboxTarget.step.title}`
            : 'Full-size screenshot preview'
        }
        onClose={() => setLightboxTarget(null)}
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        {lightboxTarget ? (
          <div class="sg-lightbox-content">
            <div class="sg-lightbox-bar">
              <div class="sg-lightbox-title">
                <span class="sg-step-pill">Step {lightboxTarget.stepNumber}</span>
                <strong>{lightboxTarget.step.title}</strong>
              </div>
              <form method="dialog">
                <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs">
                  Close (Esc)
                </button>
              </form>
            </div>
            <div class="sg-lightbox-stage">
              <StepMediaStage
                step={lightboxTarget.step}
                stepNumber={lightboxTarget.stepNumber}
                frameStyle="none"
                interactive={false}
                inLightbox={true}
              />
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
