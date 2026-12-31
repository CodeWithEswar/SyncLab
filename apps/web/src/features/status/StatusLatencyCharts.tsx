import { useId, useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge, Button, Card, Icon, Popover, PopoverContent, PopoverTrigger } from '@synclab/ui';
import {
  SERVICE_STATUS_LABEL,
  formatLatency,
  type LatencyPoint,
  type PublicServiceStatus,
  type StatusTimeRange,
} from './status-api';

interface ChartDatum {
  readonly ts: number;
  readonly timestamp: string;
  readonly latencyMs: number | null;
  readonly status: LatencyPoint['status'] | null;
}

function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? null;
}

function formatAxisTime(ms: number, range: StatusTimeRange): string {
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return '';
  if (range === '24h') {
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatFullTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatAxisTick(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}s`;
  return `${Math.round(value)}`;
}

function buildDailySeriesFromService(
  service: PublicServiceStatus | undefined,
  rangeDays: number,
): readonly LatencyPoint[] {
  if (!service) return [];
  const slice = service.days.slice(Math.max(0, service.days.length - rangeDays));
  const pts: LatencyPoint[] = [];
  for (const d of slice) {
    if (d.totalChecks > 0 && d.avgLatencyMs !== null) {
      pts.push({
        timestamp: `${d.dayUtc}T12:00:00.000Z`,
        latencyMs: d.avgLatencyMs,
        status: d.status === 'no_data' ? 'unknown' : d.status,
      });
    }
  }
  return pts;
}

/**
 * Inserts explicit `null` gap points whenever consecutive observations are separated
 * by more than 3× the median sampling interval so Recharts leaves visible gaps
 * instead of drawing misleading lines across missed runs.
 */
function buildSeriesWithGaps(points: readonly LatencyPoint[]): readonly ChartDatum[] {
  const sorted = points
    .map((pt) => ({ pt, ts: Date.parse(pt.timestamp) }))
    .filter((x) => !Number.isNaN(x.ts))
    .sort((a, b) => a.ts - b.ts);

  if (sorted.length === 0) return [];

  const deltas: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (prev && curr) deltas.push(curr.ts - prev.ts);
  }
  const medDelta = percentile(deltas, 50) ?? 720_000;
  const gapThresholdMs = Math.max(medDelta * 3, 45 * 60_000);

  const out: ChartDatum[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const curr = sorted[i];
    if (!curr) continue;
    const prev = i > 0 ? sorted[i - 1] : undefined;
    if (prev && curr.ts - prev.ts > gapThresholdMs) {
      out.push({
        ts: Math.round((prev.ts + curr.ts) / 2),
        timestamp: new Date(Math.round((prev.ts + curr.ts) / 2)).toISOString(),
        latencyMs: null,
        status: null,
      });
    }
    out.push({
      ts: curr.ts,
      timestamp: curr.pt.timestamp,
      latencyMs: curr.pt.latencyMs,
      status: curr.pt.status,
    });
  }
  return out;
}

interface CustomTooltipProps {
  readonly active?: boolean;
  readonly payload?: readonly { readonly payload?: ChartDatum }[];
  readonly checkType: string;
}

function LatencyChartTooltip({ active, payload, checkType }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum || datum.latencyMs === null || datum.status === null) return null;

  return (
    <div className="space-y-1 rounded-[var(--radius-menu)] border border-[var(--border)] bg-[var(--popover)] px-3 py-2 text-[0.6875rem] shadow-[var(--shadow-popover)]">
      <div className="font-mono text-[var(--foreground-muted)]">
        {formatFullTimestamp(datum.timestamp)}
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs font-bold text-[var(--foreground)] tabular-nums">
          {formatLatency(datum.latencyMs)}
        </span>
        <Badge size="compact" tone={datum.status === 'operational' ? 'success' : 'warning'}>
          {SERVICE_STATUS_LABEL[datum.status]}
        </Badge>
      </div>
      <div className="text-[var(--foreground-subtle)]">{checkType}</div>
    </div>
  );
}

interface LatencyChartPanelProps {
  readonly title: string;
  readonly metricHint: string;
  readonly checkType: string;
  readonly range: StatusTimeRange;
  readonly points: readonly LatencyPoint[];
  readonly strokeVar: '--chart-1' | '--chart-2';
  readonly showZeroCaveat?: boolean;
  readonly aggregatedLabel?: string | null;
}

function LatencyChartPanel({
  title,
  metricHint,
  checkType,
  range,
  points,
  strokeVar,
  showZeroCaveat = false,
  aggregatedLabel = null,
}: LatencyChartPanelProps) {
  const gradId = useId().replace(/:/g, '');
  const data = useMemo(() => buildSeriesWithGaps(points), [points]);

  const rawValues = useMemo(
    () => data.map((d) => d.latencyMs).filter((v): v is number => typeof v === 'number' && v >= 0),
    [data],
  );
  const hasSuspiciousZero = showZeroCaveat && rawValues.some((v) => v === 0);
  // Exclude cached 0 ms readings from median/P95/min statistics so real latency stays readable.
  const validValues = useMemo(
    () => (hasSuspiciousZero ? rawValues.filter((v) => v > 0) : rawValues),
    [hasSuspiciousZero, rawValues],
  );
  const minVal = validValues.length > 0 ? Math.min(...validValues) : null;
  const maxVal = validValues.length > 0 ? Math.max(...validValues) : null;
  const med = percentile(validValues, 50);
  const p95 = percentile(validValues, 95);
  const latest = [...data].reverse().find((d) => d.latencyMs !== null)?.latencyMs ?? null;

  return (
    <Card className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      {/* Compact metric header */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-nowrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="truncate text-sm font-semibold text-[var(--foreground)]">{title}</h3>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="icon"
                  size="compact"
                  aria-label={`${title} details`}
                  className="size-6 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  <Icon name="info" size={13} />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-72 space-y-2 p-3.5 text-xs">
                <p className="font-semibold text-[var(--foreground)]">{checkType}</p>
                <p className="leading-relaxed text-[var(--foreground-muted)]">{metricHint}</p>
                <div className="grid grid-cols-3 gap-2 border-t border-[var(--border)] pt-2 font-mono text-[0.6875rem] tabular-nums">
                  <div>
                    <div className="text-[var(--foreground-subtle)]">Min</div>
                    <div className="text-[var(--foreground)]">{formatLatency(minVal)}</div>
                  </div>
                  <div>
                    <div className="text-[var(--foreground-subtle)]">Max</div>
                    <div className="text-[var(--foreground)]">{formatLatency(maxVal)}</div>
                  </div>
                  <div>
                    <div className="text-[var(--foreground-subtle)]">Samples</div>
                    <div className="text-[var(--foreground)]">{validValues.length}</div>
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          </div>
          <span className="font-mono text-sm font-bold text-[var(--foreground)] tabular-nums whitespace-nowrap">
            {formatLatency(latest)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
          <div className="flex flex-wrap items-center gap-3 font-mono">
            <span>
              Median <strong className="text-[var(--foreground)]">{formatLatency(med)}</strong>
            </span>
            <span>
              P95 <strong className="text-[var(--foreground)]">{formatLatency(p95)}</strong>
            </span>
          </div>
          {hasSuspiciousZero ? (
            <span className="text-[var(--warning-foreground)]">Includes cached 0 ms readings</span>
          ) : aggregatedLabel ? (
            <span className="text-[var(--foreground-subtle)]">{aggregatedLabel}</span>
          ) : null}
        </div>
      </div>

      {rawValues.length === 0 ? (
        <div className="flex h-[180px] items-center justify-center rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/40 px-4 text-center text-xs text-[var(--foreground-muted)]">
          Collecting latency samples for the {range} window.
        </div>
      ) : (
        <div
          className="h-[180px] w-full min-w-0 [&_.recharts-surface]:rounded-[var(--radius-navigation)] [&_.recharts-surface]:outline-none [&_.recharts-surface:focus]:outline-none [&_.recharts-wrapper]:outline-none [&_.recharts-surface:focus-visible]:outline-2 [&_.recharts-surface:focus-visible]:outline-offset-2 [&_.recharts-surface:focus-visible]:outline-[var(--focus-ring)]"
          role="img"
          aria-label={`${title} showing ${rawValues.length} observations from ${formatLatency(minVal)} to ${formatLatency(maxVal)}.`}
        >
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart
              data={[...data]}
              syncId="synclab-status-latency"
              margin={{ top: 8, right: 20, left: -12, bottom: 0 }}
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={`var(${strokeVar})`} stopOpacity={0.26} />
                  <stop offset="100%" stopColor={`var(${strokeVar})`} stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 3" />
              <XAxis
                dataKey="ts"
                type="number"
                scale="time"
                domain={['dataMin', 'dataMax']}
                tickFormatter={(ms: number) => formatAxisTime(ms, range)}
                tick={{ fontSize: 10, fill: 'var(--foreground-muted)' }}
                tickLine={false}
                axisLine={{ stroke: 'var(--border)' }}
                minTickGap={36}
              />
              <YAxis
                tickFormatter={formatAxisTick}
                tick={{ fontSize: 10, fill: 'var(--foreground-muted)' }}
                tickLine={false}
                axisLine={false}
                width={44}
                domain={[0, (dataMax: number) => Math.max(50, Math.ceil(dataMax * 1.15))]}
              />
              <RechartsTooltip
                cursor={{ stroke: 'var(--border-strong)', strokeWidth: 1, strokeDasharray: '3 3' }}
                content={<LatencyChartTooltip checkType={checkType} />}
              />
              <Area
                type="monotone"
                baseValue={0}
                dataKey="latencyMs"
                stroke={`var(${strokeVar})`}
                strokeWidth={2}
                fill={`url(#${gradId})`}
                connectNulls={false}
                isAnimationActive={false}
                dot={{ r: 2.5, fill: `var(${strokeVar})`, strokeWidth: 0 }}
                activeDot={{
                  r: 4.5,
                  fill: `var(${strokeVar})`,
                  stroke: 'var(--surface)',
                  strokeWidth: 1.5,
                }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

export interface StatusLatencyChartsProps {
  readonly range?: StatusTimeRange;
  readonly apiLatencySeries: readonly LatencyPoint[];
  readonly dbLatencySeries: readonly LatencyPoint[];
  readonly services?: readonly PublicServiceStatus[];
}

export function StatusLatencyCharts({
  range = '24h',
  apiLatencySeries,
  dbLatencySeries,
  services = [],
}: StatusLatencyChartsProps) {
  const apiService = services.find((s) => s.id === 'api');
  const dbService = services.find((s) => s.id === 'database');

  // For 90d, use daily rollup averages when available so the entire window is covered.
  const effectiveApi = useMemo(() => {
    if (range === '90d') {
      const daily = buildDailySeriesFromService(apiService, 90);
      if (daily.length > 0) return daily;
    }
    return apiLatencySeries;
  }, [apiLatencySeries, apiService, range]);

  const effectiveDb = useMemo(() => {
    if (range === '90d') {
      const daily = buildDailySeriesFromService(dbService, 90);
      if (daily.length > 0) return daily;
    }
    return dbLatencySeries;
  }, [dbLatencySeries, dbService, range]);

  const aggregatedLabel = range === '90d' ? 'Daily averages (UTC)' : null;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <LatencyChartPanel
        title="API probe latency"
        checkType="HTTP liveness (/health)"
        metricHint="Round-trip duration of scheduled Cloudflare Worker probes hitting the Fastify /health endpoint."
        range={range}
        points={effectiveApi}
        strokeVar="--chart-1"
        aggregatedLabel={aggregatedLabel}
      />
      <LatencyChartPanel
        title="Database readiness latency"
        checkType="PostgreSQL readiness (/ready)"
        metricHint="Server-reported PostgreSQL query verification duration returned by /ready. Does not represent total HTTP RTT."
        range={range}
        points={effectiveDb}
        strokeVar="--chart-2"
        showZeroCaveat
        aggregatedLabel={aggregatedLabel}
      />
    </div>
  );
}
