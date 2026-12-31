import { useId, useRef } from 'react';
import { cn } from '@synclab/ui';
import { useNetworkAnimation } from '../hooks/use-network-animation';
import { useVisibility } from '../hooks/use-visibility';
import { ReplicaStack } from '../illustrations/ReplicaStack';

// A tapered train of receipt packets follows each replica in its orbital plane.
function Orbit({ reverse = false, paint }: { readonly reverse?: boolean; readonly paint: string }) {
  return (
    <g transform={reverse ? 'rotate(42) scale(1 .61)' : 'rotate(-38) scale(1 .64)'}>
      <g className={cn('sl-satellites', reverse && 'sl-satellites-reverse')}>
        {[0, 120, 240].map((angle) => (
          <g key={angle} transform={`rotate(${angle})`}>
            {Array.from({ length: 16 }, (_, i) => {
              const a = (reverse ? 1 : -1) * i * 0.089;
              const r = reverse ? 252 : 262;
              return (
                <circle
                  key={i}
                  cx={r * Math.cos(a)}
                  cy={r * Math.sin(a)}
                  r={i === 0 ? 8 : 3.4 - i * 0.14}
                  fill={paint}
                  opacity={1 - i / 19}
                />
              );
            })}
          </g>
        ))}
      </g>
    </g>
  );
}

export function HeroNetworkGraphic({
  className,
  paused,
}: {
  readonly className?: string;
  readonly paused: boolean;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const visible = useVisibility(wrapperRef);
  const { state, isRunning } = useNetworkAnimation(visible && !paused);
  const id = useId();
  return (
    <div ref={wrapperRef} className={cn('relative mx-auto aspect-square w-full', className)}>
      <svg
        className="sl-replicas size-full"
        data-playing={isRunning}
        viewBox="-280 -280 560 560"
        role="img"
        aria-label="Illustrative radial distributed replica network centered on the SyncLab logo. Updates move around a three-dimensional stack and converge as the connection recovers."
      >
        <defs>
          <radialGradient id={id} cx=".3" cy=".25" r=".8">
            <stop stopColor="white" />
            <stop offset=".48" stopColor="#b7c8e5" />
            <stop offset="1" stopColor="#53627d" />
          </radialGradient>
        </defs>
        <g aria-hidden="true">
          <Orbit paint={`url(#${id})`} />
          <Orbit reverse paint="var(--information)" />
        </g>
        <ReplicaStack state={state} />
      </svg>
    </div>
  );
}
