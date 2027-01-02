import { useId } from 'react';
import { Badge, Card, Icon, cn, type SyncLabIconName } from '@synclab/ui';

export type MetricBackgroundVariant =
  | 'bundle'
  | 'database'
  | 'shell'
  | 'index'
  | 'budget'
  | 'coverage'
  | 'runtime';

const ACCENT_MAP: Readonly<
  Record<
    MetricBackgroundVariant,
    {
      readonly stroke: string;
      readonly tint: string;
      readonly iconClass: string;
    }
  >
> = {
  bundle: {
    stroke: 'var(--interactive-outline)',
    tint: 'var(--interactive-outline)',
    iconClass: 'text-[var(--interactive-foreground)]',
  },
  database: {
    stroke: 'var(--chart-2)',
    tint: 'var(--chart-2)',
    iconClass: 'text-[var(--success-foreground)]',
  },
  shell: {
    stroke: 'var(--chart-3)',
    tint: 'var(--chart-3)',
    iconClass: 'text-[var(--conflict-foreground)]',
  },
  index: {
    stroke: 'var(--chart-4)',
    tint: 'var(--chart-4)',
    iconClass: 'text-[var(--warning-foreground)]',
  },
  budget: {
    stroke: 'var(--chart-2)',
    tint: 'var(--chart-2)',
    iconClass: 'text-[var(--success-foreground)]',
  },
  coverage: {
    stroke: 'var(--interactive-outline)',
    tint: 'var(--interactive-outline)',
    iconClass: 'text-[var(--interactive-foreground)]',
  },
  runtime: {
    stroke: 'var(--chart-3)',
    tint: 'var(--chart-3)',
    iconClass: 'text-[var(--conflict-foreground)]',
  },
};

export interface StatCardBackgroundProps {
  readonly variant: MetricBackgroundVariant;
  readonly className?: string;
}

/**
 * Lightweight, theme-aware decorative SVG background for performance stat cards.
 * Purely ornamental (`aria-hidden`, `pointer-events-none`) — never encodes fabricated metrics.
 */
