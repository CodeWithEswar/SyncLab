import { useEffect } from 'react';
import { Icon, Popover, PopoverContent, PopoverTrigger, cn } from '@synclab/ui';

export interface FloatingTocHeading {
  readonly id: string;
  readonly text: string;
  readonly level: number;
}

export interface FloatingMobileTocProps {
  readonly headings: readonly FloatingTocHeading[];
  readonly activeHeadingId: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSelectHeading: (id: string) => void;
  readonly scrollProgress?: number;
  readonly isScrollable?: boolean;
  /** Resets open state cleanly when switching articles. */
  readonly articleKey?: string;
  readonly inline?: boolean;
}

/**
 * Shared floating mobile/tablet Table of Contents for Documentation,
 * Design System, and Help Center articles.
 *
 * - Edge-attached circular-left trigger centered vertically on the right edge.
 * - Hidden on xl+ viewports where the persistent right-side TOC is displayed.
 * - Hidden automatically when an article has no meaningful TOC headings.
 * - Non-modal anchored Popover with smooth right-origin CSS enter/exit transitions,
 *   outside-tap/Escape dismissal, focus restoration, and reduced-motion support.
 */
export function FloatingMobileToc({
  headings,
  activeHeadingId,
  open,
  onOpenChange,
  onSelectHeading,
  scrollProgress = 0,
  isScrollable = false,
  articleKey,
  inline = false,
}: FloatingMobileTocProps) {
  const progressPercent = Math.round(Math.min(1, Math.max(0, scrollProgress)) * 100);

  // Close panel automatically when the active article changes.
  useEffect(() => {
    onOpenChange(false);
  }, [articleKey, onOpenChange]);

  // Close panel automatically when expanding into persistent desktop TOC mode (xl: >= 1280px).
  useEffect(() => {
    if (!open || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(min-width: 1280px)');
    if (mq.matches) {
      onOpenChange(false);
      return undefined;
    }
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) onOpenChange(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [open, onOpenChange]);

  if (headings.length === 0) return null;

  return (
    <div className="docs-compact-toc xl:hidden">
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="On this page"
            aria-expanded={open}
            className={cn(
              inline
                ? 'inline-flex min-h-9 items-center gap-2 rounded-[var(--radius-button)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm text-[var(--foreground)]'
                : 'fixed top-1/2 right-0 z-[var(--z-sticky)] flex h-10 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-l-full rounded-r-none border border-r-0 border-[var(--border)] bg-[var(--card)]/95 text-[var(--foreground-secondary)] shadow-[var(--shadow-sm)] backdrop-blur-sm',
              !inline && 'pr-0.5 pl-1',
              'transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] active:scale-95',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
              open &&
                'border-[var(--interactive-outline)] bg-[var(--surface-hover)] text-[var(--foreground)]',
            )}
          >
            <Icon name={inline ? 'list' : 'hierarchy'} size={15} />
            {inline && <span className="hidden @xl/help:inline">On this page</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent
          side={inline ? 'bottom' : 'left'}
          align={inline ? 'end' : 'center'}
          sideOffset={10}
          className="docs-floating-toc-panel flex w-[min(17.5rem,calc(100vw-3.5rem))] max-h-[min(65dvh,26rem)] flex-col overflow-hidden p-0"
        >
          <div className="shrink-0 space-y-2 border-b border-[var(--border)] px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Icon
                  name="hierarchy"
                  size={13}
                  className="shrink-0 text-[var(--foreground-subtle)]"
                />
                <span className="truncate font-mono text-[0.6875rem] font-semibold tracking-[0.06em] text-[var(--foreground-subtle)] uppercase">
                  On this page
                </span>
                {isScrollable ? (
                  <span
                    aria-label={`Reading progress ${progressPercent} percent`}
                    className="shrink-0 font-mono text-[0.6875rem] font-medium text-[var(--foreground-muted)] tabular-nums"
                  >
                    {progressPercent}%
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Close table of contents"
                onClick={() => onOpenChange(false)}
                className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
            {isScrollable ? (
              <div
                aria-hidden="true"
                className="h-0.5 w-full overflow-hidden rounded-full bg-[var(--border)]"
              >
                <div
                  className="h-full w-full origin-left rounded-full bg-[var(--interactive-outline)] motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out"
                  style={{ transform: `scaleX(${scrollProgress})` }}
                />
              </div>
            ) : null}
          </div>

          <nav
            aria-label="Table of contents"
            className="scrollbar-premium min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
          >
            <ul className="space-y-0.5">
              {headings.map((h) => {
                const active = activeHeadingId === h.id;
                return (
                  <li key={h.id}>
                    <button
                      type="button"
                      aria-current={active ? 'location' : undefined}
                      onClick={() => {
                        onOpenChange(false);
                        onSelectHeading(h.id);
                      }}
                      className={cn(
                        'block w-full cursor-pointer rounded-[var(--radius-navigation)] px-3 py-2 text-left text-[0.8125rem] leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]',
                        h.level === 3 && 'pl-6 text-xs',
                        active
                          ? 'bg-[var(--selected-background)]/60 font-medium text-[var(--interactive-foreground)]'
                          : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                      )}
                    >
                      {h.text}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </PopoverContent>
      </Popover>
    </div>
  );
}
