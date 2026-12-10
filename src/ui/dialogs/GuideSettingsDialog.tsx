import type { JSX, RefObject } from 'preact';
import { type SavedBrandKit } from '../../core/brandKits.js';
import type {
  FrameStyle,
  GuideBrand,
  GuideThemeId,
  StepGuideV1,
  ViewMode,
} from '../../core/schema.js';
import { type StyleTokenImportResult, parseStyleTokensInput } from '../../core/styleImport.js';
import { GUIDE_THEMES, THEME_LIST } from '../../core/themes.js';

export interface GuideSettingsDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
  guide: StepGuideV1;
  isPro: boolean;
  dialogError: string | null;
  settingsNotice: string | null;
  sampledLogoColor: string | null;
  styleTokensText: string;
  styleTokenResult: StyleTokenImportResult | null;
  newKitName: string;
  newKitVariablesText: string;
  brandKits: readonly SavedBrandKit[];
  onSetStyleTokensText: (val: string) => void;
  onSetStyleTokenResult: (val: StyleTokenImportResult | null) => void;
  onSetSettingsNotice: (msg: string | null) => void;
  onSetStatusMessage: (msg: string) => void;
  onSetNewKitName: (val: string) => void;
  onSetNewKitVariablesText: (val: string) => void;
  onCommitGuide: (updater: (prev: StepGuideV1) => StepGuideV1) => void;
  onUpdateGuideDebounced: (updater: (prev: StepGuideV1) => StepGuideV1) => void;
  onRequestPro: (featureLabel: string) => void;
  onTriggerLogoUpload: () => void;
  onSaveBrandKit: () => void;
  onApplyBrandKit: (kit: SavedBrandKit) => void;
  onDeleteBrandKit: (id: string) => void;
  onExportBrandKitFile: () => void;
  onTriggerImportBrandKitFile: () => void;
}

function hasAnyBrandField(brand: GuideBrand): boolean {
  return Boolean(
    brand.accentColor ||
      brand.footerText ||
      brand.logoSrc ||
      brand.hideAttribution ||
      brand.ctaLabel ||
      brand.ctaUrl
  );
}

