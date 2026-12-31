import type { StageIllustrationProps } from './BuildIllustration';
import { ReplicaStack } from '../../illustrations/ReplicaStack';
import { ReplicaDevice } from '../primitives/ReplicaDevice';
import { DataPacket } from '../primitives/DataPacket';
export function SynchronizeIllustration({ playing, reducedMotion, label }: StageIllustrationProps) {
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
      <g transform="translate(280 111) scale(.58)">
        <ReplicaStack state="connected" />
      </g>
      <ReplicaDevice x={48} y={171} status="online" />
      <ReplicaDevice x={512} y={171} status="online" facingLeft />
      {[0, 0.5, 1].map((delay) => (
        <g key={delay}>
          <DataPacket
            path="M185 278 Q250 265 276 175"
            color="var(--information)"
            radius={5}
            durationSec={2.3}
            delaySec={delay}
            playing={playing}
            reducedMotion={reducedMotion}
          />
          <DataPacket
            path="M288 175 Q315 265 375 278"
            color="var(--success-foreground)"
            radius={5}
            durationSec={2.3}
            delaySec={delay}
            playing={playing}
            reducedMotion={reducedMotion}
          />
        </g>
      ))}
    </svg>
  );
}
