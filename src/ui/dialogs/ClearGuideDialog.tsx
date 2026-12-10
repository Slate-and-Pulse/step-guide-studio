import type { JSX, RefObject } from 'preact';

export interface ClearGuideDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
  guideTitle: string;
  stepCount: number;
  onConfirmClear: () => void;
}

export function ClearGuideDialog({
  dialogRef,
  guideTitle,
  stepCount,
  onConfirmClear,
}: ClearGuideDialogProps): JSX.Element {
  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog sg-confirm-dialog"
      aria-labelledby="sg-clear-title"
      aria-describedby="sg-clear-desc"
      onClose={() => {
        const dlg = dialogRef.current;
        if (!dlg) return;
        const choice = dlg.returnValue;
        dlg.returnValue = '';
        if (choice === 'clear') {
          onConfirmClear();
        }
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <h1 id="sg-clear-title" class="sg-dialog-title">
          Clear this guide?
        </h1>
        <form method="dialog">
          <button
            type="submit"
            value="cancel"
            class="sg-btn sg-btn-ghost sg-btn-xs"
            aria-label="Close dialog"
          >
            Close
          </button>
        </form>
      </div>

      <div class="sg-dialog-body">
        <p id="sg-clear-desc" class="sg-dialog-note">
          This clears all {stepCount} {stepCount === 1 ? 'step' : 'steps'} from{' '}
          <strong>{guideTitle || 'this guide'}</strong> and resets it to a single blank step. You can
          press <kbd>Ctrl+Z</kbd> right after to undo.
        </p>
        <form method="dialog" class="sg-confirm-actions">
          <button type="submit" value="cancel" class="sg-btn sg-btn-ghost" autoFocus>
            Cancel
          </button>
          <button type="submit" value="clear" class="sg-btn sg-btn-danger">
            Clear Guide
          </button>
        </form>
      </div>
    </dialog>
  );
}
