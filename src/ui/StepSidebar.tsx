import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { StepItem, StepKind } from '../core/schema.js';

export interface StepSidebarProps {
  steps: readonly StepItem[];
  selectedStepId: string | null;
  onSelectStep: (id: string) => void;
  onAddStep: (kind: StepKind) => void;
  onDuplicateStep: (id: string) => void;
  onDeleteStep: (id: string) => void;
  onReorderSteps: (fromIndex: number, toIndex: number) => void;
}

function kindLabel(kind: StepKind): string {
  switch (kind) {
    case 'image':
      return 'IMG';
    case 'code':
      return 'CODE';
    case 'diagram':
      return 'SVG';
    case 'note':
      return 'NOTE';
  }
}

export function StepSidebar({
  steps,
  selectedStepId,
  onSelectStep,
  onAddStep,
  onDuplicateStep,
  onDeleteStep,
  onReorderSteps,
}: StepSidebarProps): JSX.Element {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  return (
    <aside class="sg-sidebar" aria-label="Guide steps">
      <div class="sg-sidebar-header">
        <h2 class="sg-panel-heading">Steps ({steps.length})</h2>
        <div class="sg-add-step-row" role="group" aria-label="Add step by type">
          <button
            type="button"
            class="sg-btn sg-btn-primary sg-btn-xs"
            onClick={() => onAddStep('image')}
          >
            + Screen
          </button>
          <button
            type="button"
            class="sg-btn sg-btn-xs"
            onClick={() => onAddStep('note')}
          >
            + Note
          </button>
          <button
            type="button"
            class="sg-btn sg-btn-xs"
            onClick={() => onAddStep('code')}
          >
            + Code
          </button>
          <button
            type="button"
            class="sg-btn sg-btn-xs"
            onClick={() => onAddStep('diagram')}
          >
            + SVG
          </button>
        </div>
      </div>

      <ol class="sg-step-list">
        {steps.map((step, index) => {
          const isSelected = step.id === selectedStepId;
          const isDropTarget = overIndex === index && dragIndex !== null && dragIndex !== index;
          const redactionCount = step.annotations.filter(a => a.type === 'redaction').length;
          const hotspotCount = step.annotations.filter(a => a.type === 'hotspot').length;

          return (
            <li
              key={step.id}
              class={[
                'sg-step-item',
                isSelected ? 'sg-step-item-active' : '',
                isDropTarget ? 'sg-step-item-drop' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              draggable
              onDragStart={e => {
                setDragIndex(index);
                e.dataTransfer?.setData('text/plain', String(index));
              }}
              onDragOver={e => {
                e.preventDefault();
                if (overIndex !== index) setOverIndex(index);
              }}
              onDragLeave={() => {
                if (overIndex === index) setOverIndex(null);
              }}
              onDrop={e => {
                e.preventDefault();
                const from = dragIndex;
                setDragIndex(null);
                setOverIndex(null);
                if (from !== null && from !== index) {
                  onReorderSteps(from, index);
                }
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
            >
              <button
                type="button"
                class="sg-step-select-btn"
                aria-current={isSelected ? 'step' : undefined}
                onClick={() => onSelectStep(step.id)}
              >
                <div class="sg-step-item-top">
                  <span class="sg-step-num">{index + 1}</span>
                  <span class="sg-kind-tag">{kindLabel(step.kind)}</span>
                  {hotspotCount > 0 ? (
                    <span class="sg-mini-pill" title="Interactive hotspots">
                      ● {hotspotCount}
                    </span>
                  ) : null}
                  {redactionCount > 0 ? (
                    <span class="sg-mini-pill sg-mini-pill-warn" title="Unbaked redactions">
                      Redacted {redactionCount}
                    </span>
                  ) : null}
                </div>
                {step.media ? (
                  <img src={step.media.src} alt="" class="sg-step-thumb" draggable={false} />
                ) : null}
                <div class="sg-step-item-title">{step.title}</div>
              </button>

              <div class="sg-step-item-actions">
                <button
                  type="button"
                  class="sg-icon-btn"
                  aria-label={`Move step ${index + 1} up`}
                  title="Move up"
                  disabled={index === 0}
                  onClick={() => onReorderSteps(index, index - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  class="sg-icon-btn"
                  aria-label={`Move step ${index + 1} down`}
                  title="Move down"
                  disabled={index === steps.length - 1}
                  onClick={() => onReorderSteps(index, index + 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  class="sg-icon-btn"
                  aria-label={`Duplicate step ${index + 1}`}
                  title="Duplicate step"
                  onClick={() => onDuplicateStep(step.id)}
                >
                  ⧉
                </button>
                <button
                  type="button"
                  class="sg-icon-btn sg-icon-btn-danger"
                  aria-label={`Delete step ${index + 1}`}
                  title="Delete step"
                  onClick={() => onDeleteStep(step.id)}
                >
                  ×
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
