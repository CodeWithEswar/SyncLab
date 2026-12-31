import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';

export interface RefreshIndicatorProps {
  readonly active: boolean;
  readonly label?: string;
  /** Collapses to a compact icon-only badge on narrow (< 640px) viewports while keeping `label` screen-reader accessible. */
  readonly compactOnMobile?: boolean;
  readonly className?: string;
}

/**
 * Subtle non-blocking indicator for background query revalidation or synchronization.
 */
export function RefreshIndicator({
  active,
  label = 'Refreshing…',
  compactOnMobile = false,
  className,
}: RefreshIndicatorProps) {
  if (!active) return null;

  return (
    <span
      role="status"
      aria-live="polite"
      title={compactOnMobile ? label : undefined}
      className={cn(
        'inline-flex h-6 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--sidebar)] text-[0.6875rem] font-medium whitespace-nowrap text-[var(--foreground-muted)]',
        compactOnMobile ? 'size-6 px-0 sm:h-6 sm:w-auto sm:px-2.5' : 'px-2.5',
        className,
      )}
    >
      <Icon name="refresh" size={12} className="shrink-0 animate-spin" />
      <span className={compactOnMobile ? 'sr-only sm:not-sr-only' : undefined}>{label}</span>
    </span>
  );
}
