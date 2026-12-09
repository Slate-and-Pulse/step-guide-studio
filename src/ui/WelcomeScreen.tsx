import type { JSX } from 'preact';
import { STARTER_DEMOS } from '../core/demos.js';
import { BUILT_IN_HELP_GUIDES } from '../core/helpGuides.js';
import type { GuideThemeId, StepGuideV1 } from '../core/schema.js';
import { type GuideTemplate, WORKFLOW_TEMPLATES } from '../core/templates.js';
import { THEME_LIST } from '../core/themes.js';
import type { SavedGuideSummary } from '../web/localStore.js';
import { BrandLogoMark } from './BrandLogoMark.js';
import {
  IconBookOpen,
  IconEdit,
  IconFolderOpen,
  IconImage,
  IconPlay,
  IconSparkles,
  IconTemplates,
} from './Icons.js';

export interface WelcomeScreenProps {
  activeThemeId: GuideThemeId;
  savedGuides: SavedGuideSummary[];
  canReturnToGuide: boolean;
  isPro: boolean;
  bannerError: string | null;
  onDismissError: () => void;
  onSelectTheme: (themeId: GuideThemeId) => void;
  onOpenProDialog: () => void;
  onOpenHelpGuide: (guideId: string) => void;
  onStartBlank: () => void;
  onOpenProjectFile: () => void;
  onUploadScreenshot: () => void;
  onImportZipBundle: () => void;
  onLoadTemplate: (template: GuideTemplate) => void;
  onLoadDemo: (demo: StepGuideV1, mode: 'edit' | 'preview') => void;
  onOpenSavedGuide: (id: string) => void;
  onReturnToGuide: () => void;
}

