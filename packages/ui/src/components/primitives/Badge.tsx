import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Icon, type SyncLabIconName } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';

export const badgeVariants = cva(
  'inline-flex min-w-0 max-w-full items-center justify-center gap-1.5 rounded-[var(--radius-badge)] border font-medium leading-4 align-middle tabular-nums [overflow-wrap:anywhere] whitespace-normal',
  {
    variants: {
      size: {
        sm: 'min-h-[1.25rem] px-2 py-0.5 text-[0.6875rem]',
        compact: 'min-h-[1.25rem] px-2 py-0.5 text-[0.6875rem]',
        md: 'min-h-6 px-3 py-1 text-xs',
        default: 'min-h-6 px-3 py-1 text-xs',
        lg: 'min-h-7 px-3.5 py-1 text-[0.8125rem]',
      },
      tone: {
        default:
          'border-[var(--neutral-border)] bg-[var(--neutral-bg)] text-[var(--neutral-foreground)]',
        neutral:
          'border-[var(--neutral-border)] bg-[var(--neutral-bg)] text-[var(--neutral-foreground)]',
        success:
          'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-foreground)]',
        warning:
          'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]',
        danger:
          'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]',
        error:
          'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]',
        info: 'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]',
        conflict:
          'border-[var(--conflict-border)] bg-[var(--conflict-bg)] text-[var(--conflict-foreground)]',
        outline:
          'border-[var(--interactive-outline)] bg-transparent text-[var(--interactive-foreground)]',
        running:
          'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]',
        offline:
          'border-[var(--neutral-border)] bg-[var(--neutral-bg)] text-[var(--foreground-muted)]',
        experimental:
          'border-[var(--conflict-border)] bg-[var(--conflict-bg)] text-[var(--conflict-foreground)]',
        deprecated:
          'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]',
        protected:
          'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]',
        local:
          'border-[var(--neutral-border)] bg-[var(--neutral-bg)] text-[var(--neutral-foreground)]',
        cloud:
          'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]',
      },
    },
    defaultVariants: {
      tone: 'neutral',
      size: 'md',
    },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
  readonly icon?: SyncLabIconName;
  readonly dot?: boolean;
  /** Optional full-pill rounding reserved for marketing announcement chips. */
  readonly pill?: boolean;
}

export function Badge({
  className,
  tone,
  size,
  children,
  icon,
  dot = false,
  pill = false,
  ...props
}: BadgeProps) {
  return (
    <span
      data-ui="badge"
      data-tone={tone ?? 'neutral'}
      className={cn(badgeVariants({ tone, size }), pill && 'rounded-full', className)}
      {...props}
    >
      {icon ? (
        <Icon
          name={icon}
          size={size === 'compact' || size === 'sm' ? 11 : size === 'lg' ? 13 : 12}
          strokeWidth={2}
          className={icon === 'loading' ? 'motion-safe:animate-spin' : ''}
        />
      ) : dot ? (
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      ) : null}
      {children}
    </span>
  );
}
