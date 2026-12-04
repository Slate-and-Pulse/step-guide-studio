import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type {
  GuideThemeId,
  StepFileRef,
  StepGuideV1,
  StepItem,
  ViewMode,
} from '../core/schema.js';
import { GUIDE_THEMES, THEME_LIST, getThemeCssVars } from '../core/themes.js';
import { SafeMarkdownView } from '../ui/SafeMarkdownView.js';
import { StepMediaStage } from './StepMediaStage.js';

export interface ViewerAppProps {
  guide: StepGuideV1;
  initialMode?: ViewMode;
  standalone?: boolean;
  canPrint?: boolean;
  onCopyText?: (text: string) => Promise<boolean>;
  onOpenFileRef?: (fileRef: StepFileRef) => void;
}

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
  onCopyText,
  onOpenFileRef,
}: ViewerAppProps): JSX.Element {
  const [mode, setMode] = useState<ViewMode>(initialMode ?? guide.defaultViewMode);
  const [themeId, setThemeId] = useState<GuideThemeId>(guide.theme);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [completed, setCompleted] = useState<boolean>(false);
  const [nudgeHotspot, setNudgeHotspot] = useState<boolean>(false);
  const [liveMessage, setLiveMessage] = useState<string>('');
  const nudgeTimerRef = useRef<number | undefined>(undefined);
  const tourCardRef = useRef<HTMLElement | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const completeHeadingRef = useRef<HTMLHeadingElement | null>(null);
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
  }, [guide.id, guide.theme, guide.defaultViewMode, initialMode]);

  const goToStep = (nextIndex: number) => {
    if (totalSteps === 0) return;
    pendingFocusRef.current = true;
    if (nextIndex >= totalSteps) {
      setCompleted(true);
      setLiveMessage(`Completed all ${totalSteps} steps of ${guide.title}.`);
      return;
    }
    const safeIdx = Math.max(0, Math.min(totalSteps - 1, nextIndex));
    setCompleted(false);
    setStepIndex(safeIdx);
    const target = guide.steps[safeIdx];
    if (target) {
      setLiveMessage(`Step ${safeIdx + 1} of ${totalSteps}: ${target.title}`);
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
    if (mode !== 'tour' || totalSteps === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          Boolean(target.closest('.sg-controls')))
      ) {
        return;
      }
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
  }, [mode, clampedIndex, completed, totalSteps]);

  const triggerNudge = () => {
    if (nudgeTimerRef.current) {
      window.clearTimeout(nudgeTimerRef.current);
    }
    setNudgeHotspot(true);
    setLiveMessage('Click the highlighted hotspot or press Next to continue.');
    nudgeTimerRef.current = window.setTimeout(() => setNudgeHotspot(false), 1400);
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

  return (
    <div
      class={standalone ? 'sg-viewer-shell' : 'sg-viewer-shell sg-viewer-embedded'}
      data-sg-theme={themeId}
      style={shellStyle}
    >
      <a href="#sg-main-content" class="sg-skip-link visually-hidden">
        Skip to walkthrough content
      </a>

      <div class="visually-hidden" aria-live="polite" aria-atomic="true">
        {liveMessage}
      </div>

      <header class={standalone ? 'sg-topbar' : 'sg-topbar sg-topbar-compact'}>
        {standalone ? (
          <div class="sg-title-group">
            <h1 class="sg-guide-title">{guide.title}</h1>
            {guide.subtitle ? <p class="sg-guide-subtitle">{guide.subtitle}</p> : null}
            <div class="sg-guide-meta">
              {guide.author ? <span>By {guide.author}</span> : null}
              <span>
                {totalSteps} {totalSteps === 1 ? 'step' : 'steps'}
              </span>
            </div>
          </div>
        ) : (
          <div class="sg-topbar-summary">
            <span class="sg-topbar-count">
              {totalSteps} {totalSteps === 1 ? 'step' : 'steps'}
            </span>
            {guide.subtitle ? (
              <span class="sg-topbar-sub">{guide.subtitle}</span>
            ) : null}
          </div>
        )}

        <nav class="sg-controls" aria-label="Walkthrough view and theme controls">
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

          {standalone ? (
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
          ) : null}

          {canPrint ? (
            <button type="button" class="sg-btn sg-btn-ghost" onClick={handlePrint}>
              Print / PDF
            </button>
          ) : null}
        </nav>
      </header>

      <main id="sg-main-content" class="sg-main" tabindex={-1}>
        {totalSteps === 0 ? (
          <section class="sg-empty-state">
            <h2>No steps in this guide yet</h2>
            <p>Add screenshots, notes, code blocks, or diagrams in Step Guide Studio.</p>
          </section>
        ) : mode === 'tour' ? (
          <section class="sg-tour-container" aria-label="Interactive walkthrough">
            <div class="sg-progress-row">
              <span class="sg-progress-text">
                {completed
                  ? `Completed (${totalSteps} of ${totalSteps})`
                  : `Step ${clampedIndex + 1} of ${totalSteps}`}
              </span>
              <progress
                class="sg-progress-bar"
                max={totalSteps}
                value={progressValue}
                aria-label="Walkthrough progress"
              />
            </div>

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
                <div class="sg-complete-actions">
                  <button
                    type="button"
                    class="sg-btn sg-btn-primary"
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
                />

                <StepMetaStrip step={currentStep} onOpenFileRef={onOpenFileRef} />

                <div class="sg-tour-footer">
                  <button
                    type="button"
                    class="sg-btn sg-btn-ghost"
                    disabled={clampedIndex === 0}
                    onClick={() => goToStep(clampedIndex - 1)}
                  >
                    Previous
                  </button>

                  <div class="sg-step-dots" role="navigation" aria-label="Jump to step">
                    {guide.steps.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        class={
                          idx === clampedIndex
                            ? 'sg-step-dot sg-step-dot-active'
                            : 'sg-step-dot'
                        }
                        aria-label={`Go to step ${idx + 1}: ${s.title}`}
                        aria-current={idx === clampedIndex ? 'step' : undefined}
                        onClick={() => goToStep(idx)}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    class="sg-btn sg-btn-primary"
                    onClick={() => goToStep(clampedIndex + 1)}
                  >
                    {clampedIndex === totalSteps - 1 ? 'Finish' : 'Next Step'}
                  </button>
                </div>
              </article>
            ) : null}
          </section>
        ) : (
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
                  />
                ) : null}
                <CalloutBanner step={step} />
                <StepMediaStage
                  step={step}
                  stepNumber={idx + 1}
                  frameStyle={guide.frameStyle}
                  interactive={false}
                  onCopyCode={handleCopyCode}
                />
                <StepMetaStrip step={step} onOpenFileRef={onOpenFileRef} />
              </li>
            ))}
          </ol>
        )}
      </main>

      {!guide.brand?.hideAttribution ? (
        <footer class="sg-footer">
          <span>
            {guide.brand?.footerText ||
              'Created offline with Step Guide Studio - zero cloud uploads.'}
          </span>
        </footer>
      ) : guide.brand.footerText ? (
        <footer class="sg-footer">
          <span>{guide.brand.footerText}</span>
        </footer>
      ) : null}
    </div>
  );
}
