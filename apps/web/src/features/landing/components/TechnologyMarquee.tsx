import { useEffect, useRef, useState } from 'react';
import { cn } from '@synclab/ui';
import type { TechnologyItem } from '../data/technology-registry';
import { useVisibility } from '../hooks/use-visibility';
import { MarqueePlaybackControl } from './MarqueePlaybackControl';
import { TechnologyMarqueeTrack } from './TechnologyMarqueeTrack';
import '../styles/technology-marquee.css';

const TARGET_SPEED_PX_PER_SEC = 30;

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface TechnologyMarqueeProps {
  readonly items: readonly TechnologyItem[];
  readonly paused?: boolean;
  readonly onTogglePause?: () => void;
  readonly showControl?: boolean;
  readonly className?: string;
}

/**
 * Seamless CSS-transform horizontal marquee moving right-to-left at a constant 30px/s.
 * Measures actual sequence width via ResizeObserver directly onto CSS variables (zero frame state updates).
 */
export function TechnologyMarquee({
  items,
  paused = false,
  onTogglePause,
  showControl = false,
  className,
}: TechnologyMarqueeProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const groupRef = useRef<HTMLDivElement | null>(null);

  const visible = useVisibility(rootRef);
  const [reducedMotion, setReducedMotion] = useState(readReducedMotion);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const groupEl = groupRef.current;
    const trackEl = trackRef.current;
    if (!groupEl || !trackEl) return undefined;

    const measure = () => {
      const distance = groupEl.getBoundingClientRect().width;
      if (distance > 0) {
        const durationSec = distance / TARGET_SPEED_PX_PER_SEC;
        trackEl.style.setProperty('--marquee-distance', `${distance.toFixed(2)}px`);
        trackEl.style.setProperty('--marquee-duration', `${durationSec.toFixed(2)}s`);
      }
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(groupEl);
    return () => observer.disconnect();
  }, [items.length, reducedMotion]);

  const effectivelyPaused = paused || hovered || focused || !visible || reducedMotion;

  return (
    <div ref={rootRef} className={cn('technology-rail-root relative w-full min-w-0', className)}>
      <div
        data-reduced-motion={reducedMotion ? 'true' : 'false'}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocusCapture={() => setFocused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            event.currentTarget.scrollLeft = 0;
            setFocused(false);
          }
        }}
        className={cn('technology-rail-viewport', reducedMotion && 'scrollbar-horizontal pb-2')}
      >
        <div
          ref={trackRef}
          data-paused={effectivelyPaused ? 'true' : 'false'}
          data-reduced-motion={reducedMotion ? 'true' : 'false'}
          className="technology-rail-track"
        >
          <TechnologyMarqueeTrack items={items} groupRef={groupRef} />
          {!reducedMotion ? <TechnologyMarqueeTrack items={items} duplicate /> : null}
        </div>
      </div>

      {showControl && onTogglePause && !reducedMotion ? (
        <div className="mt-3 flex justify-center">
          <MarqueePlaybackControl paused={paused} onToggle={onTogglePause} />
        </div>
      ) : null}
    </div>
  );
}
