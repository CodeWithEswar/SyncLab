import { useId, useState } from 'react';
import { Badge, Select, cn } from '@synclab/ui';

type DiagramMode = 'connected' | 'offline' | 'reconnecting';

interface ModeMeta {
  readonly label: string;
  readonly summary: string;
  readonly statusText: string;
  readonly tone: 'success' | 'warning' | 'info';
}

const MODES: Readonly<Record<DiagramMode, ModeMeta>> = {
  connected: {
    label: 'Connected',
    summary:
      'All three replicas exchange pending outbox operations and pull updates from the synchronization service.',
    statusText: 'At-least-once delivery with server-side idempotency',
    tone: 'success',
  },
  offline: {
    label: 'Offline',
    summary:
      'Device A is disconnected. Local writes commit to its local store and wait in its outbox while Devices B and C continue syncing.',
    statusText: 'Device A queued locally · Devices B & C syncing',
    tone: 'warning',
  },
  reconnecting: {
    label: 'Reconnecting',
    summary:
      'Device A regains connectivity, retries pending operations with immutable IDs, and reconciles remote changes.',
    statusText: 'Retrying Device A outbox with SHA-256 fingerprints',
    tone: 'info',
  },
};

const MODE_KEYS: readonly DiagramMode[] = ['connected', 'offline', 'reconnecting'];

/** Isometric diamond slab primitive matching SyncLab's landing-page 3D geometry. */
function IsoSlab({
  cx,
  cy,
  rx,
  ry,
  depth,
  topFill,
  leftFill,
  rightFill,
  stroke,
  strokeWidth = 1.1,
  className,
}: {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly depth: number;
  readonly topFill: string;
  readonly leftFill: string;
  readonly rightFill: string;
  readonly stroke: string;
  readonly strokeWidth?: number;
  readonly className?: string | undefined;
}) {
  const top = `${cx},${cy - ry} ${cx + rx},${cy} ${cx},${cy + ry} ${cx - rx},${cy}`;
  const left = `${cx - rx},${cy} ${cx},${cy + ry} ${cx},${cy + ry + depth} ${cx - rx},${cy + depth}`;
  const right = `${cx},${cy + ry} ${cx + rx},${cy} ${cx + rx},${cy + depth} ${cx},${cy + ry + depth}`;
  return (
    <g className={className} strokeLinejoin="round">
      <polygon points={left} fill={leftFill} stroke={stroke} strokeWidth={strokeWidth} />
      <polygon points={right} fill={rightFill} stroke={stroke} strokeWidth={strokeWidth} />
      <polygon points={top} fill={topFill} stroke={stroke} strokeWidth={strokeWidth} />
      <path
        d={`M ${cx - rx + 1} ${cy} L ${cx} ${cy + ry - 0.5} L ${cx + rx - 1} ${cy}`}
        fill="none"
        stroke="var(--foreground)"
        strokeOpacity="0.22"
        strokeWidth="0.9"
      />
    </g>
  );
}

/**
 * Responsive 3D isometric SVG architecture illustration for the Docs Introduction.
 * Uses CSS-only compositor animations (respecting reduced motion) and never mounts
 * live workspace services or emits native SVG `<title>` hover tooltips.
 */
