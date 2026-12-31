import { Icon } from '@synclab/ui';
import { WorkflowProgressRing } from './WorkflowProgressRing';

export interface WorkflowPlaybackControlProps {
  readonly isPlaying: boolean;
  readonly userPaused: boolean;
  readonly isReducedMotion: boolean;
  readonly registerProgressRing: (el: SVGCircleElement | null) => void;
  readonly onToggle: () => void;
  readonly stageTitle: string;
}

/**
 * Circular pause/resume control combined with the live remaining-time progress ring.
 */
export function WorkflowPlaybackControl({
  userPaused,
  isReducedMotion,
  registerProgressRing,
  onToggle,
  stageTitle,
}: WorkflowPlaybackControlProps) {
  const showPlayIcon = userPaused || isReducedMotion;
  const label = isReducedMotion
    ? `Automatic workflow playback disabled by reduced motion (${stageTitle})`
    : userPaused
      ? `Resume workflow playback from ${stageTitle}`
      : `Pause workflow playback at ${stageTitle}`;

  return (
    <button
      type="button"
      data-workflow-playback-toggle="true"
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      disabled={isReducedMotion}
      aria-label={label}
      aria-pressed={userPaused}
      className="relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#fafafa] transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60a5fa] disabled:cursor-not-allowed disabled:opacity-50"
    >
      <WorkflowProgressRing
        registerProgressRing={registerProgressRing}
        isReducedMotion={isReducedMotion}
      />
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <Icon name={showPlayIcon ? 'play' : 'pause'} size={10} />
      </span>
    </button>
  );
}
