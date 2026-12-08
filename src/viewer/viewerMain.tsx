import { render } from 'preact';
import type { StepGuideV1 } from '../core/schema.js';
import { validateStepGuide } from '../core/validate.js';
import { ViewerApp } from './ViewerApp.js';

declare global {
  interface Window {
    __sgBootViewer?: () => void;
  }
}

function bootStandaloneViewer(): void {
  const rootEl = document.getElementById('app');
  const dataEl = document.getElementById('stepguide-data');
  if (!rootEl || !dataEl) return;

  try {
    const parsed = JSON.parse(dataEl.textContent || '{}') as unknown;
    const validated = validateStepGuide(parsed, { fix: true });
    if (!validated.guide) {
      rootEl.textContent = 'Could not load embedded step guide data.';
      return;
    }
    const guide: StepGuideV1 = validated.guide;
    render(<ViewerApp guide={guide} standalone={true} />, rootEl);
  } catch (err) {
    rootEl.textContent = `Failed to parse embedded step guide: ${
      err instanceof Error ? err.message : String(err)
    }`;
  }
}

window.__sgBootViewer = bootStandaloneViewer;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootStandaloneViewer, { once: true });
} else {
  bootStandaloneViewer();
}
