import { useState } from 'react';
import { Card, cn } from '@synclab/ui';
import { formatLatency, type LatencyPoint } from './status-api';

export interface LatencyChartPanelProps {
  readonly title: string;
  readonly description: string;
  readonly points: readonly LatencyPoint[];
  readonly strokeVar: '--chart-1' | '--chart-2';
}

const CHART_W = 480;
const CHART_H = 148;
const PAD_LEFT = 42;
const PAD_RIGHT = 12;
const PAD_TOP = 14;
const PAD_BOTTOM = 24;

function formatShortTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

function LatencyChartPanel({ title, description, points, strokeVar }: LatencyChartPanelProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const values = points.map((p) => p.latencyMs);
  const maxVal = values.length > 0 ? Math.max(50, ...values) : 100;
  const med = median(values);
  const latest = points[points.length - 1]?.latencyMs ?? null;

  const innerW = CHART_W - PAD_LEFT - PAD_RIGHT;
  const innerH = CHART_H - PAD_TOP - PAD_BOTTOM;

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1 ? PAD_LEFT + innerW / 2 : PAD_LEFT + (idx / (points.length - 1)) * innerW;
    const y = PAD_TOP + innerH - (pt.latencyMs / maxVal) * innerH;
    return { x, y, pt };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const activeCoord = hoveredIdx !== null ? coords[hoveredIdx] : undefined;
  const midTick = Math.round(maxVal / 2);

  return (
    <Card className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">{title}</h3>
          <p className="text-xs text-[var(--foreground-muted)]">{description}</p>
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 px-2.5 py-1.5 font-mono text-xs tabular-nums sm:justify-end sm:border-0 sm:bg-transparent sm:p-0">
          <span className="text-[var(--foreground-muted)]">
            Median <strong className="text-[var(--foreground)]">{formatLatency(med)}</strong>
          </span>
          <span className="text-[var(--foreground-muted)]">
            Latest <strong className="text-[var(--foreground)]">{formatLatency(latest)}</strong>
          </span>
        </div>
      </div>

      {points.length < 2 ? (
        <div className="flex h-[148px] items-center justify-center rounded-[var(--radius-panel)] border border-dashed border-[var(--border)] px-4 text-center text-xs text-[var(--foreground-muted)]">
          Collecting monitoring latency samples ({points.length} recorded in this window).
        </div>
      ) : (
        <div className="relative min-w-0">
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            role="img"
            aria-label={`${title} chart showing ${points.length} synthetic probe observations from ${formatLatency(Math.min(...values))} to ${formatLatency(Math.max(...values))}.`}
            className="h-[148px] w-full overflow-visible"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {[0, 0.5, 1].map((fraction) => {
              const y = PAD_TOP + innerH - fraction * innerH;
              const tickLabel =
                fraction === 0 ? '0' : fraction === 0.5 ? `${midTick}` : `${maxVal}`;
              return (
                <g key={fraction}>
                  <line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={CHART_W - PAD_RIGHT}
                    y2={y}
                    stroke="var(--border)"
                    strokeWidth="1"
                    strokeDasharray={fraction === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={PAD_LEFT - 8}
                    y={y + 3}
                    textAnchor="end"
                    fill="var(--foreground-muted)"
                    fontSize="10"
                    className="font-mono"
                  >
                    {tickLabel}
                  </text>
                </g>
              );
            })}

            <polyline
              fill="none"
              stroke={`var(${strokeVar})`}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polyline}
            />

            {coords.map((c, idx) => (
              <circle
                key={`${c.pt.timestamp}-${idx}`}
                cx={c.x}
                cy={c.y}
                r={hoveredIdx === idx ? 4 : 2}
                fill={`var(${strokeVar})`}
                className={cn(
                  'cursor-pointer transition-opacity',
                  hoveredIdx === idx ? 'opacity-100' : 'opacity-60 hover:opacity-100',
                )}
                onMouseEnter={() => setHoveredIdx(idx)}
                onFocus={() => setHoveredIdx(idx)}
                onBlur={() => setHoveredIdx(null)}
                tabIndex={0}
                role="img"
                aria-label={`${formatShortTime(c.pt.timestamp)}: ${formatLatency(c.pt.latencyMs)}`}
              />
            ))}

            <text
              x={PAD_LEFT}
              y={CHART_H - 6}
              fill="var(--foreground-muted)"
              fontSize="10"
              className="font-mono"
            >
              {formatShortTime(points[0]?.timestamp ?? '')}
            </text>
            <text
              x={CHART_W - PAD_RIGHT}
              y={CHART_H - 6}
              textAnchor="end"
              fill="var(--foreground-muted)"
              fontSize="10"
              className="font-mono"
            >
              {formatShortTime(points[points.length - 1]?.timestamp ?? '')}
            </text>
          </svg>

          {activeCoord ? (
            <div className="pointer-events-none absolute right-2 top-1 rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 font-mono text-[0.6875rem] text-[var(--foreground)] shadow-sm tabular-nums">
              {formatShortTime(activeCoord.pt.timestamp)} ·{' '}
              {formatLatency(activeCoord.pt.latencyMs)}
            </div>
          ) : null}
        </div>
      )}
    </Card>
  );
}

export interface StatusLatencyChartsProps {
  readonly apiLatencySeries: readonly LatencyPoint[];
  readonly dbLatencySeries: readonly LatencyPoint[];
}

export function StatusLatencyCharts({
  apiLatencySeries,
  dbLatencySeries,
}: StatusLatencyChartsProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <LatencyChartPanel
        title="API probe latency (ms)"
        description="HTTP liveness probe duration."
        points={apiLatencySeries}
        strokeVar="--chart-1"
      />
      <LatencyChartPanel
        title="Database readiness latency (ms)"
        description="PostgreSQL check via /ready."
        points={dbLatencySeries}
        strokeVar="--chart-2"
      />
    </div>
  );
}
