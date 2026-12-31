import { AnimatePresence, motion } from 'framer-motion';
import { Link } from 'react-router';
import { Icon, cn } from '@synclab/ui';
import { WorkflowPlaybackControl } from './WorkflowPlaybackControl';
import type { WorkflowStageMeta } from './workflow-registry';

export interface WorkflowAccordionItemProps {
  readonly stage: WorkflowStageMeta;
  readonly isActive: boolean;
  readonly isPlaying: boolean;
  readonly userPaused: boolean;
  readonly isReducedMotion: boolean;
  readonly registerProgressRing: (el: SVGCircleElement | null) => void;
  readonly onSelect: () => void;
  readonly onTogglePause: () => void;
  readonly onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
  readonly buttonRef: (el: HTMLButtonElement | null) => void;
}

/**
 * Clean Expo-style open accordion item:
 * - Zero numbers, zero divider borders, zero card boxes.
 * - Circular progress/pause ring sits directly adjacent to the active title.
 */
export function WorkflowAccordionItem({
  stage,
  isActive,
  isPlaying,
  userPaused,
  isReducedMotion,
  registerProgressRing,
  onSelect,
  onTogglePause,
  onKeyDown,
  buttonRef,
}: WorkflowAccordionItemProps) {
  const triggerId = `workflow-trigger-${stage.id}`;
  const panelId = `workflow-panel-${stage.id}`;

  return (
    <div className="py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <button
          ref={buttonRef}
          id={triggerId}
          type="button"
          aria-expanded={isActive}
          aria-controls={panelId}
          onClick={onSelect}
          onKeyDown={onKeyDown}
          className={cn(
            'text-left text-[1.25rem] font-semibold leading-snug tracking-[-0.025em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#60a5fa] sm:text-[1.35rem]',
            isActive ? 'text-[#fafafa]' : 'text-[#8b8e96] hover:text-[#d4d4d8]',
          )}
        >
          {stage.title}
        </button>

        {isActive ? (
          <WorkflowPlaybackControl
            isPlaying={isPlaying}
            userPaused={userPaused}
            isReducedMotion={isReducedMotion}
            registerProgressRing={registerProgressRing}
            onToggle={onTogglePause}
            stageTitle={stage.title}
          />
        ) : null}
      </div>

      <AnimatePresence initial={false}>
        {isActive ? (
          <motion.div
            id={panelId}
            role="region"
            aria-labelledby={triggerId}
            initial={isReducedMotion ? { opacity: 1, height: 'auto' } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={isReducedMotion ? { opacity: 0, height: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: isReducedMotion ? 0 : 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-3 pt-2.5 pb-2">
              <p className="max-w-[23rem] text-[0.9375rem] leading-[1.55] text-[#9a9ea6]">
                {stage.description}
              </p>
              <Link
                to={stage.href}
                className="group inline-flex items-center gap-1.5 text-[0.875rem] font-medium text-[#60a5fa] transition-colors hover:text-[#93c5fd] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#60a5fa]"
              >
                <span>{stage.ctaLabel}</span>
                <Icon
                  name="arrowRight"
                  size={14}
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