export function StatCardBackground({ variant, className }: StatCardBackgroundProps) {
  const uid = useId();
  const gradId = `perf-bg-${variant}-${uid}`;
  const gridId = `perf-grid-${variant}-${uid}`;
  const accent = ACCENT_MAP[variant];

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 280 128"
      preserveAspectRatio="xMaxYMid slice"
      className={cn(
        'pointer-events-none absolute inset-0 h-full w-full select-none transition-opacity duration-[var(--duration-normal)] group-hover/stat:opacity-100 motion-reduce:transition-none',
        className,
      )}
    >
      <defs>
        <radialGradient id={gradId} cx="92%" cy="18%" r="72%">
          <stop offset="0%" stopColor={accent.tint} stopOpacity={0.16} />
          <stop offset="55%" stopColor={accent.tint} stopOpacity={0.05} />
          <stop offset="100%" stopColor={accent.tint} stopOpacity={0} />
        </radialGradient>
        <pattern id={gridId} width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="0.9" fill={accent.stroke} fillOpacity={0.16} />
        </pattern>
      </defs>

      <rect width="280" height="128" fill={`url(#${gradId})`} />
      <rect
        x="120"
        y="0"
        width="160"
        height="128"
        fill={`url(#${gridId})`}
        opacity={0.5}
      />

      {variant === 'bundle' ? (
        <g
          fill="none"
          stroke={accent.stroke}
          strokeWidth={1.15}
          strokeLinejoin="round"
          opacity={0.28}
        >
          {/* Layered isometric package silhouette */}
          <polygon points="222,26 254,43 222,60 190,43" fill={accent.tint} fillOpacity={0.08} />
          <polygon points="190,43 222,60 222,94 190,77" />
          <polygon points="222,60 254,43 254,77 222,94" />
          <path d="M206,35 L238,52" strokeDasharray="3 3" />
          <polygon points="222,74 244,85 222,96 200,85" opacity={0.45} />
          <path d="M172,96 L202,96" strokeOpacity={0.4} />
        </g>
      ) : null}

      {variant === 'database' ? (
        <g fill="none" stroke={accent.stroke} strokeWidth={1.15} opacity={0.28}>
          {/* Stacked storage cylinders */}
          <ellipse cx="224" cy="36" rx="28" ry="9" fill={accent.tint} fillOpacity={0.09} />
          <path d="M196,36 L196,56 C196,61 208.5,65 224,65 C239.5,65 252,61 252,56 L252,36" />
          <path d="M196,56 L196,76 C196,81 208.5,85 224,85 C239.5,85 252,81 252,76 L252,56" />
          <path d="M196,76 L196,94 C196,99 208.5,103 224,103 C239.5,103 252,99 252,94 L252,76" />
          <circle cx="242" cy="52" r="2" fill={accent.stroke} fillOpacity={0.5} stroke="none" />
          <circle cx="242" cy="72" r="2" fill={accent.stroke} fillOpacity={0.5} stroke="none" />
          <circle cx="242" cy="91" r="2" fill={accent.stroke} fillOpacity={0.5} stroke="none" />
        </g>
      ) : null}

      {variant === 'shell' ? (
        <g fill="none" stroke={accent.stroke} strokeWidth={1.15} opacity={0.28}>
          {/* Layered window & component frames */}
          <rect
            x="184"
            y="24"
            width="74"
            height="54"
            rx="8"
            fill={accent.tint}
            fillOpacity={0.06}
          />
          <line x1="184" y1="38" x2="258" y2="38" />
          <circle cx="194" cy="31" r="1.6" fill={accent.stroke} stroke="none" />
          <circle cx="201" cy="31" r="1.6" fill={accent.stroke} stroke="none" />
          <rect x="194" y="47" width="18" height="22" rx="3" opacity={0.65} />
          <rect x="218" y="47" width="30" height="9" rx="2.5" opacity={0.55} />
          <rect x="218" y="60" width="22" height="9" rx="2.5" opacity={0.55} />
          <rect
            x="170"
            y="50"
            width="64"
            height="48"
            rx="8"
            strokeDasharray="4 3"
            opacity={0.45}
          />
        </g>
      ) : null}

      {variant === 'index' ? (
        <g fill="none" stroke={accent.stroke} strokeWidth={1.15} opacity={0.28}>
          {/* B-tree index traversal illustration */}
          <path d="M222,34 L196,62 M222,34 L248,62 M196,62 L180,92 M196,62 L212,92 M248,62 L236,92 M248,62 L262,92" />
          <rect x="211" y="24" width="22" height="14" rx="4" fill={accent.tint} fillOpacity={0.14} />
          <rect x="186" y="56" width="20" height="12" rx="3.5" fill={accent.tint} fillOpacity={0.1} />
          <rect x="238" y="56" width="20" height="12" rx="3.5" fill={accent.tint} fillOpacity={0.1} />
          <circle cx="180" cy="94" r="4" fill={accent.tint} fillOpacity={0.25} />
          <circle cx="212" cy="94" r="4" fill={accent.tint} fillOpacity={0.25} />
          <circle cx="236" cy="94" r="4" fill={accent.tint} fillOpacity={0.25} />
          <circle cx="262" cy="94" r="4" fill={accent.tint} fillOpacity={0.25} />
        </g>
      ) : null}

      {variant === 'budget' ? (
        <g fill="none" stroke={accent.stroke} strokeWidth={1.1} opacity={0.24}>
          {/* Precision horizontal ruler & threshold ticks */}
          <line x1="168" y1="36" x2="262" y2="36" strokeDasharray="3 3" />
          <line x1="196" y1="26" x2="196" y2="46" />
          <line x1="226" y1="22" x2="226" y2="50" strokeWidth={1.5} />
          <line x1="248" y1="29" x2="248" y2="43" />
          <circle cx="226" cy="36" r="4" fill={accent.tint} fillOpacity={0.2} />
          <rect x="178" y="58" width="76" height="6" rx="3" fill={accent.tint} fillOpacity={0.09} />
          <rect x="196" y="74" width="58" height="6" rx="3" fill={accent.tint} fillOpacity={0.07} />
        </g>
      ) : null}

      {variant === 'coverage' ? (
        <g fill="none" stroke={accent.stroke} strokeWidth={1.1} opacity={0.24}>
          {/* Subtle telemetry coverage arcs */}
          <circle cx="250" cy="30" r="24" />
          <circle cx="250" cy="30" r="44" strokeDasharray="4 4" />
          <circle cx="250" cy="30" r="64" opacity={0.55} />
          <circle cx="226" cy="30" r="2.5" fill={accent.stroke} fillOpacity={0.55} stroke="none" />
          <circle cx="218" cy="56" r="2.5" fill={accent.stroke} fillOpacity={0.45} stroke="none" />
          <circle cx="242" cy="70" r="2" fill={accent.stroke} fillOpacity={0.35} stroke="none" />
        </g>
      ) : null}

      {variant === 'runtime' ? (
        <g fill="none" stroke={accent.stroke} strokeWidth={1.1} opacity={0.25}>
          {/* Minimal processor die / circuit pins illustration */}
          <rect x="206" y="26" width="44" height="44" rx="7" fill={accent.tint} fillOpacity={0.09} />
          <rect x="216" y="36" width="24" height="24" rx="4" opacity={0.7} />
          <path d="M216,26 V16 M228,26 V16 M240,26 V16 M216,70 V80 M228,70 V80 M240,70 V80" />
          <path d="M206,36 H196 M206,48 H196 M206,60 H196 M250,36 H260 M250,48 H260 M250,60 H260" />
        </g>
      ) : null}
    </svg>
  );
}

export interface PerformanceMetricCardProps {
  readonly title: string;
  readonly value: string;
  readonly unit: string;
  readonly icon: SyncLabIconName;
  readonly variant: MetricBackgroundVariant;
  readonly badgeLabel: string;
  readonly badgeTone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  readonly footer: string;
}

/**
 * Reusable metric card with subtle semantic SVG artwork and consistent vertical rhythm.
 */
export function PerformanceMetricCard({
  title,
  value,
  unit,
  icon,
  variant,
  badgeLabel,
  badgeTone,
  footer,
}: PerformanceMetricCardProps) {
  const accent = ACCENT_MAP[variant];

  return (
    <Card className="group/stat relative flex min-w-0 flex-col justify-between overflow-hidden p-4 transition-colors hover:border-[var(--border-strong)] sm:p-5">
      <StatCardBackground variant={variant} />
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-[var(--foreground-muted)]">
          <Icon name={icon} size={14} className={cn('shrink-0', accent.iconClass)} />
          <span className="truncate">{title}</span>
        </span>
        <Badge size="compact" tone={badgeTone} className="shrink-0 whitespace-nowrap">
          {badgeLabel}
        </Badge>
      </div>
      <div className="relative z-10 mt-3 flex items-baseline gap-1.5">
        <span className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-[1.75rem]">
          {value}
        </span>
        <span className="font-mono text-xs font-medium text-[var(--foreground-muted)]">{unit}</span>
      </div>
      <p className="relative z-10 mt-2 truncate text-xs text-[var(--foreground-muted)]">
        {footer}
      </p>
    </Card>
  );
}
