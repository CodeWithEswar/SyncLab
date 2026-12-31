import { useRef } from 'react';
import { WorkflowAccordionItem } from './WorkflowAccordionItem';
import { WORKFLOW_STAGES, type WorkflowStageId } from './workflow-registry';

export interface WorkflowAccordionProps {
  readonly activeStageId: WorkflowStageId;
  readonly isPlaying: boolean;
  readonly userPaused: boolean;
  readonly isReducedMotion: boolean;
  readonly registerProgressRing: (el: SVGCircleElement | null) => void;
  readonly onSelectStage: (id: WorkflowStageId) => void;
  readonly onTogglePause: () => void;
}

/**
 * Single-active auto-progressing workflow accordion supporting full keyboard navigation
 * (ArrowUp, ArrowDown, Home, End) without moving focus during automatic transitions.
 */
export function WorkflowAccordion({
  activeStageId,
  isPlaying,
  userPaused,
  isReducedMotion,
  registerProgressRing,
  onSelectStage,
  onTogglePause,
}: WorkflowAccordionProps) {
  const triggerRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLButtonElement>) => {
    const count = WORKFLOW_STAGES.length;
    let nextIndex = -1;

    if (event.key === 'ArrowDown') nextIndex = (index + 1) % count;
    else if (event.key === 'ArrowUp') nextIndex = (index - 1 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;

    if (nextIndex !== -1) {
      event.preventDefault();
      const target = WORKFLOW_STAGES[nextIndex];
      if (target) {
        onSelectStage(target.id);
        triggerRefs.current[nextIndex]?.focus();
      }
    }
  };

  return (
    <div role="region" aria-label="SyncLab engineering workflow stages" className="flex flex-col">
      {WORKFLOW_STAGES.map((stage, index) => (
        <WorkflowAccordionItem
          key={stage.id}
          stage={stage}
          isActive={stage.id === activeStageId}
          isPlaying={isPlaying}
          userPaused={userPaused}
          isReducedMotion={isReducedMotion}
          registerProgressRing={registerProgressRing}
          onSelect={() => onSelectStage(stage.id)}
          onTogglePause={onTogglePause}
          onKeyDown={(event) => handleKeyDown(index, event)}
          buttonRef={(el) => {
            triggerRefs.current[index] = el;
          }}
        />
      ))}
    </div>
  );
}
