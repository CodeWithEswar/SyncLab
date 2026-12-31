import { useRef } from 'react';
import { useWorkflowPlayback } from './hooks/useWorkflowPlayback';
import { useWorkflowVisibility } from './hooks/useWorkflowVisibility';
import { WorkflowAccordion } from './WorkflowAccordion';
import { WorkflowIllustration } from './WorkflowIllustration';
import './styles/workflow-showcase.css';

function shouldPauseForFocus(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('[data-workflow-playback-toggle]')) return false;
  try {
    return target.matches(':focus-visible');
  } catch {
    return false;
  }
}

/**
 * Minimalist dark obsidian Engineering Workflow Showcase matching the Expo reference.
 * Fixed crisp desktop height prevents layout jumps when switching stages.
 */
export function EngineeringWorkflowSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const isVisible = useWorkflowVisibility(sectionRef);
  const playback = useWorkflowPlayback(isVisible);
  const illustrationPlaying = isVisible && !playback.userPaused && !playback.isReducedMotion;

  return (
    <section
      ref={sectionRef}
      id="workflow"
      aria-labelledby="engineering-workflow-heading"
      className="sl-container"
    >
      <div
        onFocusCapture={(event) => playback.setFocusPaused(shouldPauseForFocus(event.target))}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            playback.setFocusPaused(false);
          }
        }}
        className="wf-surface rounded-[var(--radius-xxl)] px-5 py-8 sm:p-10 lg:min-h-[576px]"
      >
        <div className="grid lg:min-h-[496px] min-w-0 gap-8 lg:grid-cols-[minmax(0,44fr)_minmax(0,56fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-6">
          {/* Heading: row 1 col 1 on desktop; 1st on mobile */}
          <div className="min-w-0 lg:col-start-1 lg:row-start-1">
            <h2
              id="engineering-workflow-heading"
              className="text-center text-[clamp(1.4rem,3vw,2rem)] lg:text-left font-semibold leading-[1.12] tracking-[-0.035em] text-[#fafafa]"
            >
              <span className="block">Building blocks</span>
              <span className="block">for resilient workflows</span>
            </h2>
          </div>

          {/* Single Illustration floating freely on the panel: col 2 on desktop; 2nd on mobile */}
          <div className="flex min-w-0 items-center justify-center lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <WorkflowIllustration
              activeStageId={playback.activeStageId}
              isPlaying={illustrationPlaying}
              isReducedMotion={playback.isReducedMotion}
            />
          </div>

          {/* Clean open accordion: anchored cleanly bottom-left on desktop; 3rd on mobile */}
          <div className="min-w-0 lg:col-start-1 lg:row-start-2 lg:self-end">
            <WorkflowAccordion
              activeStageId={playback.activeStageId}
              isPlaying={playback.isPlaying}
              userPaused={playback.userPaused}
              isReducedMotion={playback.isReducedMotion}
              registerProgressRing={playback.registerProgressRing}
              onSelectStage={playback.selectStage}
              onTogglePause={playback.toggleUserPause}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
