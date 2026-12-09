import type { JSX, RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { BUILT_IN_HELP_GUIDES } from '../core/helpGuides.js';
import type { GuideThemeId } from '../core/schema.js';
import { ViewerApp } from '../viewer/ViewerApp.js';

export interface HelpGuidesDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
  isOpen: boolean;
  activeGuideId: string;
  activeThemeId: GuideThemeId;
  onSelectGuide: (guideId: string) => void;
  onClose: () => void;
}

export function HelpGuidesDialog({
  dialogRef,
  isOpen,
  activeGuideId,
  activeThemeId,
  onSelectGuide,
  onClose,
}: HelpGuidesDialogProps): JSX.Element {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const activeMeta =
    BUILT_IN_HELP_GUIDES.find(item => item.id === activeGuideId) ?? BUILT_IN_HELP_GUIDES[0]!;

  useEffect(() => {
    if (isOpen && stageRef.current) {
      stageRef.current.scrollTop = 0;
    }
  }, [isOpen, activeMeta.id]);

  const themedGuide = {
    ...activeMeta.guide,
    theme: activeThemeId,
  };

  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog sg-help-guides-dialog"
      aria-labelledby="sg-help-guides-title"
      data-testid="help-guides-dialog"
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <div>
          <h1 id="sg-help-guides-title" class="sg-dialog-title">
            Step Guide Studio Guides
          </h1>
          <p class="sg-help-guides-sub">
            Interactive walkthroughs of core sections and features (your open guide stays untouched).
          </p>
        </div>
        <form method="dialog">
          <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close guides">
            Close
          </button>
        </form>
      </div>

      <nav class="sg-help-guides-nav" aria-label="Choose a built-in guide">
        {BUILT_IN_HELP_GUIDES.map(item => {
          const isActive = item.id === activeMeta.id;
          return (
            <button
              key={item.id}
              type="button"
              class={isActive ? 'sg-help-guide-tab sg-help-guide-tab-active' : 'sg-help-guide-tab'}
              aria-current={isActive ? 'true' : undefined}
              onClick={() => onSelectGuide(item.id)}
            >
              <strong>{item.shortTitle}</strong>
              <span>{item.badge}</span>
            </button>
          );
        })}
      </nav>

      <div ref={stageRef} class="sg-help-guides-stage">
        {isOpen ? (
          <ViewerApp
            key={activeMeta.id}
            guide={themedGuide}
            initialMode="tour"
            standalone={false}
            canPrint={false}
          />
        ) : null}
      </div>
    </dialog>
  );
}
