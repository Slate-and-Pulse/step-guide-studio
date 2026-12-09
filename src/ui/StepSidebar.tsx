import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { StepItem, StepKind } from '../core/schema.js';
import {
  IconCardsGrid,
  IconCode,
  IconCompactList,
  IconDiagram,
  IconImage,
  IconNote,
  IconTrash,
} from './Icons.js';

export interface StepSidebarProps {
  steps: readonly StepItem[];
  selectedStepId: string | null;
  newlyCreatedStepId?: string | null;
  onSelectStep: (id: string) => void;
  onAddStep: (kind: StepKind) => void;
  onDuplicateStep: (id: string) => void;
  onDeleteStep: (id: string) => void;
  onReorderSteps: (fromIndex: number, toIndex: number) => void;
  onRequestClearGuide?: () => void;
}

function kindMeta(kind: StepKind): { label: string; icon: JSX.Element; tone: string } {
  switch (kind) {
    case 'image':
      return { label: 'Screen', icon: <IconImage size={12} />, tone: 'screen' };
    case 'code':
      return { label: 'Code', icon: <IconCode size={12} />, tone: 'code' };
    case 'diagram':
      return { label: 'Diagram', icon: <IconDiagram size={12} />, tone: 'diagram' };
    case 'note':
      return { label: 'Text', icon: <IconNote size={12} />, tone: 'note' };
  }
}

