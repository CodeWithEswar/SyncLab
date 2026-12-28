import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';

export interface CopyCodeButtonProps {
  readonly value: string;
  readonly label?: string;
  readonly copiedLabel?: string;
  readonly ariaLabel?: string;
  readonly compact?: boolean;
  readonly className?: string;
}

/**
 * Accessible clipboard action button with fixed-width visual feedback (CODE-005).
 * Copies exact unformatted source string without line numbers or decorative markers.
 */
export function CopyCodeButton({
  value,
  label = 'Copy',
  copiedLabel = 'Copied',
  ariaLabel,
  compact = false,
  className,
}: CopyCodeButtonProps) {
  const { status, copy } = useCopyToClipboard();
  const display = status === 'copied' ? copiedLabel : status === 'error' ? 'Failed' : label;

  return (
    <button
      type="button"
      onClick={() => void copy(value)}
      aria-label={ariaLabel ?? (status === 'copied' ? copiedLabel : `${label} to clipboard`)}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-xs)] border border-transparent text-[0.6875rem] font-medium whitespace-nowrap transition-colors',
        'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
        compact ? 'h-6 px-1.5' : 'h-7 min-w-[3.75rem] px-2',
        status === 'copied' && 'text-[var(--success-foreground)]',
        status === 'error' && 'text-[var(--danger-foreground)]',
        className,
      )}
    >
      <Icon
        name={status === 'copied' ? 'check' : status === 'error' ? 'warning' : 'copy'}
        size={12}
      />
      <span>{display}</span>
    </button>
  );
}
