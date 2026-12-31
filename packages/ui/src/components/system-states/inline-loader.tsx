import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';

export interface InlineLoaderProps {
  readonly label?: string;
  readonly className?: string;
}

/**
 * Compact inline loader for buttons, rows, and localized async actions.
 */
export function InlineLoader({ label = 'Loading…', className }: InlineLoaderProps) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center gap-1.5 text-xs text-[var(--foreground-muted)]',
        className,
      )}
    >
      <Icon name="loading" size={13} className="animate-spin" />
      <span>{label}</span>
    </span>
  );
}
