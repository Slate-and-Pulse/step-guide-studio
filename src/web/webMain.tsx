import { render } from 'preact';
import { STARTER_DEMOS } from '../core/demos.js';
import type { StepGuideV1 } from '../core/schema.js';
import { EditorApp } from '../ui/EditorApp.js';
import { fetchRemoteStepGuide, loadActiveGuideLocally } from './localStore.js';

function registerOrCleanupServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  const host = window.location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

  if (isLocal) {
    // Unregister SW on localhost so local dev and Playwright tests always load fresh bundles
    void navigator.serviceWorker
      .getRegistrations()
      .then(regs => Promise.all(regs.map(r => r.unregister())))
      .catch(() => {});
    return;
  }

  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {});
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

  if (!initialGuide) {
    initialGuide = structuredClone(STARTER_DEMOS[0]!);
  }

  render(
    <EditorApp
      initialGuide={initialGuide}
      initialReadOnlyUrl={readOnlyUrl}
      initialError={initialError}
    />,
    rootEl
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void bootWebApp(), { once: true });
} else {
  void bootWebApp();
}
