import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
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
  onDeleteSteps?: (ids: readonly string[]) => void;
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
  onDeleteSteps,
  onReorderSteps,
  onRequestClearGuide,
}: StepSidebarProps): JSX.Element {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [compactMode, setCompactMode] = useState<boolean>(false);
  const [filterQuery, setFilterQuery] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() =>
    selectedStepId ? new Set([selectedStepId]) : new Set()
  );
  const selectedIdsRef = useRef<Set<string>>(selectedIds);
  const anchorIdRef = useRef<string | null>(selectedStepId);
  const activeStepIdRef = useRef<string | null>(selectedStepId);
  const prevPropSelectedIdRef = useRef<string | null>(selectedStepId);
  const pendingInternalSelectIdsRef = useRef<string[]>([]);
  const shouldFocusSelectedRef = useRef<boolean>(false);
  const stepListRef = useRef<HTMLOListElement | null>(null);

  const updateSelectedIds = (next: Set<string>) => {
    selectedIdsRef.current = next;
    setSelectedIds(next);
  };

  const emitSelectStep = (id: string) => {
    const queue = pendingInternalSelectIdsRef.current;
    queue.push(id);
    if (queue.length > 20) queue.splice(0, queue.length - 20);
    onSelectStep(id);
  };

  useEffect(() => {
    if (!newlyCreatedStepId) return;
    setFilterQuery('');
  }, [newlyCreatedStepId]);

  // Synchronously prune deleted step IDs without ever wiping a valid multi-selection
  useLayoutEffect(() => {
    const validIds = new Set(steps.map(s => s.id));
    const current = selectedIdsRef.current;
    let changed = false;
    const pruned = new Set<string>();
    for (const id of current) {
      if (validIds.has(id)) pruned.add(id);
      else changed = true;
    }
    if (pruned.size === 0 && selectedStepId && validIds.has(selectedStepId)) {
      pruned.add(selectedStepId);
      changed = true;
    }
    if (changed) {
      updateSelectedIds(pruned);
    }
  }, [steps, selectedStepId]);

  // Synchronously reconcile truly external selectedStepId changes (ignoring our own rapid keyboard/click transitions)
  useLayoutEffect(() => {
    if (selectedStepId === prevPropSelectedIdRef.current) return;
    prevPropSelectedIdRef.current = selectedStepId;

    if (!selectedStepId) {
      pendingInternalSelectIdsRef.current = [];
      activeStepIdRef.current = null;
      anchorIdRef.current = null;
      if (selectedIdsRef.current.size > 0) {
        updateSelectedIds(new Set());
      }
      return;
    }

    const queue = pendingInternalSelectIdsRef.current;
    const matchIdx = queue.indexOf(selectedStepId);
    if (matchIdx >= 0) {
      queue.splice(0, matchIdx + 1);
      return;
    }

    if (!selectedIdsRef.current.has(selectedStepId)) {
      activeStepIdRef.current = selectedStepId;
      anchorIdRef.current = selectedStepId;
      updateSelectedIds(new Set([selectedStepId]));
    }
  }, [selectedStepId]);

  useEffect(() => {
    if (!selectedStepId || !stepListRef.current) return;
    const isNewlyCreated = newlyCreatedStepId === selectedStepId;
    const shouldFocus = isNewlyCreated || shouldFocusSelectedRef.current;
    shouldFocusSelectedRef.current = false;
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
      if (shouldFocus) {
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

  const visibleStepIds = visibleEntries.map(e => e.step.id);

  const selectRangeTo = (targetId: string) => {
    const anchor =
      anchorIdRef.current && visibleStepIds.includes(anchorIdRef.current)
        ? anchorIdRef.current
        : selectedStepId && visibleStepIds.includes(selectedStepId)
          ? selectedStepId
          : targetId;
    anchorIdRef.current = anchor;
    const aIdx = visibleStepIds.indexOf(anchor);
    const tIdx = visibleStepIds.indexOf(targetId);
    if (aIdx < 0 || tIdx < 0) {
      updateSelectedIds(new Set([targetId]));
    } else {
      const lo = Math.min(aIdx, tIdx);
      const hi = Math.max(aIdx, tIdx);
      updateSelectedIds(new Set(visibleStepIds.slice(lo, hi + 1)));
    }
    activeStepIdRef.current = targetId;
    emitSelectStep(targetId);
  };

  const handleStepClick = (stepId: string, e: MouseEvent) => {
    if (e.shiftKey) {
      e.preventDefault();
      selectRangeTo(stepId);
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const next = new Set(selectedIdsRef.current);
      if (next.has(stepId)) {
        if (next.size > 1) next.delete(stepId);
      } else {
        next.add(stepId);
      }
      updateSelectedIds(next);
      anchorIdRef.current = stepId;
      activeStepIdRef.current = stepId;
      emitSelectStep(stepId);
      return;
    }
    anchorIdRef.current = stepId;
    activeStepIdRef.current = stepId;
    updateSelectedIds(new Set([stepId]));
    emitSelectStep(stepId);
  };

  const triggerDeleteSelected = () => {
    const currentSel = selectedIdsRef.current;
    const idsToDelete =
      currentSel.size > 0
        ? steps.filter(s => currentSel.has(s.id)).map(s => s.id)
        : selectedStepId
          ? [selectedStepId]
          : [];
    if (idsToDelete.length === 0) return;
    shouldFocusSelectedRef.current = true;
    updateSelectedIds(new Set());
    if (onDeleteSteps) {
      onDeleteSteps(idsToDelete);
    } else {
      for (const id of idsToDelete) {
        onDeleteStep(id);
      }
    }
  };

  const handleListKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (visibleStepIds.length === 0) return;

    const activeId =
      activeStepIdRef.current && visibleStepIds.includes(activeStepIdRef.current)
        ? activeStepIdRef.current
        : selectedStepId && visibleStepIds.includes(selectedStepId)
          ? selectedStepId
          : visibleStepIds[0]!;
    const currentIdx = Math.max(0, visibleStepIds.indexOf(activeId));

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      let nextIdx = currentIdx;
      if (e.key === 'ArrowDown') nextIdx = Math.min(visibleStepIds.length - 1, currentIdx + 1);
      else if (e.key === 'ArrowUp') nextIdx = Math.max(0, currentIdx - 1);
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = visibleStepIds.length - 1;

      const nextId = visibleStepIds[nextIdx];
      if (!nextId) return;

      shouldFocusSelectedRef.current = true;
      if (e.shiftKey) {
        if (!anchorIdRef.current || !visibleStepIds.includes(anchorIdRef.current)) {
          anchorIdRef.current = activeId;
        }
        selectRangeTo(nextId);
      } else {
        anchorIdRef.current = nextId;
        activeStepIdRef.current = nextId;
        updateSelectedIds(new Set([nextId]));
        emitSelectStep(nextId);
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      e.stopPropagation();
      updateSelectedIds(new Set(visibleStepIds));
      anchorIdRef.current = visibleStepIds[0] ?? null;
      return;
    }

    if (e.key === 'Escape' && selectedIdsRef.current.size > 1 && selectedStepId) {
      e.preventDefault();
      e.stopPropagation();
      updateSelectedIds(new Set([selectedStepId]));
      anchorIdRef.current = selectedStepId;
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      // Do not intercept Backspace/Delete if focus is on an unrelated header button
      if (target && !target.closest('.sg-step-list')) return;
      e.preventDefault();
      e.stopPropagation();
      triggerDeleteSelected();
    }
  };

  const multiCount = selectedIds.size;

  return (
    <aside class="sg-sidebar" aria-label="Guide steps" onKeyDown={handleListKeyDown}>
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

        {multiCount > 1 ? (
          <div
            class="sg-step-multiselect-bar"
            role="status"
            data-testid="step-multiselect-bar"
          >
            <span class="sg-step-multiselect-count">{multiCount} selected</span>
            <div class="sg-inline-row" style={{ gap: '4px' }}>
              <button
                type="button"
                class="sg-btn sg-btn-danger sg-btn-xs"
                data-testid="delete-selected-steps-btn"
                title="Delete selected steps (Delete)"
                onClick={triggerDeleteSelected}
              >
                Delete ({multiCount})
              </button>
              <button
                type="button"
                class="sg-btn sg-btn-ghost sg-btn-xs"
                onClick={() => {
                  if (selectedStepId) {
                    updateSelectedIds(new Set([selectedStepId]));
                    anchorIdRef.current = selectedStepId;
                  }
                }}
              >
                Clear
              </button>
            </div>
          </div>
        ) : null}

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
        tabIndex={-1}
        aria-label="Steps list (use Up/Down arrows to navigate, Shift to multi-select, Delete to remove)"
        class={compactMode ? 'sg-step-list sg-step-list-compact' : 'sg-step-list'}
      >
        {visibleEntries.map(({ step, index }) => {
          const isSelected = step.id === selectedStepId;
          const isMultiSelected = multiCount > 1 && selectedIds.has(step.id);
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
              data-multi-selected={isMultiSelected ? 'true' : undefined}
              class={[
                'sg-step-item',
                `sg-step-kind-${meta.tone}`,
                isSelected ? 'sg-step-item-active' : '',
                isMultiSelected ? 'sg-step-item-multi-selected' : '',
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
                aria-pressed={isMultiSelected ? true : undefined}
                onClick={e => handleStepClick(step.id, e)}
              >
                <div class="sg-step-item-top">
                  <span class="sg-step-num">{index + 1}</span>
                  {isMultiSelected ? (
                    <span class="sg-step-multi-check" aria-hidden="true">
                      ✓
                    </span>
                  ) : null}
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