export function GuideSettingsDialog({
  dialogRef,
  guide,
  isPro,
  dialogError,
  settingsNotice,
  sampledLogoColor,
  styleTokensText,
  styleTokenResult,
  newKitName,
  newKitVariablesText,
  brandKits,
  onSetStyleTokensText,
  onSetStyleTokenResult,
  onSetSettingsNotice,
  onSetStatusMessage,
  onSetNewKitName,
  onSetNewKitVariablesText,
  onCommitGuide,
  onUpdateGuideDebounced,
  onRequestPro,
  onTriggerLogoUpload,
  onSaveBrandKit,
  onApplyBrandKit,
  onDeleteBrandKit,
  onExportBrandKitFile,
  onTriggerImportBrandKitFile,
}: GuideSettingsDialogProps): JSX.Element {
  const requirePro = (featureLabel: string): boolean => {
    if (isPro) return true;
    onRequestPro(featureLabel);
    return false;
  };

  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog"
      aria-labelledby="sg-settings-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <h1 id="sg-settings-title" class="sg-dialog-title">
          This Guide Settings
        </h1>
        <form method="dialog">
          <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
            Close
          </button>
        </form>
      </div>

      <div class="sg-dialog-body">
        {dialogError ? (
          <div class="sg-dialog-error" role="alert">
            {dialogError}
          </div>
        ) : null}
        {settingsNotice ? (
          <div class="sg-settings-notice" role="status">
            {settingsNotice}
          </div>
        ) : null}

        <label class="sg-field">
          <span class="sg-field-label">Subtitle</span>
          <input
            type="text"
            class="sg-input"
            value={guide.subtitle ?? ''}
            placeholder="Optional short summary shown in header"
            onInput={e => {
              const val = (e.currentTarget as HTMLInputElement).value;
              onUpdateGuideDebounced(prev => ({
                ...prev,
                subtitle: val.trim() ? val : undefined,
              }));
            }}
          />
        </label>

        <label class="sg-field">
          <span class="sg-field-label">Author</span>
          <input
            type="text"
            class="sg-input"
            value={guide.author ?? ''}
            placeholder="Team or author name"
            onInput={e => {
              const val = (e.currentTarget as HTMLInputElement).value;
              onUpdateGuideDebounced(prev => ({
                ...prev,
                author: val.trim() ? val : undefined,
              }));
            }}
          />
        </label>

        <label class="sg-field">
          <span class="sg-field-label">Default view mode</span>
          <select
            class="sg-select sg-input-full"
            value={guide.defaultViewMode}
            onChange={e => {
              const defaultViewMode = (e.currentTarget as HTMLSelectElement).value as ViewMode;
              onCommitGuide(prev => ({ ...prev, defaultViewMode }));
            }}
          >
            <option value="tour">Interactive Tour</option>
            <option value="guide">Scrollable Guide</option>
          </select>
        </label>

        <div class="sg-export-options">
          <label class="sg-field">
            <span class="sg-field-label">Guide theme</span>
            <select
              class="sg-select sg-input-full"
              aria-label="Guide theme"
              value={guide.theme}
              onChange={e => {
                const sel = e.currentTarget as HTMLSelectElement;
                const nextTheme = sel.value as GuideThemeId;
                if (!isPro && nextTheme === 'warm-editorial') {
                  sel.value = guide.theme;
                  onRequestPro('Warm Editorial Theme');
                  return;
                }
                onCommitGuide(prev => ({ ...prev, theme: nextTheme }));
              }}
            >
              {THEME_LIST.map(t => (
                <option key={t.id} value={t.id}>
                  {t.label}
                  {!isPro && t.id === 'warm-editorial' ? ' (Pro)' : ''}
                </option>
              ))}
            </select>
          </label>

          <label class="sg-field">
            <span class="sg-field-label">Screenshot frame style</span>
            <select
              class="sg-select sg-input-full"
              aria-label="Screenshot frame style"
              value={guide.frameStyle}
              onChange={e => {
                const sel = e.currentTarget as HTMLSelectElement;
                const frameStyle = sel.value as FrameStyle;
                if (!isPro && (frameStyle === 'window' || frameStyle === 'minimal')) {
                  sel.value = guide.frameStyle;
                  onRequestPro('Custom Screenshot Frame Styles');
                  return;
                }
                onCommitGuide(prev => ({ ...prev, frameStyle }));
              }}
            >
              <option value="browser">Browser Frame</option>
              <option value="none">No Frame</option>
              <option value="window">{isPro ? 'Window Frame' : 'Window Frame (Pro)'}</option>
              <option value="minimal">{isPro ? 'Minimal Border' : 'Minimal Border (Pro)'}</option>
            </select>
          </label>
        </div>

        <div class="sg-brand-kits-box sg-pro-style-section">
          <div class="sg-inline-row" style={{ justifyContent: 'space-between' }}>
            <span class="sg-field-label">Brand Studio &amp; White-Label</span>
            {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
          </div>

          <div class="sg-field">
            <span class="sg-field-label">Brand accent color</span>
            <div class="sg-inline-row">
              <input
                type="color"
                class="sg-color-picker"
                aria-label="Brand accent color picker"
                value={
                  /^#[0-9a-fA-F]{6}$/.test((guide.brand?.accentColor ?? '').trim())
                    ? (guide.brand?.accentColor ?? '').trim()
                    : (GUIDE_THEMES[guide.theme]?.vars['--sg-accent'] ?? '#2563eb')
                }
                onClick={e => {
                  if (!isPro) {
                    e.preventDefault();
                    onRequestPro('Custom Brand Accent Color');
                  }
                }}
                onInput={e => {
                  if (!requirePro('Custom Brand Accent Color')) return;
                  const hex = (e.currentTarget as HTMLInputElement).value;
                  onUpdateGuideDebounced(prev => ({
                    ...prev,
                    brand: { ...prev.brand, accentColor: hex },
                  }));
                }}
              />
              <input
                type="text"
                class="sg-input sg-mono"
                aria-label="Brand accent hex color"
                readOnly={!isPro}
                placeholder={GUIDE_THEMES[guide.theme]?.vars['--sg-accent'] ?? '#2563eb'}
                value={guide.brand?.accentColor ?? ''}
                onClick={() => {
                  if (!isPro) onRequestPro('Custom Brand Accent Color');
                }}
                onInput={e => {
                  if (!requirePro('Custom Brand Accent Color')) return;
                  const val = (e.currentTarget as HTMLInputElement).value;
                  onUpdateGuideDebounced(prev => {
                    const nextBrand = { ...prev.brand, accentColor: val || undefined };
                    if (!nextBrand.accentColor?.trim()) delete nextBrand.accentColor;
                    return {
                      ...prev,
                      brand: hasAnyBrandField(nextBrand) ? nextBrand : undefined,
                    };
                  });
                }}
              />
              {guide.brand?.accentColor ? (
                <button
                  type="button"
                  class="sg-btn sg-btn-ghost sg-btn-xs"
                  onClick={() => {
                    if (!requirePro('Custom Brand Accent Color')) return;
                    onCommitGuide(prev => {
                      const nextBrand = { ...prev.brand };
                      delete nextBrand.accentColor;
                      return {
                        ...prev,
                        brand: hasAnyBrandField(nextBrand) ? nextBrand : undefined,
                      };
                    });
                  }}
                >
                  Reset
                </button>
              ) : null}
            </div>
            {sampledLogoColor ? (
              <div class="sg-style-suggestion-row">
                <button
                  type="button"
                  class="sg-swatch-pill"
                  data-testid="use-logo-color-btn"
                  onClick={() => {
                    if (!requirePro('Logo Color Sampling & Brand Styling')) return;
                    onCommitGuide(prev => ({
                      ...prev,
                      brand: { ...prev.brand, accentColor: sampledLogoColor },
                    }));
                    onSetSettingsNotice(`Applied logo color (${sampledLogoColor}) as accent.`);
                    onSetStatusMessage(`Applied logo accent color (${sampledLogoColor}).`);
                  }}
                >
                  <span
                    class="sg-swatch-dot"
                    aria-hidden="true"
                    style={{ backgroundColor: sampledLogoColor }}
                  />
                  <span>Use logo color ({sampledLogoColor})</span>
                </button>
              </div>
            ) : null}
          </div>

          <details class="sg-details sg-style-import-details">
            <summary
              class="sg-details-summary"
              onClick={e => {
                if (!isPro) {
                  e.preventDefault();
                  onRequestPro('CSS & Figma Design Token Import');
                }
              }}
            >
              <span>Import Colors / Tokens (CSS or Figma JSON)</span>
              {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
            </summary>
            <div class="sg-details-body">
              <label class="sg-field">
                <span class="sg-field-label">
                  Paste CSS variables (--primary: #...) or Figma / W3C DTCG JSON
                </span>
                <textarea
                  class="sg-textarea sg-mono"
                  rows={4}
                  data-testid="style-tokens-input"
                  placeholder={
                    ':root { --primary: #2563eb; --surface: #0f172a; }\nor { "color": { "primary": { "$value": "#e11d48" } } }'
                  }
                  value={styleTokensText}
                  onInput={e => {
                    if (!requirePro('CSS & Figma Design Token Import')) return;
                    const val = (e.currentTarget as HTMLTextAreaElement).value;
                    onSetStyleTokensText(val);
                    onSetStyleTokenResult(val.trim() ? parseStyleTokensInput(val) : null);
                  }}
                />
              </label>
              {styleTokenResult && styleTokenResult.swatches.length > 0 ? (
                <div class="sg-swatch-list" role="group" aria-label="Extracted brand colors">
                  {styleTokenResult.swatches.map(swatch => (
                    <button
                      key={`${swatch.hex}-${swatch.name}`}
                      type="button"
                      class="sg-swatch-pill"
                      data-testid="imported-swatch-pill"
                      onClick={() => {
                        if (!requirePro('CSS & Figma Design Token Import')) return;
                        onCommitGuide(prev => ({
                          ...prev,
                          brand: { ...prev.brand, accentColor: swatch.hex },
                        }));
                        onSetSettingsNotice(
                          `Applied "${swatch.name}" (${swatch.hex}) as brand accent.`
                        );
                        onSetStatusMessage(`Applied brand accent ${swatch.hex}.`);
                      }}
                    >
                      <span
                        class="sg-swatch-dot"
                        aria-hidden="true"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <span class="sg-swatch-name">{swatch.name}</span>
                      <span class="sg-swatch-hex sg-mono">{swatch.hex}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              {styleTokenResult?.suggestedTheme ? (
                <div class="sg-style-suggestion-row">
                  <button
                    type="button"
                    class="sg-btn sg-btn-secondary sg-btn-xs"
                    data-testid="apply-suggested-theme-btn"
                    onClick={() => {
                      if (!requirePro('CSS & Figma Design Token Import')) return;
                      const nextTheme = styleTokenResult.suggestedTheme!;
                      onCommitGuide(prev => ({ ...prev, theme: nextTheme }));
                      const label = GUIDE_THEMES[nextTheme]?.label ?? nextTheme;
                      onSetSettingsNotice(
                        `Switched theme to ${label} based on background token.`
                      );
                      onSetStatusMessage(`Switched theme to ${label}.`);
                    }}
                  >
                    Apply suggested theme:{' '}
                    {GUIDE_THEMES[styleTokenResult.suggestedTheme]?.label ??
                      styleTokenResult.suggestedTheme}
                  </button>
                </div>
              ) : null}
              {styleTokenResult &&
              styleTokenResult.swatches.length === 0 &&
              styleTokenResult.warnings.length > 0 ? (
                <p class="sg-muted-hint">{styleTokenResult.warnings[0]}</p>
              ) : null}
            </div>
          </details>

          <div class="sg-field">
            <span class="sg-field-label">Brand logo (HTTPS URL or local upload)</span>
            <div class="sg-inline-row">
              <input
                type="url"
                class="sg-input sg-mono"
                readOnly={!isPro}
                value={guide.brand?.logoSrc ?? ''}
                placeholder="https://example.com/logo.png"
                onClick={() => {
                  if (!isPro) onRequestPro('Custom Brand Logo');
                }}
                onInput={e => {
                  if (!requirePro('Custom Brand Logo')) return;
                  const val = (e.currentTarget as HTMLInputElement).value;
                  onUpdateGuideDebounced(prev => {
                    const nextBrand = { ...prev.brand, logoSrc: val.trim() || undefined };
                    if (!nextBrand.logoSrc) delete nextBrand.logoSrc;
                    return {
                      ...prev,
                      brand: hasAnyBrandField(nextBrand) ? nextBrand : undefined,
                    };
                  });
                }}
              />
              <button
                type="button"
                class="sg-btn sg-btn-secondary sg-btn-xs"
                onClick={() => {
                  if (!requirePro('Custom Brand Logo')) return;
                  onTriggerLogoUpload();
                }}
              >
                Upload
              </button>
            </div>
          </div>

          <label class="sg-field">
            <span class="sg-field-label">Footer text</span>
            <input
              type="text"
              class="sg-input"
              readOnly={!isPro}
              value={guide.brand?.footerText ?? ''}
              placeholder="Optional custom footer note"
              onClick={() => {
                if (!isPro) onRequestPro('Custom Footer Branding');
              }}
              onInput={e => {
                if (!requirePro('Custom Footer Branding')) return;
                const val = (e.currentTarget as HTMLInputElement).value;
                onUpdateGuideDebounced(prev => {
                  const nextBrand = { ...prev.brand, footerText: val || undefined };
                  if (!nextBrand.footerText?.trim()) delete nextBrand.footerText;
                  return {
                    ...prev,
                    brand: hasAnyBrandField(nextBrand) ? nextBrand : undefined,
                  };
                });
              }}
            />
          </label>

          <div class="sg-field-row">
            <label class="sg-field">
              <span class="sg-field-label">End-of-guide button text</span>
              <input
                type="text"
                class="sg-input"
                readOnly={!isPro}
                value={guide.brand?.ctaLabel ?? ''}
                placeholder="e.g. Open Help Portal"
                onClick={() => {
                  if (!isPro) onRequestPro('Custom End-of-Guide CTA Button');
                }}
                onInput={e => {
                  if (!requirePro('Custom End-of-Guide CTA Button')) return;
                  const val = (e.currentTarget as HTMLInputElement).value;
                  onUpdateGuideDebounced(prev => {
                    const nextBrand = { ...prev.brand, ctaLabel: val || undefined };
                    if (!nextBrand.ctaLabel?.trim()) delete nextBrand.ctaLabel;
                    return {
                      ...prev,
                      brand: hasAnyBrandField(nextBrand) ? nextBrand : undefined,
                    };
                  });
                }}
              />
            </label>
            <label class="sg-field">
              <span class="sg-field-label">End-of-guide button link (HTTPS)</span>
              <input
                type="url"
                class="sg-input sg-mono"
                readOnly={!isPro}
                value={guide.brand?.ctaUrl ?? ''}
                placeholder="https://example.com/help"
                onClick={() => {
                  if (!isPro) onRequestPro('Custom End-of-Guide CTA Button');
                }}
                onInput={e => {
                  if (!requirePro('Custom End-of-Guide CTA Button')) return;
                  const val = (e.currentTarget as HTMLInputElement).value;
                  onUpdateGuideDebounced(prev => {
                    const nextBrand = { ...prev.brand, ctaUrl: val.trim() || undefined };
                    if (!nextBrand.ctaUrl) delete nextBrand.ctaUrl;
                    return {
                      ...prev,
                      brand: hasAnyBrandField(nextBrand) ? nextBrand : undefined,
                    };
                  });
                }}
              />
            </label>
          </div>

          <label class="sg-checkbox-row sg-pro-row">
            <input
              type="checkbox"
              checked={Boolean(isPro && guide.brand?.hideAttribution)}
              onChange={e => {
                const checked = (e.currentTarget as HTMLInputElement).checked;
                if (!isPro) {
                  (e.currentTarget as HTMLInputElement).checked = false;
                  onRequestPro('White-Label Exports (Hide Attribution)');
                  return;
                }
                onCommitGuide(prev => {
                  const nextBrand = { ...prev.brand, hideAttribution: checked || undefined };
                  if (!nextBrand.hideAttribution) delete nextBrand.hideAttribution;
                  return {
                    ...prev,
                    brand: hasAnyBrandField(nextBrand) ? nextBrand : undefined,
                  };
                });
              }}
            />
            <span>Hide &quot;Created offline with Step Guide Studio&quot; footer badge</span>
          </label>

          <details class="sg-details sg-kit-vars-details">
            <summary
              class="sg-details-summary"
              onClick={e => {
                if (!isPro) {
                  e.preventDefault();
                  onRequestPro('Parameterized Runbook Variables ({{VAR}})');
                }
              }}
            >
              <span>Runbook Variables for Brand Kit ({'{{VAR}}'})</span>
              {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
            </summary>
            <div class="sg-details-body">
              <label class="sg-field">
                <span class="sg-field-label">
                  Default client/environment values (one KEY=VALUE per line)
                </span>
                <textarea
                  class="sg-textarea sg-mono"
                  rows={3}
                  data-testid="brand-kit-vars-input"
                  placeholder={'COMPANY_NAME=Acme Corp\nVPN_HOST=vpn.acme.example\nSUPPORT_EMAIL=it@acme.example'}
                  value={newKitVariablesText}
                  onInput={e => {
                    if (!requirePro('Parameterized Runbook Variables ({{VAR}})')) return;
                    onSetNewKitVariablesText((e.currentTarget as HTMLTextAreaElement).value);
                  }}
                />
              </label>
              <p class="sg-muted-hint" style={{ margin: 0 }}>
                Saved with your Brand Kit and exported into <code>.stepguide-kit.json</code> to
                pre-fill <code>{'{{VAR}}'}</code> placeholders in Export.
              </p>
            </div>
          </details>

          <div class="sg-inline-row">
            <input
              type="text"
              class="sg-input"
              placeholder="e.g. Acme Client Kit"
              value={newKitName}
              onInput={e => onSetNewKitName((e.currentTarget as HTMLInputElement).value)}
              onKeyDown={e => {
                if (e.isComposing || e.keyCode === 229) return;
              }}
            />
            <button
              type="button"
              class="sg-btn sg-btn-secondary sg-btn-xs"
              data-testid="save-brand-kit-btn"
              onClick={() => {
                if (!requirePro('Saved Brand Kits')) return;
                onSaveBrandKit();
              }}
            >
              Save Kit
            </button>
          </div>

          <div class="sg-inline-row sg-kit-file-actions">
            <button
              type="button"
              class="sg-btn sg-btn-secondary sg-btn-xs"
              data-testid="export-brand-kit-btn"
              onClick={() => {
                if (!requirePro('Brand Kit JSON Export & Import')) return;
                onExportBrandKitFile();
              }}
            >
              Export Kit (.json)
            </button>
            <button
              type="button"
              class="sg-btn sg-btn-secondary sg-btn-xs"
              data-testid="import-brand-kit-btn"
              onClick={() => {
                if (!requirePro('Brand Kit JSON Export & Import')) return;
                onTriggerImportBrandKitFile();
              }}
            >
              Import Kit (.json)
            </button>
            <span class="sg-muted-hint">Share offline as .stepguide-kit.json</span>
          </div>

          {brandKits.length > 0 ? (
            <div class="sg-brand-kit-list">
              {brandKits.map(kit => (
                <div key={kit.id} class="sg-brand-kit-chip">
                  <button
                    type="button"
                    class="sg-btn sg-btn-ghost sg-btn-xs"
                    onClick={() => {
                      if (!requirePro('Saved Brand Kits')) return;
                      onApplyBrandKit(kit);
                    }}
                  >
                    {kit.name}
                    {kit.variables && Object.keys(kit.variables).length > 0
                      ? ` (${Object.keys(kit.variables).length} var${Object.keys(kit.variables).length === 1 ? '' : 's'})`
                      : ''}
                  </button>
                  <button
                    type="button"
                    class="sg-btn sg-btn-ghost sg-btn-xs"
                    aria-label={`Delete brand kit ${kit.name}`}
                    onClick={() => onDeleteBrandKit(kit.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