export function StepSidebar({
  steps,
  selectedStepId,
  newlyCreatedStepId = null,
  onSelectStep,
  onAddStep,
  onDuplicateStep,
  onDeleteStep,
  onReorderSteps,
  onRequestClearGuide,
}: StepSidebarProps): JSX.Element {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [compactMode, setCompactMode] = useState<boolean>(false);
  const [filterQuery, setFilterQuery] = useState<string>('');
  const stepListRef = useRef<HTMLOListElement | null>(null);

  useEffect(() => {
    if (!newlyCreatedStepId) return;
    setFilterQuery('');
  }, [newlyCreatedStepId]);

  useEffect(() => {
    if (!selectedStepId || !stepListRef.current) return;
    const isNewlyCreated = newlyCreatedStepId === selectedStepId;
    const raf = requestAnimationFrame(() => {
      const listEl = stepListRef.current;
      if (!listEl) return;
      const items = listEl.querySelectorAll<HTMLLIElement>('li[data-step-id]');
      let targetLi: HTMLLIElement | null = null;
      for (const li of items) {
        if (li.dataset.stepId === selectedStepId) {
          targetLi = li;
          break;
        }
      }
      if (!targetLi) return;
      targetLi.scrollIntoView({
        block: isNewlyCreated ? 'center' : 'nearest',
        behavior: 'smooth',
      });
      if (isNewlyCreated) {
        const selectBtn = targetLi.querySelector<HTMLButtonElement>('.sg-step-select-btn');
        selectBtn?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [selectedStepId, newlyCreatedStepId, steps.length]);

  const normalizedQuery = filterQuery.trim().toLowerCase();
  const visibleEntries = steps
    .map((step, index) => ({ step, index }))
    .filter(({ step }) => {
      if (!normalizedQuery) return true;
      return (
        step.title.toLowerCase().includes(normalizedQuery) ||
        step.kind.toLowerCase().includes(normalizedQuery) ||
        (step.bodyMarkdown?.toLowerCase().includes(normalizedQuery) ?? false)
      );
    });

  return (
    <aside class="sg-sidebar" aria-label="Guide steps">
      <div class="sg-sidebar-header">
        <div class="sg-sidebar-title-row">
          <h2 class="sg-panel-heading">Steps ({steps.length})</h2>
          <div class="sg-inline-row" style={{ gap: '4px' }}>
            {onRequestClearGuide ? (
              <button
                type="button"
                class="sg-icon-toggle-btn sg-icon-toggle-danger"
                disabled={steps.length === 0}
                title="Clear all steps in this guide"
                aria-label="Clear all steps in this guide"
                onClick={onRequestClearGuide}
              >
                <IconTrash size={14} />
              </button>
            ) : null}
            <button
              type="button"
              class="sg-icon-toggle-btn"
              aria-pressed={compactMode}
              title={compactMode ? 'Switch to screenshot cards view' : 'Switch to compact list view'}
              aria-label={compactMode ? 'Switch to screenshot cards view' : 'Switch to compact list view'}
              onClick={() => setCompactMode(prev => !prev)}
            >
              {compactMode ? <IconCardsGrid size={14} /> : <IconCompactList size={14} />}
            </button>
          </div>
        </div>

        <div class="sg-add-step-grid" role="group" aria-label="Add step by type">
          <button
            type="button"
            class="sg-add-step-btn sg-add-step-screen"
            onClick={() => onAddStep('image')}
          >
            <IconImage size={13} />
            <span>+ Screen</span>
          </button>
          <button
            type="button"
            class="sg-add-step-btn"
            onClick={() => onAddStep('note')}
          >
            <IconNote size={13} />
            <span>+ Text</span>
          </button>
          <button
            type="button"
            class="sg-add-step-btn"
            onClick={() => onAddStep('code')}
          >
            <IconCode size={13} />
            <span>+ Code</span>
          </button>
          <button
            type="button"
            class="sg-add-step-btn"
            onClick={() => onAddStep('diagram')}
          >
            <IconDiagram size={13} />
            <span>+ Diagram</span>
          </button>
        </div>

        {steps.length >= 5 ? (
          <div class="sg-sidebar-filter">
            <input
              type="search"
              class="sg-input sg-sidebar-search"
              placeholder="Filter steps..."
              aria-label="Filter steps"
              value={filterQuery}
              onInput={e => setFilterQuery((e.currentTarget as HTMLInputElement).value)}
            />
          </div>
        ) : null}
      </div>

      <ol
        ref={stepListRef}
        class={compactMode ? 'sg-step-list sg-step-list-compact' : 'sg-step-list'}
      >
        {visibleEntries.map(({ step, index }) => {
          const isSelected = step.id === selectedStepId;
          const isNewlyCreated = step.id === newlyCreatedStepId;
          const isDropTarget = overIndex === index && dragIndex !== null && dragIndex !== index;
          const redactionCount = step.media?.redactionsBaked
            ? 0
            : step.annotations.filter(a => a.type === 'redaction').length;
          const hotspotCount = step.annotations.filter(a => a.type === 'hotspot').length;
          const totalAnnotations = step.annotations.length;
          const meta = kindMeta(step.kind);

          return (
            <li
              key={step.id}
              data-step-id={step.id}
              class={[
                'sg-step-item',
                `sg-step-kind-${meta.tone}`,
                isSelected ? 'sg-step-item-active' : '',
                isNewlyCreated ? 'sg-step-item-new' : '',
                isDropTarget ? 'sg-step-item-drop' : '',
                compactMode ? 'sg-step-item-compact' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              draggable={!normalizedQuery}
              onDragStart={e => {
                if (normalizedQuery) return;
                setDragIndex(index);
                e.dataTransfer?.setData('text/plain', String(index));
              }}
              onDragOver={e => {
                if (normalizedQuery) return;
                e.preventDefault();
                if (overIndex !== index) setOverIndex(index);
              }}
              onDragLeave={() => {
                if (overIndex === index) setOverIndex(null);
              }}
              onDrop={e => {
                if (normalizedQuery) return;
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
                  <span class={`sg-kind-tag sg-kind-tag-${meta.tone}`}>
                    {meta.icon}
                    <span>{meta.label}</span>
                  </span>
                  {hotspotCount > 0 ? (
                    <span class="sg-mini-pill sg-mini-pill-hotspot" title="Interactive hotspots">
                      ● {hotspotCount}
                    </span>
                  ) : null}
                  {step.choices && step.choices.length > 0 ? (
                    <span class="sg-mini-pill" title="Branching decision paths">
                      ↳ {step.choices.length}
                    </span>
                  ) : null}
                  {redactionCount > 0 ? (
                    <span
                      class="sg-mini-pill sg-mini-pill-warn"
                      title="Sensitive areas will be permanently hidden on export"
                    >
                      Hide {redactionCount}
                    </span>
                  ) : null}
                </div>

                {!compactMode && step.kind === 'image' ? (
                  step.media ? (
                    <div class="sg-step-thumb-frame">
                      <img src={step.media.src} alt="" class="sg-step-thumb" draggable={false} />
                      {totalAnnotations > 0 ? (
                        <span class="sg-thumb-badge" aria-hidden="true">
                          {totalAnnotations} {totalAnnotations === 1 ? 'mark' : 'marks'}
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <div class="sg-step-thumb-empty" aria-hidden="true">
                      <IconImage size={16} />
                      <span>No screenshot yet</span>
                    </div>
                  )
                ) : null}

                {!compactMode && step.kind === 'code' && step.codeBlock?.code ? (
                  <div class="sg-step-snippet-preview" aria-hidden="true">
                    <code>{step.codeBlock.code.split('\n')[0]}</code>
                  </div>
                ) : null}

                <div class="sg-step-item-title">{step.title}</div>
              </button>

              <div class="sg-step-item-actions">
                <span class="sg-step-id-hint" aria-hidden="true">
                  {step.id}
                </span>
                <div class="sg-step-action-btns">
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
              </div>
            </li>
          );
        })}
      </ol>

      {visibleEntries.length === 0 && steps.length > 0 ? (
        <p class="sg-muted-hint sg-sidebar-empty-filter">
          No steps match "{filterQuery}".
        </p>
      ) : null}
    </aside>
  );
}
