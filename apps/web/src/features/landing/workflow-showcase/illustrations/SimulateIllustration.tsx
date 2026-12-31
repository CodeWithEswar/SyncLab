import type { StageIllustrationProps } from './BuildIllustration';

import { ReplicaDevice } from '../primitives/ReplicaDevice';

export function SimulateIllustration({ playing, reducedMotion, label }: StageIllustrationProps) {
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
      <g>
        <ReplicaDevice x={362} y={92} status="online" />
        <ReplicaDevice x={215} y={132} status="online" />
      </g>
      <g className="wf-anim-queue">
        <ReplicaDevice x={82} y={182} status="isolated" />
      </g>
    </svg>
  );
}
