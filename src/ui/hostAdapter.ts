import type { SavedBrandKit } from '../core/brandKits.js';
import type { LicenseVerificationResult, ProLicensePayload } from '../core/license.js';
import type { StepFileRef, StepGuideV1, ViewMode } from '../core/schema.js';

export interface StudioHostCapabilities {
  canCaptureTab: boolean;
  canPrint: boolean;
  canOpenFiles: boolean;
  canUseLibrary: boolean;
  canUseRemoteUrl: boolean;
  managesDocumentSync: boolean;
}

export interface StudioHostAdapter {
  kind: 'web' | 'vscode';
  capabilities: StudioHostCapabilities;
  saveGuide?: (guide: StepGuideV1) => Promise<void> | void;
  onExternalGuideUpdate?: (listener: (guide: StepGuideV1) => void) => () => void;
  exportHtml?: (
    bakedGuide: StepGuideV1,
    defaultMode: ViewMode,
    password?: string,
    watermarkText?: string
  ) => Promise<void>;
  exportDocx?: (bakedGuide: StepGuideV1, watermarkText?: string) => Promise<void>;
  exportPptx?: (bakedGuide: StepGuideV1, watermarkText?: string) => Promise<void>;
  exportMarkdown?: (bakedGuide: StepGuideV1, inlineImages: boolean) => Promise<void>;
  copyText?: (text: string) => Promise<boolean>;
  openFileRef?: (fileRef: StepFileRef) => Promise<void> | void;
  openGuide?: () => Promise<void> | void;
  newGuide?: () => Promise<void> | void;
  notify?: (message: string, level?: 'info' | 'warning' | 'error') => void;
  initialProLicenseKey?: string | null;
  initialProLicensePayload?: ProLicensePayload | null;
  initialBrandKits?: SavedBrandKit[];
  saveProLicenseKey?: (key: string | null, payload?: ProLicensePayload | null) => void;
  validatePolarLicenseKey?: (key: string) => Promise<LicenseVerificationResult>;
  saveBrandKits?: (kits: SavedBrandKit[]) => void;
}

export const DEFAULT_WEB_CAPABILITIES: StudioHostCapabilities = {
  canCaptureTab: true,
  canPrint: true,
  canOpenFiles: true,
  canUseLibrary: true,
  canUseRemoteUrl: true,
  managesDocumentSync: false,
};
