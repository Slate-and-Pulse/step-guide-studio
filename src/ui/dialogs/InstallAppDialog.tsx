import type { JSX, RefObject } from 'preact';
import { IconInstallApp } from '../Icons.js';

export interface InstallAppDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
  isIos: boolean;
}

function ShareIcon(): JSX.Element {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class="sg-inline-svg"
    >
      <path d="M12 3v12" />
      <path d="M7.5 7.5 12 3l4.5 4.5" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}

export function InstallAppDialog({
  dialogRef,
  isIos,
}: InstallAppDialogProps): JSX.Element {
  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog sg-install-dialog"
      aria-labelledby="sg-install-dialog-title"
      data-testid="install-app-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <h2 id="sg-install-dialog-title" class="sg-dialog-title">
          <IconInstallApp size={17} />
          <span>Install Step Guide Studio</span>
        </h2>
        <form method="dialog">
          <button
            type="submit"
            class="sg-btn sg-btn-ghost sg-btn-xs"
            aria-label="Close install instructions"
          >
            Close
          </button>
        </form>
      </div>

      <div class="sg-dialog-body">
        <p class="sg-dialog-note">
          Install Step Guide Studio locally on your device for instant offline launches, a
          distraction-free app window, and 100% local privacy with no account or app store needed.
        </p>

        {isIos ? (
          <ol class="sg-install-steps">
            <li>
              <span class="sg-install-step-num" aria-hidden="true">
                1
              </span>
              <span>
                Tap the <strong>Share</strong> button <ShareIcon /> in Safari&apos;s toolbar.
              </span>
            </li>
            <li>
              <span class="sg-install-step-num" aria-hidden="true">
                2
              </span>
              <span>
                Scroll down and tap <strong>Add to Home Screen</strong>, then tap{' '}
                <strong>Add</strong>.
              </span>
            </li>
          </ol>
        ) : (
          <ol class="sg-install-steps">
            <li>
              <span class="sg-install-step-num" aria-hidden="true">
                1
              </span>
              <span>
                Click the <strong>Install</strong> icon in your browser&apos;s address bar, or open
                the browser menu (<strong>⋮</strong>).
              </span>
            </li>
            <li>
              <span class="sg-install-step-num" aria-hidden="true">
                2
              </span>
              <span>
                Select <strong>Install Step Guide Studio</strong> (or{' '}
                <strong>Add to Dock</strong> / <strong>Add to Home Screen</strong> in Safari).
              </span>
            </li>
          </ol>
        )}

        {isIos ? (
          <p class="sg-muted-hint sg-install-footnote">
            Bonus on iOS: pinning Step Guide Studio to your Home Screen helps protect your local
            guides from Safari&apos;s 7-day inactive storage cleanup.
          </p>
        ) : (
          <p class="sg-muted-hint sg-install-footnote">
            Prefer working inside your IDE or terminal? Step Guide Studio is also available as a VS
            Code extension and CLI (<code>npx step-guide-studio</code>).
          </p>
        )}

        <div class="sg-confirm-actions">
          <form method="dialog">
            <button type="submit" class="sg-btn sg-btn-primary sg-btn-sm">
              Done
            </button>
          </form>
        </div>
      </div>
    </dialog>
  );
}
