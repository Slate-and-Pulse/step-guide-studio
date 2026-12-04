import type { StepFileRef, StepGuideV1, ViewMode } from '../core/schema.js';

export type NotificationLevel = 'info' | 'warning' | 'error';

export type WebviewToExtensionMessage =
  | { type: 'ready' }
  | { type: 'applyGuide'; guide: StepGuideV1 }
  | { type: 'exportHtml'; bakedGuide: StepGuideV1; defaultMode: ViewMode }
  | { type: 'exportMarkdown'; bakedGuide: StepGuideV1; inlineImages: boolean }
  | { type: 'copyText'; requestId: string; text: string }
  | { type: 'openFileRef'; fileRef: StepFileRef }
  | { type: 'notify'; message: string; level?: NotificationLevel };

export type ExtensionToWebviewMessage =
  | {
      type: 'init';
      guide: StepGuideV1;
      error?: string | null;
      openMode?: 'edit' | 'preview';
    }
  | { type: 'externalUpdate'; guide: StepGuideV1 }
  | { type: 'copyResult'; requestId: string; ok: boolean };

export function isWebviewToExtensionMessage(
  value: unknown
): value is WebviewToExtensionMessage {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const msg = value as Record<string, unknown>;
  switch (msg.type) {
    case 'ready':
      return true;
    case 'applyGuide':
      return typeof msg.guide === 'object' && msg.guide !== null;
    case 'exportHtml':
      return (
        typeof msg.bakedGuide === 'object' &&
        msg.bakedGuide !== null &&
        (msg.defaultMode === 'tour' || msg.defaultMode === 'guide')
      );
    case 'exportMarkdown':
      return (
        typeof msg.bakedGuide === 'object' &&
        msg.bakedGuide !== null &&
        typeof msg.inlineImages === 'boolean'
      );
    case 'copyText':
      return typeof msg.requestId === 'string' && typeof msg.text === 'string';
    case 'openFileRef':
      return (
        typeof msg.fileRef === 'object' &&
        msg.fileRef !== null &&
        typeof (msg.fileRef as Record<string, unknown>).path === 'string'
      );
    case 'notify':
      return typeof msg.message === 'string';
    default:
      return false;
  }
}
