import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../utils/cn.js';

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-xs)] border px-2 py-0.5 text-[0.6875rem] font-medium leading-tight tracking-[0.01em]',
  {
    variants: {
      tone: {
        neutral:
          'border-[var(--neutral-border)] bg-[var(--neutral-bg)] text-[var(--neutral-foreground)]',
        success:
          'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-foreground)]',
        warning:
          'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]',
        danger:
          'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]',
        info: 'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]',
        conflict:
          'border-[var(--conflict-border)] bg-[var(--conflict-bg)] text-[var(--conflict-foreground)]',
        outline: 'border-[var(--border-strong)] bg-transparent text-[var(--foreground-secondary)]',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