export function WelcomeScreen({
  activeThemeId,
  savedGuides,
  canReturnToGuide,
  isPro,
  bannerError,
  onDismissError,
  onSelectTheme,
  onOpenProDialog,
  onOpenHelpGuide,
  onStartBlank,
  onOpenProjectFile,
  onUploadScreenshot,
  onImportZipBundle,
  onLoadTemplate,
  onLoadDemo,
  onOpenSavedGuide,
  onReturnToGuide,
}: WelcomeScreenProps): JSX.Element {
  const featuredDemo = STARTER_DEMOS[0]!;

  return (
    <div class="sg-welcome-screen" data-testid="welcome-screen">
      <header class="sg-welcome-topbar">
        <div class="sg-welcome-topbar-left">
          {canReturnToGuide ? (
            <button
              type="button"
              class="sg-btn sg-btn-ghost sg-btn-sm"
              onClick={onReturnToGuide}
            >
              Back to editor
            </button>
          ) : (
            <span class="sg-welcome-privacy-pill">
              Private on your device · No account needed · Shareable offline guides
            </span>
          )}
        </div>
        <div class="sg-welcome-theme-row" role="group" aria-label="Guides, theme, and Pro">
          <button
            type="button"
            class="sg-btn sg-btn-ghost sg-btn-xs"
            data-testid="welcome-open-guides-btn"
            onClick={() => onOpenHelpGuide(BUILT_IN_HELP_GUIDES[0]!.id)}
          >
            <IconBookOpen size={13} />
            <span>How It Works</span>
          </button>
          <button
            type="button"
            class={isPro ? 'sg-btn sg-btn-ghost sg-btn-xs sg-pro-top-btn sg-pro-top-active' : 'sg-btn sg-btn-secondary sg-btn-xs sg-pro-top-btn'}
            onClick={onOpenProDialog}
          >
            <IconSparkles size={13} />
            <span>{isPro ? 'Pro Active' : 'Get Pro'}</span>
          </button>
          {THEME_LIST.map(t => (
            <button
              key={t.id}
              type="button"
              class={
                activeThemeId === t.id
                  ? 'sg-welcome-theme-dot sg-welcome-theme-dot-active'
                  : 'sg-welcome-theme-dot'
              }
              aria-label={t.label}
              aria-pressed={activeThemeId === t.id}
              title={`Theme: ${t.label}`}
              onClick={() => onSelectTheme(t.id)}
            >
              <span
                class="sg-theme-chip-swatch"
                aria-hidden="true"
                style={{
                  background: `linear-gradient(135deg, ${t.vars['--sg-surface']} 50%, ${t.vars['--sg-accent']} 50%)`,
                }}
              />
            </button>
          ))}
        </div>
      </header>

      {bannerError ? (
        <div class="sg-banner-error" role="alert" style={{ maxWidth: '960px', margin: '0 auto 12px' }}>
          <span>{bannerError}</span>
          <button type="button" class="sg-btn sg-btn-ghost sg-btn-xs" onClick={onDismissError}>
            Dismiss
          </button>
        </div>
      ) : null}

      <main class="sg-welcome-main">
        <section class="sg-welcome-hero" aria-labelledby="sg-welcome-heading">
          <div class="sg-welcome-brand-row">
            <BrandLogoMark size={44} decorative={true} gradId="sg-welcome-orange" />
            <div>
              <h1 id="sg-welcome-heading" class="sg-welcome-title">
                Step Guide Studio
              </h1>
              <p class="sg-welcome-subtitle">
                Create clear step-by-step guides, handbooks, and interactive click-through
                walkthroughs privately on your device - with permanent privacy blur before sharing.
              </p>
            </div>
          </div>

          <ol class="sg-welcome-intro-strip" aria-label="How Step Guide Studio works in 3 steps">
            <li class="sg-welcome-intro-step">
              <span class="sg-welcome-intro-num" aria-hidden="true">1</span>
              <div>
                <strong>Capture or import</strong>
                <span>Paste screenshots, add notes/code/SVG diagrams, or drop a Canva/Figma .zip bundle.</span>
              </div>
            </li>
            <li class="sg-welcome-intro-step">
              <span class="sg-welcome-intro-num" aria-hidden="true">2</span>
              <div>
                <strong>Annotate &amp; protect</strong>
                <span>Place click hotspots, arrows, interactive widgets, and permanently baked privacy blur.</span>
              </div>
            </li>
            <li class="sg-welcome-intro-step">
              <span class="sg-welcome-intro-num" aria-hidden="true">3</span>
              <div>
                <strong>Share offline</strong>
                <span>Export one self-contained interactive HTML file, PDF, Word, PowerPoint, or Markdown.</span>
              </div>
            </li>
          </ol>

          <div class="sg-welcome-actions">
            <button
              type="button"
              class="sg-welcome-action-card sg-welcome-action-primary"
              onClick={onStartBlank}
            >
              <span class="sg-welcome-action-icon" aria-hidden="true">
                <IconEdit size={18} />
              </span>
              <span class="sg-welcome-action-copy">
                <strong>New Blank Guide</strong>
                <span>Start fresh or press Ctrl+V to paste a screenshot</span>
              </span>
            </button>

            <button
              type="button"
              class="sg-welcome-action-card"
              onClick={onUploadScreenshot}
            >
              <span class="sg-welcome-action-icon" aria-hidden="true">
                <IconImage size={18} />
              </span>
              <span class="sg-welcome-action-copy">
                <strong>Start from Screenshot</strong>
                <span>Pick images (PNG, JPG, WebP, SVG) from your computer</span>
              </span>
            </button>

            <button
              type="button"
              class="sg-welcome-action-card sg-welcome-action-wide"
              onClick={onImportZipBundle}
            >
              <span class="sg-welcome-action-icon" aria-hidden="true">
                <IconFolderOpen size={18} />
              </span>
              <span class="sg-welcome-action-copy">
                <strong>Import Image Bundle (.zip)</strong>
                <span>Turn Canva or Figma multi-page exports into ordered steps</span>
              </span>
            </button>

            <button
              type="button"
              class="sg-welcome-action-card"
              onClick={onOpenProjectFile}
            >
              <span class="sg-welcome-action-icon" aria-hidden="true">
                <IconFolderOpen size={18} />
              </span>
              <span class="sg-welcome-action-copy">
                <strong>Open Saved Guide</strong>
                <span>Resume a .stepguide file or drop one anywhere here</span>
              </span>
            </button>

            <button
              type="button"
              class="sg-welcome-action-card"
              onClick={() => onLoadDemo(featuredDemo, 'edit')}
            >
              <span class="sg-welcome-action-icon" aria-hidden="true">
                <IconSparkles size={18} />
              </span>
              <span class="sg-welcome-action-copy">
                <strong>Explore Interactive Demo</strong>
                <span>Try the 8-step travel expense guide with click targets &amp; privacy blur</span>
              </span>
            </button>
          </div>
        </section>

        <section
          class="sg-welcome-section"
          aria-labelledby="sg-welcome-guides-heading"
          data-testid="welcome-help-guides"
        >
          <div class="sg-welcome-section-head">
            <h2 id="sg-welcome-guides-heading" class="sg-welcome-section-title">
              <IconBookOpen size={14} />
              <span>Learn Step Guide Studio</span>
            </h2>
            <span class="sg-welcome-section-hint">
              Short interactive guides to sections and features
            </span>
          </div>
          <div class="sg-welcome-guides-grid">
            {BUILT_IN_HELP_GUIDES.map(item => (
              <button
                key={item.id}
                type="button"
                class="sg-welcome-list-card sg-welcome-guide-card"
                data-testid={`welcome-guide-${item.id}`}
                onClick={() => onOpenHelpGuide(item.id)}
              >
                <div class="sg-welcome-list-card-top">
                  <strong>{item.title}</strong>
                  <span class="sg-template-badge">{item.badge}</span>
                </div>
                <span class="sg-welcome-list-card-meta">{item.summary}</span>
              </button>
            ))}
          </div>
        </section>

        {savedGuides.length > 0 ? (
          <section class="sg-welcome-section" aria-labelledby="sg-welcome-recent-heading">
            <div class="sg-welcome-section-head">
              <h2 id="sg-welcome-recent-heading" class="sg-welcome-section-title">
                <IconFolderOpen size={14} />
                <span>Your Recent Guides</span>
              </h2>
              <span class="sg-welcome-section-hint">Saved privately in this browser</span>
            </div>
            <div class="sg-welcome-recent-grid">
              {savedGuides.slice(0, 6).map(item => (
                <button
                  key={item.id}
                  type="button"
                  class="sg-welcome-list-card"
                  onClick={() => onOpenSavedGuide(item.id)}
                >
                  <div class="sg-welcome-list-card-top">
                    <strong>{item.title}</strong>
                    <span class="sg-template-badge">
                      {item.stepCount} {item.stepCount === 1 ? 'step' : 'steps'}
                    </span>
                  </div>
                  <span class="sg-welcome-list-card-meta">
                    Updated {item.updatedAt.slice(0, 10)}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <div class="sg-welcome-columns">
          <section class="sg-welcome-section" aria-labelledby="sg-welcome-templates-heading">
            <div class="sg-welcome-section-head">
              <h2 id="sg-welcome-templates-heading" class="sg-welcome-section-title">
                <IconTemplates size={14} />
                <span>Starter Templates</span>
              </h2>
              <span class="sg-welcome-section-hint">Ready-to-fill outlines</span>
            </div>
            <div class="sg-welcome-stack">
              {WORKFLOW_TEMPLATES.map(tpl => (
                <button
                  key={tpl.id}
                  type="button"
                  class="sg-welcome-list-card"
                  onClick={() => onLoadTemplate(tpl)}
                >
                  <div class="sg-welcome-list-card-top">
                    <strong>{tpl.name}</strong>
                    <span class="sg-template-badge">{tpl.badge}</span>
                  </div>
                  <span class="sg-welcome-list-card-meta">{tpl.summary}</span>
                </button>
              ))}
            </div>
          </section>

          <section class="sg-welcome-section" aria-labelledby="sg-welcome-demos-heading">
            <div class="sg-welcome-section-head">
              <h2 id="sg-welcome-demos-heading" class="sg-welcome-section-title">
                <IconPlay size={14} />
                <span>Example Guides</span>
              </h2>
              <span class="sg-welcome-section-hint">See finished guides in action</span>
            </div>
            <div class="sg-welcome-stack">
              {STARTER_DEMOS.map(demo => (
                <div key={demo.id} class="sg-welcome-demo-card">
                  <div class="sg-welcome-list-card-top">
                    <strong>{demo.title}</strong>
                    <span class="sg-template-badge">{demo.steps.length} steps</span>
                  </div>
                  <p class="sg-welcome-list-card-meta">{demo.subtitle}</p>
                  <div class="sg-welcome-demo-actions">
                    <button
                      type="button"
                      class="sg-btn sg-btn-ghost sg-btn-xs"
                      onClick={() => onLoadDemo(demo, 'preview')}
                    >
                      <IconPlay size={12} />
                      <span>Preview Tour</span>
                    </button>
                    <button
                      type="button"
                      class="sg-btn sg-btn-secondary sg-btn-xs"
                      onClick={() => onLoadDemo(demo, 'edit')}
                    >
                      <IconEdit size={12} />
                      <span>Open in Editor</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <footer class="sg-welcome-footer">
          <span>
            Tip: Paste a screenshot with <kbd>Ctrl</kbd>+<kbd>V</kbd> or drag a{' '}
            <code>.stepguide</code> file or <code>.zip</code> image bundle anywhere on this screen to begin immediately.
          </span>
        </footer>
      </main>
    </div>
  );
}
