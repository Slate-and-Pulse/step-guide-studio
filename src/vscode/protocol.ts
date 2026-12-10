import type { SavedBrandKit } from '../core/brandKits.js';
import type { LicenseVerificationResult, ProLicensePayload } from '../core/license.js';
import type { StepFileRef, StepGuideV1, ViewMode } from '../core/schema.js';

export type NotificationLevel = 'info' | 'warning' | 'error';

export type WebviewToExtensionMessage =
  | { type: 'ready' }
  | { type: 'applyGuide'; guide: StepGuideV1 }
  | {
      type: 'exportHtml';
      bakedGuide: StepGuideV1;
      defaultMode: ViewMode;
      password?: string;
      watermarkText?: string;
    }
  | { type: 'exportDocx'; bakedGuide: StepGuideV1; watermarkText?: string }
  | { type: 'exportPptx'; bakedGuide: StepGuideV1; watermarkText?: string }
  | { type: 'exportMarkdown'; bakedGuide: StepGuideV1; inlineImages: boolean }
  | { type: 'copyText'; requestId: string; text: string }
  | { type: 'openFileRef'; fileRef: StepFileRef }
  | { type: 'openGuide' }
  | { type: 'newGuide' }
  | { type: 'notify'; message: string; level?: NotificationLevel }
  | { type: 'saveProLicense'; key: string | null; payload?: ProLicensePayload | null }
  | { type: 'validatePolarLicense'; requestId: string; key: string }
  | { type: 'saveBrandKits'; kits: SavedBrandKit[] };

export type ExtensionToWebviewMessage =
  | {
      type: 'init';
      guide: StepGuideV1;
      error?: string | null;
      openMode?: 'edit' | 'preview';
      proLicenseKey?: string | null;
      proLicensePayload?: ProLicensePayload | null;
      brandKits?: SavedBrandKit[];
    }
  | { type: 'externalUpdate'; guide: StepGuideV1 }
  | { type: 'copyResult'; requestId: string; ok: boolean }
  | { type: 'polarLicenseResult'; requestId: string; result: LicenseVerificationResult };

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
        (msg.defaultMode === 'tour' || msg.defaultMode === 'guide') &&
        (msg.password === undefined || typeof msg.password === 'string')
      );
    case 'exportDocx':
    case 'exportPptx':
      return typeof msg.bakedGuide === 'object' && msg.bakedGuide !== null;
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
    case 'openGuide':
    case 'newGuide':
      return true;
    case 'notify':
      return typeof msg.message === 'string';
    case 'saveProLicense':
      return msg.key === null || typeof msg.key === 'string';
    case 'validatePolarLicense':
      return typeof msg.requestId === 'string' && typeof msg.key === 'string';
    case 'saveBrandKits':
      return Array.isArray(msg.kits);
    default:
      return false;
  }
}
