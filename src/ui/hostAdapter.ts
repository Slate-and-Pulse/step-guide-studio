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
  exportHtml?: (bakedGuide: StepGuideV1, defaultMode: ViewMode) => Promise<void>;
  exportMarkdown?: (bakedGuide: StepGuideV1, inlineImages: boolean) => Promise<void>;
  copyText?: (text: string) => Promise<boolean>;
  openFileRef?: (fileRef: StepFileRef) => Promise<void> | void;
  notify?: (message: string, level?: 'info' | 'warning' | 'error') => void;
}

export const DEFAULT_WEB_CAPABILITIES: StudioHostCapabilities = {
  canCaptureTab: true,
  canPrint: true,
  canOpenFiles: true,
  canUseLibrary: true,
  canUseRemoteUrl: true,
  managesDocumentSync: false,
};
