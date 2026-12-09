import type { JSX, RefObject } from 'preact';
import { useState } from 'preact/hooks';
import {
  type LicenseVerificationResult,
  PRO_CHECKOUT_URL,
  type ProLicensePayload,
  activateProLicenseKey,
  formatLicenseTierLabel,
} from '../core/license.js';
import { IconSparkles } from './Icons.js';

export interface ProLicenseDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
  license: ProLicensePayload | null;
  highlightFeature?: string | null;
  onValidatePolar?: (key: string) => Promise<LicenseVerificationResult>;
  onActivate: (rawKey: string, payload: ProLicensePayload) => void;
  onRemove: () => void;
}

export function ProLicenseDialog({
  dialogRef,
  license,
  highlightFeature,
  onValidatePolar,
  onActivate,
  onRemove,
}: ProLicenseDialogProps): JSX.Element {
  const [keyInput, setKeyInput] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState<boolean>(false);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setErrorMsg(null);
    setChecking(true);
    try {
      const result = await activateProLicenseKey(keyInput, {
        validatePolar: onValidatePolar,
      });
      if (!result.valid || !result.payload) {
        setErrorMsg(result.reason ?? 'Invalid license key.');
        return;
      }
      onActivate(keyInput.trim(), result.payload);
      setKeyInput('');
      dialogRef.current?.close();
    } finally {
      setChecking(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog sg-pro-dialog"
      aria-labelledby="sg-pro-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <h1 id="sg-pro-title" class="sg-dialog-title">
          <IconSparkles size={16} />
          <span>Step Guide Studio Pro</span>
        </h1>
        <form method="dialog">
          <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
            Close
          </button>
        </form>
      </div>

      <div class="sg-dialog-body">
        {highlightFeature && !license ? (
          <div class="sg-pro-callout">
            <strong>{highlightFeature}</strong> is included in Step Guide Studio Pro.
          </div>
        ) : null}

        <p class="sg-dialog-note" style={{ marginTop: 0 }}>
          One-time license for <strong>Step Guide Studio</strong> - no subscription required.
          Verified directly on your device with no account login or tracking.
        </p>

        <ul class="sg-pro-feature-list">
          <li>
            <strong>White-Label &amp; Saved Brand Kits:</strong> Remove the footer badge, save
            reusable company or client brand presets, upload your logo, and add a custom
            end-of-guide button.
          </li>
          <li>
            <strong>Password-Protected Offline HTML:</strong> Lock sensitive walkthroughs with a
            password so recipients unlock them safely in any browser, even offline.
          </li>
          <li>
            <strong>Word (.docx) &amp; PowerPoint (.pptx) Exports:</strong> Turn any guide into a
            clean Word document or 16:9 PowerPoint presentation with your screenshots included.
          </li>
          <li>
            <strong>Video Walkthrough Export:</strong> Record an HD{' '}
            <code class="sg-inline-code">.webm</code> video walkthrough with animated click targets
            right on your device.
          </li>
          <li>
            <strong>Interactive Choice Paths:</strong> Add decision buttons in Tour mode (such as
            Domestic vs. International or Mac vs. Windows) with smart Back navigation.
          </li>
        </ul>

        {license ? (
          <div class="sg-pro-active-card">
            <div class="sg-pro-active-head">
              <span class="sg-pro-badge-active">Active License</span>
              <strong>{formatLicenseTierLabel(license.tier)}</strong>
            </div>
            <dl class="sg-pro-meta-grid">
              {license.holder ? (
                <>
                  <dt>Holder</dt>
                  <dd>{license.holder}</dd>
                </>
              ) : null}
              <dt>License ID</dt>
              <dd class="sg-mono">{license.id}</dd>
              <dt>Seats</dt>
              <dd>{license.seats}</dd>
              <dt>Issued</dt>
              <dd>{license.issuedAt}</dd>
              {license.updatesUntil ? (
                <>
                  <dt>Updates until</dt>
                  <dd>{license.updatesUntil}</dd>
                </>
              ) : null}
            </dl>
            <div class="sg-inline-row" style={{ justifyContent: 'flex-end', marginTop: '10px' }}>
              <button
                type="button"
                class="sg-btn sg-btn-danger sg-btn-xs"
                onClick={() => {
                  onRemove();
                }}
              >
                Remove License from This Browser
              </button>
            </div>
          </div>
        ) : (
          <>
            <div class="sg-pro-cta-row">
              <a
                href={PRO_CHECKOUT_URL}
                target="_blank"
                rel="noopener noreferrer"
                class="sg-btn sg-btn-primary"
                style={{ textDecoration: 'none', justifyContent: 'center', width: '100%' }}
              >
                Get Pro License ($29 One-Time)
              </a>
            </div>

            <form class="sg-pro-key-form" onSubmit={e => void handleSubmit(e)}>
              <label class="sg-field">
                <span class="sg-field-label">Already have a license key? Paste it below</span>
                <textarea
                  class="sg-textarea sg-mono"
                  rows={2}
                  placeholder="SGS-... or SGS1.eyJ2IjoxLC..."
                  value={keyInput}
                  onInput={e => setKeyInput((e.currentTarget as HTMLTextAreaElement).value)}
                  onKeyDown={e => {
                    if (e.isComposing || e.keyCode === 229) return;
                  }}
                />
              </label>
              {errorMsg ? (
                <div class="sg-dialog-error" role="alert">
                  {errorMsg}
                </div>
              ) : null}
              <button
                type="submit"
                class="sg-btn sg-btn-secondary"
                disabled={checking || !keyInput.trim()}
              >
                {checking ? 'Verifying license...' : 'Activate Pro'}
              </button>
            </form>
          </>
        )}
      </div>
    </dialog>
  );
}
