import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../utils/cn.js';

const surfaceVariants = cva('min-w-0 rounded-[var(--radius-card)] border border-[var(--border)]', {
  variants: {
    elevation: {
      canvas: 'bg-[var(--background)]',
      sidebar: 'bg-[var(--sidebar)]',
      surface: 'bg-[var(--surface)]',
      elevated: 'bg-[var(--surface-elevated)]',
    },
  },
  defaultVariants: {
    elevation: 'surface',
  },
});

export interface SurfaceProps
  extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof surfaceVariants> {}

export function Surface({ elevation, className, ...props }: SurfaceProps) {
  return <div className={cn(surfaceVariants({ elevation }), className)} {...props} />;
}

const cardVariants = cva(
  'min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] text-[var(--card-foreground)]',
  {
    variants: {
      variant: {
        default: '',
        interactive:
          'transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] focus-within:border-[var(--ring)]',
        technical: 'overflow-hidden font-mono text-[0.8125rem] tabular-nums',
        metric:
          'tabular-nums [&_h3]:text-sm [&_h3]:font-medium [&_h3]:text-[var(--foreground-muted)]',
        compact: '[&>[data-card-part]]:px-4 [&>[data-card-part]]:py-3',
        editorial: 'border-transparent bg-transparent [&>[data-card-part]]:px-0',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);
export interface CardProps
  extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof cardVariants> {}
export function Card({ variant, className, ...props }: CardProps) {
  return <div className={cn(cardVariants({ variant }), className)} {...props} />;
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-card-part="header"
      className={cn('flex flex-col gap-1.5 p-5 pb-3', className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn(
        'text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]',
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn('text-sm leading-relaxed text-[var(--foreground-muted)]', className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-card-part="body" className={cn('p-5 pt-2', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-card-part="footer"
      className={cn(
        'flex flex-wrap items-center gap-2 border-t border-[var(--border)] px-5 py-3',
        className,
      )}
      {...props}
    />
  );
}
