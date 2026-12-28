import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../utils/cn.js';

const surfaceVariants = cva('min-w-0 rounded-[var(--radius-lg)] border border-[var(--border)]', {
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

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1 p-5 pb-3', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn(
        'text-[0.9375rem] font-semibold tracking-[-0.01em] text-[var(--foreground)]',
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn('text-[0.8125rem] leading-relaxed text-[var(--foreground-muted)]', className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5 pt-2', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 border-t border-[var(--border)] px-5 py-3',
        className,
      )}
      {...props}
    />
  );
}
