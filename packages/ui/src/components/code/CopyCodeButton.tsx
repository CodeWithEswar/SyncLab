import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';

export interface CopyCodeButtonProps {
  readonly value: string;
  readonly label?: string;
  readonly copiedLabel?: string;
  readonly ariaLabel?: string;
  readonly compact?: boolean;
  readonly iconOnly?: boolean;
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
  iconOnly = false,
  className,
}: CopyCodeButtonProps) {
  const { status, copy } = useCopyToClipboard();
  const display = status === 'copied' ? copiedLabel : status === 'error' ? 'Failed' : label;
  const accessibleName = ariaLabel ?? (status === 'copied' ? copiedLabel : `${label} to clipboard`);

  return (
    <button
      type="button"
      onClick={() => void copy(value)}
      aria-label={accessibleName}
      title={display}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] border border-transparent font-medium whitespace-nowrap transition-colors',
        'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
        iconOnly
          ? 'size-7 p-0'
          : cn('gap-1.5 text-[0.6875rem]', compact ? 'h-7 px-2.5' : 'h-7 min-w-[4rem] px-3'),
        status === 'copied' && 'text-[var(--success-foreground)]',
        status === 'error' && 'text-[var(--danger-foreground)]',
        className,
      )}
    >
      <Icon
        name={status === 'copied' ? 'check' : status === 'error' ? 'warning' : 'copy'}
        size={iconOnly ? 14 : 13}
      />
      {!iconOnly ? <span>{display}</span> : null}
    </button>
  );
}