export function IntroductionArchitecture() {
  const [mode, setMode] = useState<DiagramMode>('connected');
  const captionId = useId();
  const glowId = useId();
  const meta = MODES[mode];

  const deviceAAccent =
    mode === 'offline'
      ? 'var(--warning)'
      : mode === 'reconnecting'
        ? 'var(--interactive-outline)'
        : 'var(--success)';

  const deviceALineStroke =
    mode === 'offline'
      ? 'var(--warning)'
      : mode === 'reconnecting'
        ? 'var(--interactive-outline)'
        : 'var(--border-strong)';

  const devices = [
    {
      id: 'Device A',
      y: 66,
      sub: mode === 'offline' ? 'Queued locally' : 'Local store',
    },
    { id: 'Device B', y: 158, sub: 'Local store' },
    { id: 'Device C', y: 250, sub: 'Local store' },
  ] as const;

  return (
    <figure className="overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)]">
      {/* Header controls */}
      <div className="flex flex-nowrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--sidebar)] px-3.5 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-mono text-[0.6875rem] font-semibold tracking-[0.06em] text-[var(--foreground-subtle)] uppercase">
            <span className="hidden sm:inline">Conceptual </span>Illustration
          </span>
          <Badge tone={meta.tone} size="sm" dot className="hidden shrink-0 sm:inline-flex">
            {meta.label}
          </Badge>
        </div>

        {/* Mobile: compact Select on top right */}
        <div className="w-[8.75rem] shrink-0 sm:hidden">
          <Select
            aria-label="Synchronization topology state"
            value={mode}
            onValueChange={(val) => setMode(val as DiagramMode)}
            options={MODE_KEYS.map((key) => ({ value: key, label: MODES[key].label }))}
            className="h-8 px-3 text-xs"
          />
        </div>

        {/* Desktop: segmented pill control */}
        <div
          role="group"
          aria-label="Synchronization topology state"
          className="hidden shrink-0 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--background)] p-0.5 sm:inline-flex"
        >
          {MODE_KEYS.map((key) => {
            const active = mode === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(key)}
                className={cn(
                  'cursor-pointer rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                  active
                    ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
                    : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
                )}
              >
                {MODES[key].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Fluid 3D isometric stage (no native <title> tooltip, zero overlapping text) */}
      <div className="relative bg-[var(--background)] px-3 py-4 sm:px-6 sm:py-6">
        <svg
          viewBox="0 0 760 320"
          role="img"
          aria-label={`SyncLab 3D isometric synchronization topology in ${meta.label} state`}
          aria-describedby={captionId}
          className="mx-auto block h-auto w-full max-w-[46rem] select-none"
        >
          <defs>
            <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--interactive-outline)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--interactive-outline)" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Subtle ambient radial halo behind Sync Service */}
          <ellipse cx="380" cy="166" rx="180" ry="118" fill={`url(#${glowId})`} />

          {/* Faint isometric floor grid lines */}
          <g stroke="var(--border)" strokeWidth="0.7" opacity="0.5">
            <line x1="120" y1="296" x2="380" y2="176" />
            <line x1="210" y1="306" x2="470" y2="186" />
            <line x1="300" y1="312" x2="560" y2="192" />
            <line x1="640" y1="296" x2="380" y2="176" />
            <line x1="550" y1="306" x2="290" y2="186" />
            <line x1="460" y1="312" x2="200" y2="192" />
          </g>

          {/* Subtle orbital ring around Sync Service */}
          <ellipse
            cx="380"
            cy="170"
            rx="116"
            ry="54"
            fill="none"
            stroke="var(--border-strong)"
            strokeWidth="0.9"
            strokeDasharray="3 6"
            opacity="0.55"
          />

          {/* Connection paths: Devices -> Sync Service */}
          {devices.map((dev, idx) => {
            const isA = idx === 0;
            const pathD = `M 202 ${dev.y} C 254 ${dev.y}, 262 158, 314 158`;
            const baseStroke = isA ? deviceALineStroke : 'var(--border-strong)';
            const isOfflineA = isA && mode === 'offline';
            const isReconnectingA = isA && mode === 'reconnecting';
            return (
              <g key={`link-${dev.id}`}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={baseStroke}
                  strokeWidth={isReconnectingA ? 1.8 : 1.25}
                  strokeOpacity={isOfflineA ? 0.55 : 0.7}
                  strokeDasharray={isOfflineA ? '5 6' : undefined}
                />
                {!isOfflineA ? (
                  <path
                    d={pathD}
                    fill="none"
                    stroke={isReconnectingA ? 'var(--interactive-outline)' : 'var(--foreground)'}
                    strokeWidth={isReconnectingA ? 2.4 : 1.8}
                    strokeLinecap="round"
                    strokeOpacity={isReconnectingA ? 0.95 : 0.65}
                    className={isReconnectingA ? 'docs-iso-flow-fast' : 'docs-iso-flow'}
                  />
                ) : (
                  <g transform="translate(246, 98)">
                    <circle
                      cx={12}
                      cy={12}
                      r={10.5}
                      fill="var(--warning-bg)"
                      stroke="var(--warning)"
                      strokeWidth="1.25"
                    />
                    <path
                      d="M 8.5 8.5 L 15.5 15.5 M 15.5 8.5 L 8.5 15.5"
                      stroke="var(--warning-foreground)"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </g>
                )}
              </g>
            );
          })}

          {/* Connection path: Sync Service -> Server Persistence */}
          <g>
            <path
              d="M 452 160 L 552 160"
              fill="none"
              stroke="var(--border-strong)"
              strokeWidth="1.4"
              strokeOpacity="0.8"
            />
            <path
              d="M 452 160 L 552 160"
              fill="none"
              stroke={mode === 'reconnecting' ? 'var(--interactive-outline)' : 'var(--success)'}
              strokeWidth="2.2"
              strokeLinecap="round"
              className={mode === 'reconnecting' ? 'docs-iso-flow-fast' : 'docs-iso-flow'}
            />
          </g>

          {/* Left column: 3D isometric device slabs with crisp left-aligned labels */}
          {devices.map((dev, idx) => {
            const isA = idx === 0;
            const accent = isA ? deviceAAccent : 'var(--success)';
            const isActiveA = isA && mode !== 'connected';
            return (
              <g key={dev.id}>
                <IsoSlab
                  cx={160}
                  cy={dev.y - 4}
                  rx={42}
                  ry={18}
                  depth={12}
                  topFill={
                    isA && mode === 'offline'
                      ? 'var(--warning-bg)'
                      : isA && mode === 'reconnecting'
                        ? 'var(--information-bg)'
                        : 'var(--card)'
                  }
                  leftFill="var(--surface-elevated)"
                  rightFill="var(--sidebar)"
                  stroke={isActiveA ? accent : 'var(--border-strong)'}
                  strokeWidth={isActiveA ? 1.4 : 1.05}
                  className={isA && mode === 'reconnecting' ? 'docs-iso-float' : undefined}
                />
                {/* Status pulse indicator sitting cleanly on top of slab */}
                <circle cx={160} cy={dev.y - 4} r={3.6} fill={accent} className="docs-iso-pulse" />
                <circle cx={160} cy={dev.y - 4} r={2.8} fill={accent} />

                {/* Clean left-aligned label with generous horizontal margin */}
                <text
                  x={108}
                  y={dev.y - 2}
                  textAnchor="end"
                  fill="var(--foreground)"
                  fontSize="13"
                  fontWeight="700"
                  fontFamily="Inter, system-ui, sans-serif"
                >
                  {dev.id}
                </text>
                <text
                  x={108}
                  y={dev.y + 13}
                  textAnchor="end"
                  fill={
                    isA && mode === 'offline'
                      ? 'var(--warning-foreground)'
                      : 'var(--foreground-muted)'
                  }
                  fontSize="10.5"
                  fontFamily="JetBrains Mono, ui-monospace, monospace"
                >
                  {dev.sub}
                </text>
              </g>
            );
          })}

          {/* Center: Raised 3D double-slab Sync Service stack */}
          <g>
            <IsoSlab
              cx={380}
              cy={178}
              rx={66}
              ry={27}
              depth={16}
              topFill="var(--sidebar)"
              leftFill="var(--surface-elevated)"
              rightFill="var(--background)"
              stroke="var(--border-strong)"
            />
            <g className="docs-iso-float">
              <IsoSlab
                cx={380}
                cy={148}
                rx={64}
                ry={26}
                depth={16}
                topFill="var(--information-bg)"
                leftFill="var(--surface-elevated)"
                rightFill="var(--sidebar)"
                stroke="var(--interactive-outline)"
                strokeWidth={1.6}
              />
              {/* Simple geometric node emblem on top face */}
              <circle cx={380} cy={148} r={5} fill="var(--interactive-outline)" />
              <circle
                cx={380}
                cy={148}
                r={5}
                fill="var(--interactive-outline)"
                className="docs-iso-pulse"
              />
            </g>
            <text
              x={380}
              y={238}
              textAnchor="middle"
              fill="var(--foreground)"
              fontSize="13.5"
              fontWeight="700"
              fontFamily="Inter, system-ui, sans-serif"
            >
              Sync Service
            </text>
            <text
              x={380}
              y={254}
              textAnchor="middle"
              fill="var(--foreground-muted)"
              fontSize="10.5"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
            >
              Push / Pull · Idempotency
            </text>
          </g>

          {/* Right: 3-tier 3D Server Persistence stack */}
          <g>
            <IsoSlab
              cx={616}
              cy={186}
              rx={58}
              ry={23}
              depth={13}
              topFill="var(--card)"
              leftFill="var(--surface-elevated)"
              rightFill="var(--sidebar)"
              stroke="var(--border-strong)"
            />
            <IsoSlab
              cx={616}
              cy={163}
              rx={58}
              ry={23}
              depth={13}
              topFill="var(--card)"
              leftFill="var(--surface-elevated)"
              rightFill="var(--sidebar)"
              stroke="var(--border-strong)"
            />
            <g className="docs-iso-float-delay">
              <IsoSlab
                cx={616}
                cy={140}
                rx={58}
                ry={23}
                depth={13}
                topFill="var(--success-bg)"
                leftFill="var(--surface-elevated)"
                rightFill="var(--sidebar)"
                stroke="var(--success)"
                strokeWidth={1.35}
              />
              <circle cx={616} cy={140} r={3.8} fill="var(--success)" />
            </g>
            <text
              x={616}
              y={238}
              textAnchor="middle"
              fill="var(--foreground)"
              fontSize="13.5"
              fontWeight="700"
              fontFamily="Inter, system-ui, sans-serif"
            >
              Server Persistence
            </text>
            <text
              x={616}
              y={254}
              textAnchor="middle"
              fill="var(--foreground-muted)"
              fontSize="10.5"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
            >
              PostgreSQL · RLS · Log
            </text>
          </g>

          {/* Bottom centered mono caption line inside clear vertical band */}
          <text
            x={380}
            y={304}
            textAnchor="middle"
            fill="var(--foreground-muted)"
            fontSize="10.5"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            {meta.statusText}
          </text>
        </svg>

        {/* Crisp HTML legend visible on narrow mobile screens so text never shrinks tiny */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:hidden">
          <div className="rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs">
            <span className="font-semibold text-[var(--foreground)]">Devices A, B, C</span>
            <span className="block text-[var(--foreground-muted)]">
              Local store + pending outbox queues (
              {mode === 'offline' ? 'A queued locally' : 'all connected'})
            </span>
          </div>
          <div className="rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs">
            <span className="font-semibold text-[var(--foreground)]">Sync Service</span>
            <span className="block text-[var(--foreground-muted)]">
              Push / Pull API · Auth · Idempotency receipts
            </span>
          </div>
          <div className="rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs">
            <span className="font-semibold text-[var(--foreground)]">Server Persistence</span>
            <span className="block text-[var(--foreground-muted)]">
              PostgreSQL · Row Level Security · Change log
            </span>
          </div>
        </div>
      </div>

      <figcaption
        id={captionId}
        className="border-t border-[var(--border)] bg-[var(--sidebar)] px-4 py-2.5 text-xs leading-relaxed text-[var(--foreground-muted)]"
      >
        {meta.summary}
      </figcaption>
    </figure>
  );
}
