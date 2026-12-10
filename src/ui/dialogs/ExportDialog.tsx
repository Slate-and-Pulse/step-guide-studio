import type { JSX, RefObject } from 'preact';
import type { SavedBrandKit } from '../../core/brandKits.js';
import type { ViewMode } from '../../core/schema.js';

export interface VideoExportProgressState {
  step: number;
  total: number;
  percent: number;
}

export interface ExportDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
  isPro: boolean;
  isExportBusy: boolean;
  canPrint: boolean;
  managesDocumentSync: boolean;
  dialogError: string | null;
  exportDefaultMode: ViewMode;
  exportMaxWidth: number;
  videoSecondsPerStep: number;
  exportEncryptEnabled: boolean;
  exportPassword: string;
  exportWatermarkEnabled: boolean;
  exportWatermarkText: string;
  exportComplianceReceipt: boolean;
  proPreviewEnabled: boolean;
  detectedVars: readonly string[];
  exportVarValues: Readonly<Record<string, string>>;
  brandKits: readonly SavedBrandKit[];
  videoExportProgress: VideoExportProgressState | null;
  onSetExportDefaultMode: (mode: ViewMode) => void;
  onSetExportMaxWidth: (width: number) => void;
  onSetVideoSecondsPerStep: (seconds: number) => void;
  onSetExportEncryptEnabled: (enabled: boolean) => void;
  onSetExportPassword: (password: string) => void;
  onSetExportWatermarkEnabled: (enabled: boolean) => void;
  onSetExportWatermarkText: (text: string) => void;
  onSetExportComplianceReceipt: (enabled: boolean) => void;
  onSetProPreviewEnabled: (enabled: boolean) => void;
  onSetExportVarValue: (key: string, value: string) => void;
  onApplyBrandKitVars: (kit: SavedBrandKit) => void;
  onRequestPro: (featureLabel: string) => void;
  onExportHtml: () => void;
  onExportDocx: () => void;
  onExportPptx: () => void;
  onExportVideoReel: () => void;
  onCancelVideoReel: () => void;
  onExportMarkdown: () => void;
  onPrintPdf: () => void;
  onSaveStepGuideFile: () => void;
}

