import { render } from 'preact';
import type { SavedBrandKit } from '../core/brandKits.js';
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
let copyRequestSeq = 0;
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
  async exportHtml(bakedGuide: StepGuideV1, defaultMode: ViewMode, password?: string) {
    vscodeApi.postMessage({ type: 'exportHtml', bakedGuide, defaultMode, password });
  },
  async exportDocx(bakedGuide: StepGuideV1) {
    vscodeApi.postMessage({ type: 'exportDocx', bakedGuide });
  },
  async exportPptx(bakedGuide: StepGuideV1) {
    vscodeApi.postMessage({ type: 'exportPptx', bakedGuide });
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
  saveProLicenseKey(key: string | null) {
    vscodeApi.postMessage({ type: 'saveProLicense', key });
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
  brandKits?: SavedBrandKit[]
): void {
  const root = document.getElementById('app');
  if (!root) return;
  mounted = true;
  hostAdapter.initialProLicenseKey = proLicenseKey ?? null;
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
  }
});

vscodeApi.postMessage({ type: 'ready' });
