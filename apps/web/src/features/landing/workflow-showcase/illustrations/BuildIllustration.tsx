import { ReplicaStack } from '../../illustrations/ReplicaStack';

export interface StageIllustrationProps {
  readonly playing: boolean;
  readonly reducedMotion: boolean;
  readonly label: string;
}

export function BuildIllustration({ playing, reducedMotion, label }: StageIllustrationProps) {
  return (
    <svg
      viewBox="0 0 560 460"
      fill="none"
      role="img"
      aria-label={label}
      data-playing={playing ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="wf-stage-svg h-full w-full select-none"
    >
      <g transform="translate(280 228)">
        <ReplicaStack state="connected" expanded />
      </g>
    </svg>
  );
}
