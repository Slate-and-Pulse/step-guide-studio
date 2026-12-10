import type { JSX, RefObject } from 'preact';
import type { SavedGuideSummary } from '../../web/localStore.js';

export interface MyGuidesDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
  activeGuideId: string;
  savedGuides: readonly SavedGuideSummary[];
  dialogError: string | null;
  zipSvgAsImage: boolean;
  remoteUrlInput: string;
  isLoadingRemote: boolean;
  onSetZipSvgAsImage: (value: boolean) => void;
  onSetRemoteUrlInput: (value: string) => void;
  onNewBlankGuide: () => void;
  onTriggerOpenProject: () => void;
  onTriggerImportZip: () => void;
  onRequestClearGuide: () => void;
  onOpenSavedGuide: (id: string) => void;
  onDeleteSavedGuide: (id: string) => void;
  onOpenRemoteUrl: () => void;
}

export function MyGuidesDialog({
  dialogRef,
  activeGuideId,
  savedGuides,
  dialogError,
  zipSvgAsImage,
  remoteUrlInput,
  isLoadingRemote,
  onSetZipSvgAsImage,
  onSetRemoteUrlInput,
  onNewBlankGuide,
  onTriggerOpenProject,
  onTriggerImportZip,
  onRequestClearGuide,
  onOpenSavedGuide,
  onDeleteSavedGuide,
  onOpenRemoteUrl,
}: MyGuidesDialogProps): JSX.Element {
  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog"
      aria-labelledby="sg-files-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <h1 id="sg-files-title" class="sg-dialog-title">
          My Guides & Files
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

        <div class="sg-dialog-actions-row">
          <button type="button" class="sg-btn sg-btn-primary" onClick={onNewBlankGuide}>
            + New Blank Guide
          </button>
          <button type="button" class="sg-btn" onClick={onTriggerOpenProject}>
            Open .stepguide File
          </button>
          <button type="button" class="sg-btn" onClick={onTriggerImportZip}>
            Import Image Bundle (.zip)
          </button>
          <button type="button" class="sg-btn sg-btn-ghost" onClick={onRequestClearGuide}>
            Clear Current Guide
          </button>
        </div>
        <label class="sg-checkbox-row sg-bundle-option-row">
          <input
            type="checkbox"
            checked={zipSvgAsImage}
            onChange={e => onSetZipSvgAsImage((e.currentTarget as HTMLInputElement).checked)}
          />
          <span>Import .svg files as raster image steps (unchecked keeps editable diagram steps)</span>
        </label>

        {savedGuides.length > 0 ? (
          <>
            <h2 class="sg-dialog-subhead">Saved on This Device ({savedGuides.length})</h2>
            <ul class="sg-saved-guide-list">
              {savedGuides.map(item => {
                const isCurrent = item.id === activeGuideId;
                return (
                  <li
                    key={item.id}
                    class={
                      isCurrent
                        ? 'sg-saved-guide-row sg-saved-guide-current'
                        : 'sg-saved-guide-row'
                    }
                  >
                    <button
                      type="button"
                      class="sg-saved-guide-open"
                      aria-current={isCurrent ? 'true' : undefined}
                      onClick={() => onOpenSavedGuide(item.id)}
                    >
                      <strong>
                        {item.title}
                        {isCurrent ? ' (Active)' : ''}
                      </strong>
                      <small>
                        {item.stepCount} step{item.stepCount === 1 ? '' : 's'} · {item.theme} ·{' '}
                        {item.updatedAt.slice(0, 10)}
                      </small>
                    </button>
                    <button
                      type="button"
                      class="sg-btn sg-btn-danger sg-btn-xs"
                      aria-label={`Delete saved guide ${item.title}`}
                      onClick={() => onDeleteSavedGuide(item.id)}
                    >
                      Delete
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p class="sg-muted-hint" style={{ marginTop: '14px' }}>
            Your guides save automatically in this browser as you work.
          </p>
        )}

        <h2 class="sg-dialog-subhead">Open from a Web Link (.stepguide)</h2>
        <div class="sg-inline-row">
          <input
            type="url"
            class="sg-input"
            aria-label="Public .stepguide URL"
            placeholder="https://example.com/guides/expense-report.stepguide"
            value={remoteUrlInput}
            onInput={e => onSetRemoteUrlInput((e.currentTarget as HTMLInputElement).value)}
            onKeyDown={e => {
              if (e.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter') {
                e.preventDefault();
                onOpenRemoteUrl();
              }
            }}
          />
          <button
            type="button"
            class="sg-btn"
            disabled={isLoadingRemote}
            onClick={onOpenRemoteUrl}
          >
            {isLoadingRemote ? 'Loading...' : 'Open Link'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
