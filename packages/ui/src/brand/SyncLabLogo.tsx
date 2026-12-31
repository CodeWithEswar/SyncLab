import { cn } from '../utils/cn.js';

export type BrandVariant = 'default' | 'monochrome' | 'light' | 'dark';

export interface SyncLabMarkProps {
  readonly size?: number;
  readonly variant?: BrandVariant;
  readonly className?: string;
  readonly label?: string;
}

const MARK_COLORS: Readonly<Record<BrandVariant, { frame: string; ink: string; accent: string }>> =
  {
    default: {
      frame: 'currentColor',
      ink: 'currentColor',
      accent: 'currentColor',
    },
    monochrome: {
      frame: 'currentColor',
      ink: 'currentColor',
      accent: 'currentColor',
    },
    light: {
      frame: '#e4e4e7',
      ink: '#09090b',
      accent: '#09090b',
    },
    dark: {
      frame: '#27272a',
      ink: '#fafafa',
      accent: '#fafafa',
    },
  };

/**
 * Original geometric SyncLab mark: three independent replica nodes converging
 * along directed paths into a central synchronization hub.
 */
export function SyncLabMark({
  size = 24,
  variant = 'default',
  className,
  label,
}: SyncLabMarkProps) {
  const palette = MARK_COLORS[variant];
  const isDecorative = !label;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0', className)}
      role={isDecorative ? undefined : 'img'}
      aria-label={label}
      aria-hidden={isDecorative ? true : undefined}
    >
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="7"
        stroke={palette.frame}
        strokeWidth="1.75"
        strokeOpacity={variant === 'default' ? 0.35 : 0.9}
      />
      {/* Convergence topology links */}
      <path
        d="M16 9.5V16M16 16L10.4 20.6M16 16L21.6 20.6"
        stroke={palette.ink}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Replica nodes */}
      <circle cx="16" cy="9" r="2.25" fill={palette.ink} />
      <circle cx="10" cy="21" r="2.25" fill={palette.ink} />
      <circle cx="22" cy="21" r="2.25" fill={palette.ink} />
      {/* Central hub */}
      <circle cx="16" cy="16" r="2" fill={palette.accent} />
    </svg>
  );
}

export interface SyncLabWordmarkProps {
  readonly variant?: BrandVariant;
  readonly className?: string;
}

/**
 * SyncLab typographic wordmark: `SyncLab.`
 */
export function SyncLabWordmark({ variant = 'default', className }: SyncLabWordmarkProps) {
  const colorClass =
    variant === 'light'
      ? 'text-[#09090b]'
      : variant === 'dark'
        ? 'text-[#fafafa]'
        : 'text-[var(--foreground)]';

  return (
    <span
      className={cn(
        'inline-flex items-baseline font-sans text-[1.125rem] font-semibold tracking-[-0.03em] leading-none',
        colorClass,
        className,
      )}
    >
      SyncLab
      <span className="text-[var(--foreground-subtle)]">.</span>
    </span>
  );
}

export interface SyncLabLogoProps {
  readonly size?: number;
  readonly variant?: BrandVariant;
  readonly compact?: boolean;
  readonly className?: string;
}

/**
 * Primary horizontal SyncLab logo (mark + wordmark), with compact icon mode.
 */
export function SyncLabLogo({
  size = 24,
  variant = 'default',
  compact = false,
  className,
}: SyncLabLogoProps) {
  if (compact) {
    return (
      <SyncLabMark
        size={size}
        variant={variant}
        label="SyncLab"
        {...(className !== undefined ? { className } : {})}
      />
    );
  }

  return (
    <span
      className={cn('inline-flex items-center gap-2.5 select-none', className)}
      aria-label="SyncLab"
    >
      <SyncLabMark size={size} variant={variant} />
      <SyncLabWordmark variant={variant} />
    </span>
  );
}

/**
 * Monochrome single-ink variant of the original SyncLab mark (HERO-001).
 */
export function MonochromeBrandMark(props: Omit<SyncLabMarkProps, 'variant'>) {
  return <SyncLabMark {...props} variant="monochrome" />;
}

/**
 * Square icon-only brand tile reusing the original SyncLab mark.
 */
export function BrandIcon({
  size = 32,
  className,
  label = 'SyncLab',
}: Omit<SyncLabMarkProps, 'variant'>) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--foreground)]',
        className,
      )}
      style={{ width: size, height: size }}
    >
      <SyncLabMark size={Math.round(size * 0.72)} variant="monochrome" label={label} />
    </span>
  );
}

export interface HeroBrandMarkProps {
  readonly size?: number;
  readonly status?: 'connected' | 'partition' | 'pending' | 'recovery' | 'converged';
  readonly className?: string;
}

/**
 * Elevated rounded-square hero core housing the original SyncLab mark
 * at the center of the Convergence Network (HERO-001, HERO-002).
 * Uses high-contrast inverted monochrome styling matching the editorial dark/light theme.
 */
export function HeroBrandMark({ size = 104, status = 'connected', className }: HeroBrandMarkProps) {
  const ringClass =
    status === 'converged'
      ? 'shadow-[0_0_0_1px_var(--success-border),0_0_60px_-8px_rgba(74,222,128,0.28)]'
      : status === 'pending'
        ? 'shadow-[0_0_0_1px_var(--warning-border),0_0_60px_-8px_rgba(251,191,36,0.24)]'
        : status === 'partition'
          ? 'shadow-[0_24px_60px_-16px_rgba(0,0,0,0.65)] opacity-90'
          : 'shadow-[0_0_70px_-12px_rgba(250,250,250,0.18),0_24px_60px_-18px_rgba(0,0,0,0.65)]';

  return (
    <div
      className={cn(
        'relative flex items-center justify-center rounded-[24%] bg-[var(--foreground)] text-[var(--background)] transition-[box-shadow,opacity] duration-700',
        ringClass,
        className,
      )}
      style={{ width: size, height: size }}
    >
      <SyncLabMark size={Math.round(size * 0.68)} variant="monochrome" />
    </div>
  );
}
