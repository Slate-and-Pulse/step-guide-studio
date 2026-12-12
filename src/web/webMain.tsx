import { render } from 'preact';
import { initEarlyPwaCapture } from '../core/pwaInstall.js';
import { type StepGuideV1, createEmptyGuide } from '../core/schema.js';
import { EditorApp } from '../ui/EditorApp.js';
import { fetchRemoteStepGuide, loadActiveGuideLocally } from './localStore.js';

// Capture beforeinstallprompt synchronously before async IndexedDB hydration
initEarlyPwaCapture();

function registerOrCleanupServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  const host = window.location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  const params = new URLSearchParams(window.location.search);
  const forceSw = params.get('sw') === '1';

  if (isLocal && !forceSw) {
    // Unregister SW on localhost so local dev and Playwright tests always load fresh bundles
    void navigator.serviceWorker
      .getRegistrations()
      .then(regs => Promise.all(regs.map(r => r.unregister())))
      .catch(() => {});
    return;
  }

  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });
}

async function bootWebApp(): Promise<void> {
  registerOrCleanupServiceWorker();

  const rootEl = document.getElementById('app');
  if (!rootEl) return;

  const params = new URLSearchParams(window.location.search);
  const srcParam = params.get('src');

  let initialGuide: StepGuideV1 | null = null;
  let readOnlyUrl: string | null = null;
  let initialError: string | null = null;

  if (srcParam) {
    try {
      initialGuide = await fetchRemoteStepGuide(srcParam);
      readOnlyUrl = srcParam;
    } catch (err) {
      initialGuide = null;
      const reason = err instanceof Error ? err.message : String(err);
      initialError = `Could not load shared guide from URL (${srcParam}): ${reason}. Loaded your local workspace instead.`;
    }
  }

  if (!initialGuide) {
    initialGuide = await loadActiveGuideLocally();
  }

  let showWelcome = false;
  if (!initialGuide) {
    initialGuide = createEmptyGuide({ title: 'Untitled Step Guide' });
    showWelcome = true;
  }

  rootEl.replaceChildren();
  render(
    <EditorApp
      initialGuide={initialGuide}
      initialReadOnlyUrl={readOnlyUrl}
      initialError={initialError}
      initialShowWelcome={showWelcome}
    />,
    rootEl
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void bootWebApp(), { once: true });
} else {
  void bootWebApp();
}
