import { forwardRef, useState, type HTMLAttributes } from 'react';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import * as SeparatorPrimitive from '@radix-ui/react-separator';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Tooltip } from '../overlays/index.js';
import {
  getAvatarGradientStyle,
  isSafeAvatarUrl,
  type AvatarPaletteId,
} from './avatar-gradient.js';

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
  readonly size?: 'xs' | 'sm' | 'default' | 'lg' | 'xl';
  /** Validated HTTPS or raster data URI (provider or custom uploaded image). */
  readonly src?: string | null | undefined;
  /** Stable non-PII seed (e.g. userId) for deterministic 3D gradient avatars. */
  readonly seed?: string | undefined;
  /** Optional explicit gradient palette override. */
  readonly palette?: AvatarPaletteId | null | undefined;
  /** Resolution mode: 'auto' prefers valid src then 3D gradient; 'generated' forces gradient; 'initials' shows letters. */
  readonly variant?: 'auto' | 'generated' | 'initials';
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

const AVATAR_SIZE_CLASS: Readonly<Record<NonNullable<AvatarProps['size']>, string>> = {
  xs: 'size-6 text-[0.625rem]',
  sm: 'size-7 text-[0.6875rem]',
  default: 'size-8 text-xs',
  lg: 'size-10 text-sm',
  xl: 'size-[5.5rem] text-2xl',
};

export const Avatar = forwardRef<HTMLSpanElement, AvatarProps>(function Avatar(
  { name, size = 'default', src, seed, palette, variant = 'auto', className, style, ...props },
  ref,
) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const safeSrc = variant === 'auto' ? isSafeAvatarUrl(src) : null;
  const showImage = Boolean(safeSrc && safeSrc !== failedSrc);
  const resolvedSeed = seed && seed.trim().length > 0 ? seed : name;
  const gradientStyle =
    !showImage && variant !== 'initials' ? getAvatarGradientStyle(resolvedSeed, palette) : {};

  return (
    <span
      ref={ref}
      role="img"
      aria-label={name}
      style={{ ...gradientStyle, ...style }}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border-strong)]/80 bg-[var(--surface-elevated)] font-medium text-[var(--foreground)] select-none',
        AVATAR_SIZE_CLASS[size],
        className,
      )}
      {...props}
    >
      {showImage && safeSrc ? (
        <img
          src={safeSrc}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(safeSrc)}
          className="h-full w-full object-cover"
        />
      ) : variant === 'initials' ? (
        <span>{getInitials(name)}</span>
      ) : null}
    </span>
  );
});

export interface AvatarGroupMember {
  readonly id: string;
  readonly name: string;
  readonly src?: string | null | undefined;
}

export interface AvatarGroupProps extends HTMLAttributes<HTMLDivElement> {
  readonly members: readonly AvatarGroupMember[];
  /** Authoritative total count (used to compute `+N` overflow when only a preview slice is loaded). */
  readonly totalCount?: number | undefined;
  readonly max?: number;
  readonly size?: 'xs' | 'sm' | 'default';
}

const AVATAR_GROUP_OVERFLOW_CLASS: Readonly<Record<NonNullable<AvatarGroupProps['size']>, string>> =
  {
    xs: 'size-6 text-[0.5625rem]',
    sm: 'size-7 text-[0.625rem]',
    default: 'size-8 text-[0.6875rem]',
  };

/**
 * Overlapping circular user avatar stack with styled hover tooltips and `+N` overflow badge.
 * Must be rendered inside `<TooltipProvider>`.
 */
export function AvatarGroup({
  members,
  totalCount,
  max = 4,
  size = 'xs',
  className,
  ...props
}: AvatarGroupProps) {
  const safeMax = Math.max(1, max);
  const visible = members.slice(0, safeMax);
  const effectiveTotal = Math.max(totalCount ?? members.length, members.length);
  const overflow = Math.max(0, effectiveTotal - visible.length);

  if (visible.length === 0 && overflow === 0) return null;

  return (
    <div
      role="group"
      aria-label={`${effectiveTotal} ${effectiveTotal === 1 ? 'member' : 'members'}`}
      className={cn('relative z-10 flex items-center -space-x-2', className)}
      {...props}
    >
      {visible.map((member) => (
        <Tooltip key={member.id} content={member.name}>
          <Avatar
            name={member.name}
            src={member.src}
            seed={member.id}
            size={size}
            className="ring-2 ring-[var(--card)] transition-[transform,colors] duration-[var(--duration-fast)] hover:z-20 hover:scale-105 group-hover:ring-[var(--surface-hover)]"
          />
        </Tooltip>
      ))}
      {overflow > 0 ? (
        <Tooltip content={`${overflow} more ${overflow === 1 ? 'member' : 'members'}`}>
          <span
            className={cn(
              'relative inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] font-medium text-[var(--foreground-muted)] tabular-nums ring-2 ring-[var(--card)] select-none transition-[transform,colors] duration-[var(--duration-fast)] hover:z-20 hover:scale-105 group-hover:ring-[var(--surface-hover)]',
              AVATAR_GROUP_OVERFLOW_CLASS[size],
            )}
          >
            +{overflow > 99 ? '99' : overflow}
          </span>
        </Tooltip>
      ) : null}
    </div>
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
