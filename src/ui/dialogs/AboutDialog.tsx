import type { JSX, RefObject } from 'preact';
import { BrandLogoMark } from '../BrandLogoMark.js';

declare const __APP_VERSION__: string | undefined;

export interface AboutDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
  onOpenAppGuides: () => void;
}

export function AboutDialog({
  dialogRef,
  onOpenAppGuides,
}: AboutDialogProps): JSX.Element {
  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog"
      aria-labelledby="sg-about-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <h1 id="sg-about-title" class="sg-dialog-title">
          About Step Guide Studio
        </h1>
        <form method="dialog">
          <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
            Close
          </button>
        </form>
      </div>

      <div class="sg-dialog-body">
        <div class="sg-about-hero">
          <BrandLogoMark size={56} decorative={true} gradId="sg-about-orange" />
          <div class="sg-about-hero-text">
            <div class="sg-about-name-row">
              <strong>Step Guide Studio</strong>
              <span class="sg-about-version">
                v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.5.0'}
              </span>
            </div>
            <p class="sg-about-tagline">
              Create step-by-step guides and interactive click-through walkthroughs privately on your
              device.
            </p>
          </div>
        </div>

        <p class="sg-dialog-note" style={{ marginBottom: '14px' }}>
          Every screenshot, note, and export stays 100% on your computer. No accounts, no tracking,
          and sensitive details are permanently hidden before you share.
        </p>

        <div class="sg-about-pills">
          <span class="sg-meta-chip">Works 100% Offline</span>
          <span class="sg-meta-chip">Permanent Privacy Blur</span>
          <span class="sg-meta-chip">Interactive HTML, Word & Slides</span>
          <span class="sg-meta-chip">Also for VS Code & CLI</span>
        </div>

        <div class="sg-about-footer">
          <div class="sg-dialog-actions-row">
            <button
              type="button"
              class="sg-btn sg-btn-secondary sg-btn-sm"
              onClick={onOpenAppGuides}
            >
              Open App Guides
            </button>
            <a
              href="https://stepguide.studio"
              target="_blank"
              rel="noopener noreferrer"
              class="sg-btn sg-btn-primary sg-btn-sm"
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
            >
              stepguide.studio
            </a>
            <a
              href="https://github.com/Slate-and-Pulse/step-guide-studio"
              target="_blank"
              rel="noopener noreferrer"
              class="sg-btn sg-btn-sm"
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
            >
              GitHub
            </a>
          </div>
          <p class="sg-muted-hint" style={{ margin: '10px 0 0' }}>
            License: PolyForm Shield 1.0.0
          </p>
        </div>
      </div>
    </dialog>
  );
}