export function ExportDialog({
  dialogRef,
  isPro,
  isExportBusy,
  canPrint,
  managesDocumentSync,
  dialogError,
  exportDefaultMode,
  exportMaxWidth,
  videoSecondsPerStep,
  exportEncryptEnabled,
  exportPassword,
  exportWatermarkEnabled,
  exportWatermarkText,
  exportComplianceReceipt,
  proPreviewEnabled,
  detectedVars,
  exportVarValues,
  brandKits,
  videoExportProgress,
  onSetExportDefaultMode,
  onSetExportMaxWidth,
  onSetVideoSecondsPerStep,
  onSetExportEncryptEnabled,
  onSetExportPassword,
  onSetExportWatermarkEnabled,
  onSetExportWatermarkText,
  onSetExportComplianceReceipt,
  onSetProPreviewEnabled,
  onSetExportVarValue,
  onApplyBrandKitVars,
  onRequestPro,
  onExportHtml,
  onExportDocx,
  onExportPptx,
  onExportVideoReel,
  onCancelVideoReel,
  onExportMarkdown,
  onPrintPdf,
  onSaveStepGuideFile,
}: ExportDialogProps): JSX.Element {
  const canUseProOrPreview = isPro || proPreviewEnabled;
  const kitsWithVars = brandKits.filter(k => k.variables && Object.keys(k.variables).length > 0);

  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog"
      aria-labelledby="sg-export-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <h1 id="sg-export-title" class="sg-dialog-title">
          Export Guide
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

        <p class="sg-dialog-note">
          Every export is built privately on your device. Any hidden areas are permanently removed
          from the screenshots so private details never leave your computer.
        </p>

        <div class="sg-export-options">
          <label class="sg-field">
            <span class="sg-field-label">Opening view</span>
            <select
              class="sg-select sg-input-full"
              value={exportDefaultMode}
              onChange={e =>
                onSetExportDefaultMode((e.currentTarget as HTMLSelectElement).value as ViewMode)
              }
            >
              <option value="tour">Interactive Tour</option>
              <option value="guide">Scrollable Guide</option>
            </select>
          </label>

          <label class="sg-field">
            <span class="sg-field-label">Image quality / size</span>
            <select
              class="sg-select sg-input-full"
              value={exportMaxWidth}
              onChange={e =>
                onSetExportMaxWidth(Number((e.currentTarget as HTMLSelectElement).value))
              }
            >
              <option value={1280}>Compact (1280px)</option>
              <option value={1600}>Balanced (1600px)</option>
              <option value={2400}>High Detail (2400px)</option>
            </select>
          </label>
        </div>

        {detectedVars.length > 0 ? (
          <div class="sg-export-vars-box" data-testid="export-vars-box">
            <div class="sg-inline-row" style={{ justifyContent: 'space-between', marginBottom: '6px' }}>
              <span class="sg-field-label">
                Fill Runbook Variables ({detectedVars.length} detected)
              </span>
              {!isPro ? (
                <span class="sg-pro-pill">{proPreviewEnabled ? 'PREVIEW' : 'PRO'}</span>
              ) : null}
            </div>
            {kitsWithVars.length > 0 ? (
              <div class="sg-widget-chips-row" style={{ marginBottom: '8px' }}>
                {kitsWithVars.map(kit => (
                  <button
                    key={kit.id}
                    type="button"
                    class="sg-swatch-pill"
                    data-testid="fill-vars-from-kit-btn"
                    onClick={() => {
                      if (!canUseProOrPreview) {
                        onRequestPro('Parameterized Runbooks ({{VAR}})');
                        return;
                      }
                      onApplyBrandKitVars(kit);
                    }}
                  >
                    Fill from {kit.name}
                  </button>
                ))}
              </div>
            ) : null}
            <div class="sg-export-vars-grid">
              {detectedVars.map(varName => (
                <label key={varName} class="sg-field" style={{ marginBottom: 0 }}>
                  <span class="sg-field-label sg-mono">{`{{${varName}}}`}</span>
                  <input
                    type="text"
                    class="sg-input"
                    data-testid={`export-var-${varName}`}
                    readOnly={!canUseProOrPreview}
                    placeholder={`Value for ${varName}`}
                    value={exportVarValues[varName] ?? ''}
                    onClick={() => {
                      if (!canUseProOrPreview) {
                        onRequestPro('Parameterized Runbooks ({{VAR}})');
                      }
                    }}
                    onInput={e => {
                      if (!canUseProOrPreview) return;
                      onSetExportVarValue(varName, (e.currentTarget as HTMLInputElement).value);
                    }}
                    onKeyDown={e => {
                      if (e.isComposing || e.keyCode === 229) return;
                    }}
                  />
                </label>
              ))}
            </div>
          </div>
        ) : null}

        <div class="sg-export-pro-box">
          {!isPro ? (
            <label class="sg-checkbox-row sg-pro-preview-row">
              <input
                type="checkbox"
                data-testid="pro-preview-toggle"
                checked={proPreviewEnabled}
                onChange={e =>
                  onSetProPreviewEnabled((e.currentTarget as HTMLInputElement).checked)
                }
              />
              <span>
                <strong>Try Pro exports with a preview watermark (Free)</strong> - test Word,
                PowerPoint, Video &amp; variables on this guide before upgrading
              </span>
            </label>
          ) : null}

          <label class="sg-checkbox-row sg-pro-row">
            <input
              type="checkbox"
              checked={isPro && exportEncryptEnabled}
              onChange={e => {
                const checked = (e.currentTarget as HTMLInputElement).checked;
                if (!isPro) {
                  (e.currentTarget as HTMLInputElement).checked = false;
                  onRequestPro('Password-Protected Offline HTML');
                  return;
                }
                onSetExportEncryptEnabled(checked);
              }}
            />
            <span>Protect HTML with a password (unlocks offline in any browser)</span>
            {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
          </label>
          {isPro && exportEncryptEnabled ? (
            <label class="sg-field" style={{ marginTop: '8px' }}>
              <span class="sg-field-label">Password (at least 4 characters)</span>
              <input
                type="password"
                class="sg-input"
                placeholder="Enter a password to share with readers"
                value={exportPassword}
                onInput={e => onSetExportPassword((e.currentTarget as HTMLInputElement).value)}
                onKeyDown={e => {
                  if (e.isComposing || e.keyCode === 229) return;
                }}
              />
            </label>
          ) : null}

          <label class="sg-checkbox-row sg-pro-row" style={{ marginTop: '8px' }}>
            <input
              type="checkbox"
              data-testid="export-watermark-checkbox"
              checked={isPro && exportWatermarkEnabled}
              onChange={e => {
                const checked = (e.currentTarget as HTMLInputElement).checked;
                if (!isPro) {
                  (e.currentTarget as HTMLInputElement).checked = false;
                  onRequestPro('Confidentiality Watermark Stamp');
                  return;
                }
                onSetExportWatermarkEnabled(checked);
              }}
            />
            <span>Stamp watermark on exported screenshots &amp; headers</span>
            {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
          </label>
          {isPro && exportWatermarkEnabled ? (
            <label class="sg-field" style={{ marginTop: '6px' }}>
              <span class="sg-field-label">Watermark label</span>
              <input
                type="text"
                class="sg-input"
                data-testid="export-watermark-input"
                value={exportWatermarkText}
                placeholder="CONFIDENTIAL - INTERNAL ONLY"
                onInput={e => onSetExportWatermarkText((e.currentTarget as HTMLInputElement).value)}
                onKeyDown={e => {
                  if (e.isComposing || e.keyCode === 229) return;
                }}
              />
            </label>
          ) : null}

          <label class="sg-checkbox-row sg-pro-row" style={{ marginTop: '8px' }}>
            <input
              type="checkbox"
              data-testid="export-compliance-receipt-checkbox"
              checked={isPro && exportComplianceReceipt}
              onChange={e => {
                const checked = (e.currentTarget as HTMLInputElement).checked;
                if (!isPro) {
                  (e.currentTarget as HTMLInputElement).checked = false;
                  onRequestPro('Redaction & Privacy Compliance Receipt');
                  return;
                }
                onSetExportComplianceReceipt(checked);
              }}
            />
            <span>Also download Privacy &amp; Redaction Compliance Receipt (.json, SHA-256)</span>
            {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
          </label>

          {canUseProOrPreview ? (
            <label class="sg-field" style={{ marginTop: '10px', marginBottom: 0 }}>
              <span class="sg-field-label">Video walkthrough pace</span>
              <select
                class="sg-select sg-input-full"
                aria-label="Video walkthrough pace"
                value={videoSecondsPerStep}
                disabled={isExportBusy}
                onChange={e =>
                  onSetVideoSecondsPerStep(Number((e.currentTarget as HTMLSelectElement).value))
                }
              >
                <option value={1.5}>Brisk (1.5s per step)</option>
                <option value={2.2}>Standard (2.2s per step)</option>
                <option value={3.5}>Relaxed (3.5s per step)</option>
              </select>
            </label>
          ) : null}
        </div>

        {videoExportProgress ? (
          <div class="sg-export-progress" role="status" aria-live="polite">
            <div class="sg-export-progress-head">
              <span>
                {videoExportProgress.step > 0
                  ? `Recording video walkthrough (Step ${videoExportProgress.step} of ${videoExportProgress.total})`
                  : 'Preparing screenshots for video walkthrough...'}
              </span>
              <div class="sg-inline-row" style={{ gap: '8px' }}>
                <strong>{videoExportProgress.percent}%</strong>
                <button
                  type="button"
                  class="sg-btn sg-btn-ghost sg-btn-xs"
                  onClick={onCancelVideoReel}
                >
                  Cancel
                </button>
              </div>
            </div>
            <progress
              class="sg-progress"
              value={videoExportProgress.percent}
              max={100}
              aria-label="Video walkthrough export progress"
            />
          </div>
        ) : null}

        <div class="sg-export-buttons">
          <button
            type="button"
            class="sg-btn sg-btn-primary"
            disabled={isExportBusy}
            onClick={onExportHtml}
          >
            {isPro && exportEncryptEnabled
              ? 'Export Password-Protected Interactive HTML'
              : 'Export Single-File Interactive HTML'}
          </button>
          <button
            type="button"
            class="sg-btn sg-export-btn-row"
            disabled={isExportBusy}
            onClick={onExportDocx}
          >
            <span>
              {!isPro && proPreviewEnabled
                ? 'Preview Word Document (.docx)'
                : 'Export Word Document (.docx)'}
            </span>
            {!isPro ? (
              <span class="sg-pro-pill">{proPreviewEnabled ? 'PREVIEW' : 'PRO'}</span>
            ) : null}
          </button>
          <button
            type="button"
            class="sg-btn sg-export-btn-row"
            disabled={isExportBusy}
            onClick={onExportPptx}
          >
            <span>
              {!isPro && proPreviewEnabled
                ? 'Preview PowerPoint Slides (.pptx)'
                : 'Export PowerPoint Slides (.pptx)'}
            </span>
            {!isPro ? (
              <span class="sg-pro-pill">{proPreviewEnabled ? 'PREVIEW' : 'PRO'}</span>
            ) : null}
          </button>
          <button
            type="button"
            class="sg-btn sg-export-btn-row"
            disabled={isExportBusy}
            onClick={onExportVideoReel}
          >
            <span>
              {!isPro && proPreviewEnabled
                ? 'Preview Video Walkthrough (.webm)'
                : 'Export Video Walkthrough (.webm)'}
            </span>
            {!isPro ? (
              <span class="sg-pro-pill">{proPreviewEnabled ? 'PREVIEW' : 'PRO'}</span>
            ) : null}
          </button>
          <button
            type="button"
            class="sg-btn sg-export-btn-row"
            disabled={isExportBusy}
            onClick={onExportMarkdown}
          >
            <span>Export Markdown (.md)</span>
          </button>
          {canPrint ? (
            <button
              type="button"
              class="sg-btn sg-export-btn-row"
              disabled={isExportBusy}
              onClick={onPrintPdf}
            >
              <span>Print / Save as PDF</span>
            </button>
          ) : null}
          {!managesDocumentSync ? (
            <button type="button" class="sg-btn sg-btn-ghost" onClick={onSaveStepGuideFile}>
              Save Editable Guide (.stepguide)
            </button>
          ) : (
            <p class="sg-muted-hint">
              Changes save automatically to the open .stepguide file in VS Code.
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
}
