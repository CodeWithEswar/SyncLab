import type { HTMLAttributes } from 'react';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import * as SeparatorPrimitive from '@radix-ui/react-separator';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';

export interface SeparatorProps {
  readonly orientation?: 'horizontal' | 'vertical';
  readonly decorative?: boolean;
  readonly className?: string;
}

export function Separator({
  orientation = 'horizontal',
  decorative = true,
  className,
}: SeparatorProps) {
  return (
    <SeparatorPrimitive.Root
      decorative={decorative}
      orientation={orientation}
      className={cn(
        'shrink-0 bg-[var(--border)]',
        orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px',
        className,
      )}
    />
  );
}

export interface AvatarProps extends HTMLAttributes<HTMLSpanElement> {
  readonly name: string;
  readonly size?: 'sm' | 'default' | 'lg';
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  const first = parts[0]?.[0] ?? '?';
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + second).toUpperCase();
}

export function Avatar({ name, size = 'default', className, ...props }: AvatarProps) {
  const sizeClass =
    size === 'sm'
      ? 'h-7 w-7 text-[0.6875rem]'
      : size === 'lg'
        ? 'h-10 w-10 text-sm'
        : 'h-8 w-8 text-xs';

  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] font-medium text-[var(--foreground)] select-none',
        sizeClass,
        className,
      )}
      {...props}
    >
      {getInitials(name)}
    </span>
  );
}

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-[var(--radius-sm)] bg-[var(--surface-elevated)]',
        className,
      )}
      {...props}
    />
  );
}

export interface SpinnerProps {
  readonly size?: number;
  readonly label?: string;
  readonly className?: string;
}

export function Spinner({ size = 16, label = 'Loading', className }: SpinnerProps) {
  return (
    <span role="status" aria-label={label} className={cn('inline-flex items-center', className)}>
      <Icon name="loading" size={size} className="animate-spin text-[var(--foreground-muted)]" />
    </span>
  );
}

export interface ProgressProps {
  readonly value: number;
  readonly max?: number;
  readonly label: string;
  readonly className?: string;
}

export function Progress({ value, max = 100, label, className }: ProgressProps) {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.max(0, Math.min(value, safeMax));
  const percent = (clamped / safeMax) * 100;

  return (
    <ProgressPrimitive.Root
      value={clamped}
      max={safeMax}
      aria-label={label}
      className={cn(
        'relative h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]',
        className,
      )}
    >
      <ProgressPrimitive.Indicator
        className="h-full bg-[var(--primary)] transition-transform duration-[var(--duration-medium)] ease-[var(--ease-standard)]"
        style={{ transform: `translateX(-${100 - percent}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}
