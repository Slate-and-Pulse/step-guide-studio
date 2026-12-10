import { render } from 'preact';
import type { SavedBrandKit } from '../core/brandKits.js';
import type { LicenseVerificationResult, ProLicensePayload } from '../core/license.js';
import type { StepFileRef, StepGuideV1, ViewMode } from '../core/schema.js';
import { EditorApp } from '../ui/EditorApp.js';
import type { StudioHostAdapter } from '../ui/hostAdapter.js';
import type {
  ExtensionToWebviewMessage,
  WebviewToExtensionMessage,
} from './protocol.js';

interface VsCodeApi {
  postMessage(message: WebviewToExtensionMessage): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const vscodeApi: VsCodeApi = acquireVsCodeApi();

const externalListeners = new Set<(guide: StepGuideV1) => void>();
const pendingCopyRequests = new Map<string, (ok: boolean) => void>();
const pendingPolarRequests = new Map<string, (res: LicenseVerificationResult) => void>();
let copyRequestSeq = 0;
let polarRequestSeq = 0;
let mounted = false;

const hostAdapter: StudioHostAdapter = {
  kind: 'vscode',
  capabilities: {
    canCaptureTab: false,
    canPrint: false,
    canOpenFiles: false,
    canUseLibrary: false,
    canUseRemoteUrl: false,
    managesDocumentSync: true,
  },
  saveGuide(guide: StepGuideV1) {
    vscodeApi.postMessage({ type: 'applyGuide', guide });
  },
  onExternalGuideUpdate(listener: (guide: StepGuideV1) => void) {
    externalListeners.add(listener);
    return () => {
      externalListeners.delete(listener);
    };
  },
  async exportHtml(
    bakedGuide: StepGuideV1,
    defaultMode: ViewMode,
    password?: string,
    watermarkText?: string
  ) {
    vscodeApi.postMessage({ type: 'exportHtml', bakedGuide, defaultMode, password, watermarkText });
  },
  async exportDocx(bakedGuide: StepGuideV1, watermarkText?: string) {
    vscodeApi.postMessage({ type: 'exportDocx', bakedGuide, watermarkText });
  },
  async exportPptx(bakedGuide: StepGuideV1, watermarkText?: string) {
    vscodeApi.postMessage({ type: 'exportPptx', bakedGuide, watermarkText });
  },
  async exportMarkdown(bakedGuide: StepGuideV1, inlineImages: boolean) {
    vscodeApi.postMessage({ type: 'exportMarkdown', bakedGuide, inlineImages });
  },
  copyText(text: string): Promise<boolean> {
    return new Promise(resolve => {
      const requestId = `cp-${++copyRequestSeq}`;
      const timer = window.setTimeout(() => {
        if (pendingCopyRequests.delete(requestId)) {
          resolve(false);
        }
      }, 3000);
      pendingCopyRequests.set(requestId, ok => {
        window.clearTimeout(timer);
        resolve(ok);
      });
      vscodeApi.postMessage({ type: 'copyText', requestId, text });
    });
  },
  openFileRef(fileRef: StepFileRef) {
    vscodeApi.postMessage({ type: 'openFileRef', fileRef });
  },
  openGuide() {
    vscodeApi.postMessage({ type: 'openGuide' });
  },
  newGuide() {
    vscodeApi.postMessage({ type: 'newGuide' });
  },
  notify(message: string, level?: 'info' | 'warning' | 'error') {
    vscodeApi.postMessage({ type: 'notify', message, level });
  },
  saveProLicenseKey(key: string | null, payload?: ProLicensePayload | null) {
    vscodeApi.postMessage({ type: 'saveProLicense', key, payload: payload ?? null });
  },
  validatePolarLicenseKey(key: string) {
    return new Promise<LicenseVerificationResult>(resolve => {
      const requestId = `polar-${++polarRequestSeq}`;
      const timer = window.setTimeout(() => {
        pendingPolarRequests.delete(requestId);
        resolve({ valid: false, reason: 'License validation timed out.' });
      }, 15000);
      pendingPolarRequests.set(requestId, res => {
        window.clearTimeout(timer);
        resolve(res);
      });
      vscodeApi.postMessage({ type: 'validatePolarLicense', requestId, key });
    });
  },
  saveBrandKits(kits: SavedBrandKit[]) {
    vscodeApi.postMessage({ type: 'saveBrandKits', kits });
  },
};

function mountApp(
  initialGuide: StepGuideV1,
  initialError?: string | null,
  initialWorkspaceMode: 'edit' | 'preview' = 'edit',
  proLicenseKey?: string | null,
  proLicensePayload?: ProLicensePayload | null,
  brandKits?: SavedBrandKit[]
): void {
  const root = document.getElementById('app');
  if (!root) return;
  mounted = true;
  hostAdapter.initialProLicenseKey = proLicenseKey ?? null;
  hostAdapter.initialProLicensePayload = proLicensePayload ?? null;
  hostAdapter.initialBrandKits = brandKits ?? [];
  render(
    <EditorApp
      initialGuide={initialGuide}
      initialError={initialError ?? undefined}
      initialWorkspaceMode={initialWorkspaceMode}
      host={hostAdapter}
    />,
    root
  );
}

window.addEventListener('message', (event: MessageEvent<ExtensionToWebviewMessage>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'init') {
    if (!mounted) {
      mountApp(
        msg.guide,
        msg.error,
        msg.openMode ?? 'edit',
        msg.proLicenseKey,
        msg.proLicensePayload,
        msg.brandKits
      );
    } else {
      for (const listener of externalListeners) {
        listener(msg.guide);
      }
    }
    return;
  }

  if (msg.type === 'externalUpdate') {
    if (!mounted) {
      mountApp(msg.guide);
    } else {
      for (const listener of externalListeners) {
        listener(msg.guide);
      }
    }
    return;
  }

  if (msg.type === 'copyResult') {
    const resolver = pendingCopyRequests.get(msg.requestId);
    if (resolver) {
      pendingCopyRequests.delete(msg.requestId);
      resolver(msg.ok);
    }
    return;
  }

  if (msg.type === 'polarLicenseResult') {
    const resolver = pendingPolarRequests.get(msg.requestId);
    if (resolver) {
      pendingPolarRequests.delete(msg.requestId);
      resolver(msg.result);
    }
  }
});

vscodeApi.postMessage({ type: 'ready' });
