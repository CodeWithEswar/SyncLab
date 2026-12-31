import type { StageIllustrationProps } from './BuildIllustration';
import { ReplicaStack } from '../../illustrations/ReplicaStack';

import { DataPacket } from '../primitives/DataPacket';
export function RecoverIllustration({ playing, reducedMotion, label }: StageIllustrationProps) {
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
      <g transform="translate(135 116) scale(.58)">
        <ReplicaStack state="pending" />
      </g>
      <g transform="translate(425 116) scale(.58)">
        <ReplicaStack state="recovery" />
      </g>
      {[0, 1, 2].map((delay) => (
        <g key={delay}>
          <DataPacket
            path="M135 189 Q140 289 280 290"
            radius={6}
            color="var(--warning)"
            durationSec={3}
            delaySec={delay}
            playing={playing}
            reducedMotion={reducedMotion}
          />
          <DataPacket
            path="M425 189 Q420 289 280 290"
            radius={6}
            color="var(--information)"
            durationSec={3}
            delaySec={delay}
            playing={playing}
            reducedMotion={reducedMotion}
          />
        </g>
      ))}
      <g transform="translate(280 300) scale(.75)">
        <ReplicaStack state="converged" />
      </g>
    </svg>
  );
}
