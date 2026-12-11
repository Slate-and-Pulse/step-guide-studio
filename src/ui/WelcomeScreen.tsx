import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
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
  IconInstallApp,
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
  showInstallButton?: boolean;
  showInstallBanner?: boolean;
  onInstallApp?: () => void;
  onDismissInstallBanner?: () => void;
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
  showInstallButton = false,
  showInstallBanner = false,
  onInstallApp,
  onDismissInstallBanner,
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
  const [hubTab, setHubTab] = useState<'examples' | 'templates'>('examples');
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
              100% Offline · No account · Zero cloud uploads
            </span>
          )}
        </div>
        <div class="sg-welcome-theme-row" role="group" aria-label="Guides, install, theme, and Pro">
          {showInstallButton && onInstallApp ? (
            <button
              type="button"
              class="sg-install-header-btn sg-welcome-install-btn"
              data-testid="welcome-install-btn"
              aria-label="Install Step Guide Studio app"
              title="Install Step Guide Studio locally for offline use"
              onClick={onInstallApp}
            >
              <IconInstallApp size={14} />
              <span class="sg-install-header-label">Install</span>
            </button>
          ) : null}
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
            class={
              isPro
                ? 'sg-btn sg-btn-ghost sg-btn-xs sg-pro-top-btn sg-pro-top-active'
                : 'sg-btn sg-btn-secondary sg-btn-xs sg-pro-top-btn'
            }
            onClick={onOpenProDialog}
          >
            <IconSparkles size={13} />
            <span>{isPro ? 'Pro Active' : 'Get Pro'}</span>
          </button>
          {THEME_LIST.map(t => {
            const isProTheme = !isPro && t.id === 'warm-editorial';
            return (
              <button
                key={t.id}
                type="button"
                class={
                  activeThemeId === t.id
                    ? 'sg-welcome-theme-dot sg-welcome-theme-dot-active'
                    : 'sg-welcome-theme-dot'
                }
                aria-label={isProTheme ? `${t.label} (Pro)` : t.label}
                aria-pressed={activeThemeId === t.id}
                title={isProTheme ? `Theme: ${t.label} (Pro)` : `Theme: ${t.label}`}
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
            );
          })}
        </div>
      </header>

      {showInstallBanner && onInstallApp && onDismissInstallBanner ? (
        <div
          class="sg-install-strip sg-install-strip-welcome"
          role="region"
          aria-label="Install Step Guide Studio locally"
          data-testid="install-recommend-strip"
        >
          <span class="sg-install-strip-copy">
            <IconInstallApp size={15} />
            <span class="sg-install-strip-text">
              Install Step Guide Studio locally for instant offline access and a dedicated app
              window.
            </span>
          </span>
          <div class="sg-install-strip-actions">
            <button
              type="button"
              class="sg-btn sg-btn-primary sg-btn-xs"
              data-testid="install-strip-btn"
              onClick={onInstallApp}
            >
              Install App
            </button>
            <button
              type="button"
              class="sg-btn sg-btn-ghost sg-btn-xs"
              aria-label="Dismiss install recommendation"
              data-testid="dismiss-install-strip-btn"
              onClick={onDismissInstallBanner}
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}

      {bannerError ? (
        <div
          class="sg-banner-error"
          role="alert"
          style={{ maxWidth: '1020px', margin: '0 auto 12px' }}
        >
          <span>{bannerError}</span>
          <button type="button" class="sg-btn sg-btn-ghost sg-btn-xs" onClick={onDismissError}>
            Dismiss
          </button>
        </div>
      ) : null}

      <main class="sg-welcome-main">
        <section class="sg-welcome-hero" aria-labelledby="sg-welcome-heading">
          <div class="sg-welcome-hero-grid">
            <div class="sg-welcome-hero-copy">
              <div class="sg-welcome-brand-row">
                <BrandLogoMark size={44} decorative={true} gradId="sg-welcome-orange" />
                <div>
                  <h1 id="sg-welcome-heading" class="sg-welcome-title">
                    Step Guide Studio
                  </h1>
                  <p class="sg-welcome-subtitle">
                    Turn screenshots and notes into clickable step-by-step walkthroughs privately on
                    your device.
                  </p>
                </div>
              </div>

              <div class="sg-welcome-primary-cta-row">
                <button
                  type="button"
                  class="sg-btn sg-btn-primary sg-welcome-cta-btn"
                  onClick={onStartBlank}
                >
                  <IconEdit size={16} />
                  <span>New Blank Guide</span>
                </button>
                <button
                  type="button"
                  class="sg-btn sg-btn-secondary sg-welcome-cta-btn"
                  onClick={() => onLoadDemo(featuredDemo, 'edit')}
                >
                  <IconSparkles size={16} />
                  <span>Explore Interactive Demo</span>
                </button>
              </div>

              <div class="sg-welcome-import-strip" role="group" aria-label="Import or open files">
                <button
                  type="button"
                  class="sg-welcome-util-btn"
                  onClick={onUploadScreenshot}
                >
                  <IconImage size={14} />
                  <span>Start from Screenshot</span>
                </button>
                <button
                  type="button"
                  class="sg-welcome-util-btn"
                  onClick={onImportZipBundle}
                >
                  <IconFolderOpen size={14} />
                  <span>Import .zip Bundle</span>
                </button>
                <button
                  type="button"
                  class="sg-welcome-util-btn"
                  onClick={onOpenProjectFile}
                >
                  <IconFolderOpen size={14} />
                  <span>Open Saved Guide</span>
                </button>
              </div>

              <p class="sg-welcome-shortcut-hint">
                Or press <kbd>Ctrl</kbd>+<kbd>V</kbd> to paste a screenshot, or drop a{' '}
                <code>.stepguide</code> / <code>.zip</code> file anywhere.
              </p>
            </div>

            <button
              type="button"
              class="sg-welcome-spotlight"
              onClick={() => onLoadDemo(featuredDemo, 'preview')}
              title="Click to try the live interactive HTML tour preview"
            >
              <div class="sg-welcome-spotlight-head">
                <span class="sg-welcome-spotlight-badge">Single-File Interactive HTML</span>
                <span class="sg-welcome-spotlight-meta">~1 MB · Works Offline</span>
              </div>
              <svg
                viewBox="0 0 320 158"
                class="sg-welcome-spotlight-svg"
                role="img"
                aria-label="Preview of an offline clickable HTML walkthrough with pulsing step target and blurred sensitive text"
              >
                <rect x="2" y="2" width="316" height="154" rx="10" fill="var(--sg-surface)" stroke="var(--sg-border)" stroke-width="1.5" />
                <rect x="2" y="2" width="316" height="24" rx="10" fill="var(--sg-surface-muted)" />
                <rect x="2" y="16" width="316" height="10" fill="var(--sg-surface-muted)" />
                <circle cx="16" cy="14" r="3.2" fill="#ef4444" />
                <circle cx="27" cy="14" r="3.2" fill="#f59e0b" />
                <circle cx="38" cy="14" r="3.2" fill="#10b981" />
                <rect x="52" y="8" width="142" height="12" rx="6" fill="var(--sg-surface)" stroke="var(--sg-border)" />
                <text x="60" y="16.8" font-size="7.5" font-family="ui-monospace, monospace" fill="var(--sg-text-muted)">expense-guide.html</text>
                <rect x="242" y="7.5" width="66" height="13" rx="6.5" fill="var(--sg-accent)" fill-opacity="0.16" />
                <text x="275" y="16.5" text-anchor="middle" font-size="7.5" font-weight="700" font-family="system-ui, sans-serif" fill="var(--sg-accent)">Tour Mode</text>

                {/* Mini app sidebar & main canvas */}
                <rect x="14" y="36" width="56" height="96" rx="6" fill="var(--sg-bg)" stroke="var(--sg-border)" />
                <rect x="22" y="46" width="34" height="6" rx="3" fill="var(--sg-border)" />
                <rect x="22" y="58" width="40" height="10" rx="4" fill="var(--sg-accent)" fill-opacity="0.2" />
                <rect x="22" y="74" width="32" height="6" rx="3" fill="var(--sg-border)" />
                <rect x="22" y="86" width="36" height="6" rx="3" fill="var(--sg-border)" />

                {/* Main mock card with blurred PII + pulsing click hotspot */}
                <rect x="80" y="36" width="226" height="96" rx="6" fill="var(--sg-bg)" stroke="var(--sg-border)" />
                <rect x="92" y="47" width="84" height="8" rx="4" fill="var(--sg-text)" fill-opacity="0.72" />
                {/* Blurred private field */}
                <rect x="218" y="45" width="76" height="13" rx="4" fill="var(--sg-amber)" fill-opacity="0.18" stroke="var(--sg-amber)" stroke-dasharray="3 2" />
                <text x="256" y="54" text-anchor="middle" font-size="7" font-weight="700" font-family="system-ui, sans-serif" fill="var(--sg-amber)">PII BLURRED</text>

                {/* Target button + pulsing numbered hotspot */}
                <rect x="92" y="68" width="112" height="24" rx="6" fill="var(--sg-accent)" fill-opacity="0.15" stroke="var(--sg-accent)" />
                <text x="104" y="83" font-size="8.5" font-weight="700" font-family="system-ui, sans-serif" fill="var(--sg-text)">+ New Expense</text>
                <circle cx="196" cy="80" r="14" fill="var(--sg-hotspot)" fill-opacity="0.22" />
                <circle cx="196" cy="80" r="9" fill="var(--sg-hotspot)" stroke="#ffffff" stroke-width="1.8" />
                <text x="196" y="83.2" text-anchor="middle" font-size="9" font-weight="800" font-family="system-ui, sans-serif" fill="#ffffff">1</text>

                {/* Callout pill */}
                <rect x="214" y="71" width="80" height="18" rx="9" fill="#0f172a" />
                <text x="254" y="82.5" text-anchor="middle" font-size="7.5" font-weight="700" font-family="system-ui, sans-serif" fill="#ffffff">Click to advance</text>

                {/* Progress bar footer */}
                <rect x="92" y="106" width="202" height="14" rx="5" fill="var(--sg-surface)" stroke="var(--sg-border)" />
                <rect x="98" y="111.5" width="78" height="3" rx="1.5" fill="var(--sg-accent)" />
                <rect x="176" y="111.5" width="44" height="3" rx="1.5" fill="var(--sg-border)" />
                <text x="288" y="115.5" text-anchor="end" font-size="7" font-weight="700" font-family="system-ui, sans-serif" fill="var(--sg-text-muted)">Step 1 / 8</text>
                <text x="160" y="148" text-anchor="middle" font-size="8" font-weight="600" font-family="system-ui, sans-serif" fill="var(--sg-accent)">Preview live interactive tour →</text>
              </svg>
            </button>
          </div>

          <ol class="sg-welcome-intro-strip" aria-label="Distinctive features">
            <li class="sg-welcome-intro-step sg-welcome-pillar-featured">
              <span class="sg-welcome-intro-num" aria-hidden="true">1</span>
              <div>
                <strong>Interactive HTML Export</strong>
                <span>One offline .html file readers click through like a live app.</span>
              </div>
            </li>
            <li class="sg-welcome-intro-step">
              <span class="sg-welcome-intro-num" aria-hidden="true">2</span>
              <div>
                <strong>Permanent Privacy Blur</strong>
                <span>Redactions overwrite pixels locally before anything is shared.</span>
              </div>
            </li>
            <li class="sg-welcome-intro-step">
              <span class="sg-welcome-intro-num" aria-hidden="true">3</span>
              <div>
                <strong>One Guide, Every Format</strong>
                <span>Export HTML, PDF, Word, PowerPoint, Video, or Markdown offline.</span>
              </div>
            </li>
          </ol>
        </section>

        {savedGuides.length > 0 ? (
          <section class="sg-welcome-recent-bar" aria-labelledby="sg-welcome-recent-heading">
            <div class="sg-welcome-section-head">
              <h2 id="sg-welcome-recent-heading" class="sg-welcome-section-title">
                <IconFolderOpen size={14} />
                <span>Continue Working</span>
              </h2>
              <span class="sg-welcome-section-hint">Saved locally in this browser</span>
            </div>
            <div class="sg-welcome-recent-rail">
              {savedGuides.slice(0, 6).map(item => (
                <button
                  key={item.id}
                  type="button"
                  class="sg-welcome-recent-chip"
                  onClick={() => onOpenSavedGuide(item.id)}
                >
                  <strong class="sg-welcome-recent-name">{item.title}</strong>
                  <span class="sg-welcome-recent-meta">
                    {item.stepCount} {item.stepCount === 1 ? 'step' : 'steps'} ·{' '}
                    {item.updatedAt.slice(0, 10)}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <section class="sg-welcome-hub" aria-label="Example guides and starter templates">
          <div class="sg-welcome-hub-head">
            <div class="sg-welcome-hub-tabs" role="tablist" aria-label="Browse examples or templates">
              <button
                type="button"
                role="tab"
                aria-selected={hubTab === 'examples'}
                class={
                  hubTab === 'examples'
                    ? 'sg-welcome-tab sg-welcome-tab-active'
                    : 'sg-welcome-tab'
                }
                onClick={() => setHubTab('examples')}
              >
                <IconPlay size={13} />
                <span>Example Guides</span>
                <span class="sg-welcome-tab-count">{STARTER_DEMOS.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={hubTab === 'templates'}
                class={
                  hubTab === 'templates'
                    ? 'sg-welcome-tab sg-welcome-tab-active'
                    : 'sg-welcome-tab'
                }
                onClick={() => setHubTab('templates')}
              >
                <IconTemplates size={13} />
                <span>Starter Templates</span>
                <span class="sg-welcome-tab-count">{WORKFLOW_TEMPLATES.length}</span>
              </button>
            </div>
            <span class="sg-welcome-section-hint">
              {hubTab === 'examples'
                ? 'Try finished guides in Tour mode or open them in the editor'
                : 'Ready-to-fill structures for SOPs, onboarding, and how-tos'}
            </span>
          </div>

          {hubTab === 'examples' ? (
            <div class="sg-welcome-examples-grid" role="tabpanel">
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
                      class="sg-btn sg-btn-secondary sg-btn-xs"
                      onClick={() => onLoadDemo(demo, 'preview')}
                    >
                      <IconPlay size={12} />
                      <span>Preview Tour</span>
                    </button>
                    <button
                      type="button"
                      class="sg-btn sg-btn-ghost sg-btn-xs"
                      onClick={() => onLoadDemo(demo, 'edit')}
                    >
                      <IconEdit size={12} />
                      <span>Open in Editor</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div class="sg-welcome-templates-grid" role="tabpanel">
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
          )}
        </section>

        <section
          class="sg-welcome-learn-bar"
          aria-labelledby="sg-welcome-guides-heading"
          data-testid="welcome-help-guides"
        >
          <div class="sg-welcome-section-head">
            <h2 id="sg-welcome-guides-heading" class="sg-welcome-section-title">
              <IconBookOpen size={14} />
              <span>Quick App Guides</span>
            </h2>
            <span class="sg-welcome-section-hint">2-minute interactive walkthroughs</span>
          </div>
          <div class="sg-welcome-guides-strip">
            {BUILT_IN_HELP_GUIDES.map(item => (
              <button
                key={item.id}
                type="button"
                class="sg-welcome-guide-card"
                data-testid={`welcome-guide-${item.id}`}
                title={item.summary}
                onClick={() => onOpenHelpGuide(item.id)}
              >
                <strong>{item.title}</strong>
                <span class="sg-template-badge">{item.badge}</span>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
