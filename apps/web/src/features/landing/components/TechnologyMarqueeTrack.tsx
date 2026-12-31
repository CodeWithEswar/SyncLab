import type { RefObject } from 'react';
import type { TechnologyItem } from '../data/technology-registry';
import { TechnologyLogo } from './TechnologyLogo';

export interface TechnologyMarqueeTrackProps {
  readonly items: readonly TechnologyItem[];
  readonly duplicate?: boolean;
  readonly groupRef?: RefObject<HTMLDivElement | null>;
}

/**
 * Single equal-width repeating group inside the marquee track.
 * Trailing padding-right matches the flex gap so end-to-start spacing is pixel-exact.
 */
export function TechnologyMarqueeTrack({
  items,
  duplicate = false,
  groupRef,
}: TechnologyMarqueeTrackProps) {
  return (
    <div
      ref={groupRef}
      aria-hidden={duplicate ? true : undefined}
      role={duplicate ? undefined : 'list'}
      aria-label={duplicate ? undefined : 'Core technologies powering SyncLab'}
      className="technology-rail-group"
    >
      {items.map((item) =>
        duplicate ? (
          <TechnologyLogo key={`dup-${item.id}`} item={item} duplicate />
        ) : (
          <div key={item.id} role="listitem" className="shrink-0">
            <TechnologyLogo item={item} />
          </div>
        ),
      )}
    </div>
  );
}
