import { Tooltip, cn } from '@synclab/ui';
import type { TechnologyItem } from '../data/technology-registry';

export interface TechnologyLogoProps {
  readonly item: TechnologyItem;
  /** When true, marks the tile decorative inside cloned marquee sequences. */
  readonly duplicate?: boolean;
}

/**
 * Full-color rounded-square technology logo tile (40px, 12px radius)
 * with an accessible portal-rendered shadcn Tooltip showing the technology name (zero clipping).
 */
export function TechnologyLogo({ item, duplicate = false }: TechnologyLogoProps) {
  if (duplicate) {
    return (
      <span
        aria-hidden="true"
        data-light-border={item.lightBorder ? 'true' : undefined}
        style={{ background: item.tileBg }}
        className="technology-logo-tile pointer-events-none select-none"
      >
        {item.logo}
      </span>
    );
  }

  return (
    <Tooltip
      side="top"
      content={
        <span className="flex flex-col items-center gap-0.5 px-0.5 py-0.5 text-center leading-tight">
          <span className="text-[0.8125rem] font-semibold tracking-[-0.01em] text-[var(--foreground)]">
            {item.name}
          </span>
          <span className="font-mono text-[0.625rem] text-[var(--foreground-muted)]">
            {item.category}
          </span>
        </span>
      }
    >
      <button
        type="button"
        aria-label={`${item.name} — ${item.category}`}
        data-light-border={item.lightBorder ? 'true' : undefined}
        style={{ background: item.tileBg }}
        className={cn(
          'technology-logo-tile cursor-pointer select-none',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
        )}
      >
        {item.logo}
      </button>
    </Tooltip>
  );
}
