import type { JSX, RefObject } from 'preact';

export interface ShortcutsDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
}

export function ShortcutsDialog({ dialogRef }: ShortcutsDialogProps): JSX.Element {
  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog"
      aria-labelledby="sg-shortcuts-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <h1 id="sg-shortcuts-title" class="sg-dialog-title">
          Keyboard Shortcuts
        </h1>
        <form method="dialog">
          <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
            Close
          </button>
        </form>
      </div>

      <div class="sg-dialog-body">
        <h2 class="sg-dialog-subhead" style={{ marginTop: 0 }}>
          Screenshot Tools
        </h2>
        <dl class="sg-shortcut-list">
          <div class="sg-shortcut-row">
            <dt>
              <kbd>V</kbd>
            </dt>
            <dd>Select, move, or resize</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>1</kbd>
            </dt>
            <dd>Hotspot click target</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>2</kbd>
            </dt>
            <dd>Highlight box</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>3</kbd>
            </dt>
            <dd>Pointer arrow</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>4</kbd>
            </dt>
            <dd>Callout note</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>5</kbd>
            </dt>
            <dd>Zoom magnifier</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>6</kbd>
            </dt>
            <dd>Hide Info privacy box</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>Double-click</dt>
            <dd>Edit hotspot or callout text directly</dd>
          </div>
        </dl>

        <h2 class="sg-dialog-subhead">Editing & Layout</h2>
        <dl class="sg-shortcut-list">
          <div class="sg-shortcut-row">
            <dt>
              <kbd>Ctrl/Cmd</kbd> + <kbd>S</kbd>
            </dt>
            <dd>Save editable .stepguide file to disk</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>Ctrl/Cmd</kbd> + <kbd>V</kbd>
            </dt>
            <dd>Paste screenshot into guide</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>Ctrl/Cmd</kbd> + <kbd>Z</kbd>
            </dt>
            <dd>Undo</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>Ctrl/Cmd</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd>
            </dt>
            <dd>Redo</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>↑</kbd> / <kbd>↓</kbd>
            </dt>
            <dd>
              Move between steps in left sidebar (<kbd>Shift</kbd> to select multiple)
            </dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>Arrow Keys</kbd>
            </dt>
            <dd>
              Nudge selected annotation (<kbd>Shift</kbd> for bigger steps)
            </dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>Delete</kbd> / <kbd>Backspace</kbd>
            </dt>
            <dd>Delete selected step(s) in sidebar or selected annotation</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>[</kbd> / <kbd>]</kbd>
            </dt>
            <dd>Show or hide left Steps / right Details panel</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>Esc</kbd>
            </dt>
            <dd>Clear selection and switch to Select tool</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>?</kbd>
            </dt>
            <dd>Open keyboard shortcuts</dd>
          </div>
        </dl>

        <h2 class="sg-dialog-subhead">Preview & Reader View</h2>
        <dl class="sg-shortcut-list">
          <div class="sg-shortcut-row">
            <dt>
              <kbd>←</kbd> / <kbd>→</kbd>
            </dt>
            <dd>Previous / Next step</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>F</kbd>
            </dt>
            <dd>Toggle full-screen preview</dd>
          </div>
          <div class="sg-shortcut-row">
            <dt>
              <kbd>Home</kbd> / <kbd>End</kbd>
            </dt>
            <dd>Jump to first / last step</dd>
          </div>
        </dl>
      </div>
    </dialog>
  );
}
