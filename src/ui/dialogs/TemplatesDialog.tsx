import type { JSX, RefObject } from 'preact';
import { STARTER_DEMOS } from '../../core/demos.js';
import type { StepGuideV1 } from '../../core/schema.js';
import { type GuideTemplate, WORKFLOW_TEMPLATES } from '../../core/templates.js';

export interface TemplatesDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
  onLoadTemplate: (template: GuideTemplate) => void;
  onLoadDemo: (demo: StepGuideV1) => void;
}

export function TemplatesDialog({
  dialogRef,
  onLoadTemplate,
  onLoadDemo,
}: TemplatesDialogProps): JSX.Element {
  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog"
      aria-labelledby="sg-templates-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <h1 id="sg-templates-title" class="sg-dialog-title">
          Templates & Example Guides
        </h1>
        <form method="dialog">
          <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
            Close
          </button>
        </form>
      </div>

      <div class="sg-dialog-body">
        <h2 class="sg-dialog-subhead" style={{ marginTop: 0 }}>
          Starter Templates
        </h2>
        <div class="sg-template-grid">
          {WORKFLOW_TEMPLATES.map(tpl => (
            <button
              key={tpl.id}
              type="button"
              class="sg-demo-card sg-template-card"
              onClick={() => onLoadTemplate(tpl)}
            >
              <div class="sg-template-head">
                <strong>{tpl.name}</strong>
                <small>{tpl.badge}</small>
              </div>
              <span>{tpl.summary}</span>
            </button>
          ))}
        </div>

        <h2 class="sg-dialog-subhead">Example Guides</h2>
        <div class="sg-demo-cards">
          {STARTER_DEMOS.map(demo => (
            <button
              key={demo.id}
              type="button"
              class="sg-demo-card"
              onClick={() => onLoadDemo(demo)}
            >
              <strong>{demo.title}</strong>
              <span>{demo.subtitle}</span>
              <small>
                {demo.steps.length} steps ·{' '}
                {demo.defaultViewMode === 'tour' ? 'Interactive Tour' : 'Scrollable Guide'}
              </small>
            </button>
          ))}
        </div>
      </div>
    </dialog>
  );
}
