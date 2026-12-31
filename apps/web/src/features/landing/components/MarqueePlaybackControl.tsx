import { Icon, Tooltip } from '@synclab/ui';

export interface MarqueePlaybackControlProps {
  readonly paused: boolean;
  readonly onToggle: () => void;
}

/**
 * Subtle accessible Pause/Resume toggle for the continuous technology marquee (WCAG 2.2.2).
 */
export function MarqueePlaybackControl({ paused, onToggle }: MarqueePlaybackControlProps) {
  const label = paused ? 'Resume technology marquee' : 'Pause technology marquee';

  return (
    <Tooltip side="top" content={paused ? 'Resume scroll' : 'Pause scroll'}>
      <button
        type="button"
        onClick={onToggle}
        aria-label={label}
        aria-pressed={paused}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--background)]/80 text-[var(--foreground-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      >
        <Icon name={paused ? 'play' : 'pause'} size={11} />
      </button>
    </Tooltip>
  );
}
