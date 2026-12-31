import { TECHNOLOGY_REGISTRY } from '../data/technology-registry';
import { TechnologyMarquee } from './TechnologyMarquee';

/**
 * Centered bottom-of-hero technology logo rail (transparent background, no outer card).
 * Matches Expo's dense full-color rounded icon showcase while staying faithful to DESIGN.md.
 */
export function HeroTechnologyRail() {
  return (
    <div
      aria-label="Technologies powering SyncLab"
      className="mx-auto flex w-full max-w-[816px] shrink-0 flex-col items-center gap-4 px-4 pb-5 sm:px-6 lg:pt-5 lg:pb-10"
    >
      <p className="hidden text-center font-mono lg:block text-[0.6875rem] font-medium tracking-[0.09em] text-[var(--foreground-muted)] uppercase">
        Powered by modern developer technologies
      </p>

      <div className="flex w-full min-w-0 items-center">
        <TechnologyMarquee items={TECHNOLOGY_REGISTRY} />
      </div>
    </div>
  );
}
