import { useEffect, useId, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { evaluateEventBasedSlo } from '@synclab/core';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Icon,
  Tooltip,
  cn,
} from '@synclab/ui';
import type {
  LatencyPoint,
  PublicStatusSnapshot,
  StatusTimeRange,
} from '../status/status-api';

type SloEvaluationResult = ReturnType<typeof evaluateEventBasedSlo>;
type StatusServiceItem = PublicStatusSnapshot['services'][number];

interface LatencyDatum {
  readonly ts: number;
  readonly timestamp: string;
  readonly apiLatencyMs: number | null;
  readonly dbLatencyMs: number | null;
}

interface SeriesStats {
  readonly count: number;
  readonly medianMs: number | null;
  readonly p95Ms: number | null;
  readonly p99Ms: number | null;
}

/**
 * Computes exact median, nearest-rank p95, and p99 strictly from one series' real observations (`OBS-015`).
 * Never mixes API and Database samples or averages precomputed percentiles.
 */
function computeSeriesStats(series: readonly LatencyPoint[]): SeriesStats {
  const values = series
    .map((pt) => pt.latencyMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  if (values.length === 0) {
    return { count: 0, medianMs: null, p95Ms: null, p99Ms: null };
  }
  const mid = Math.floor(values.length / 2);
  const medianMs =
    values.length % 2 === 1
      ? (values[mid] ?? null)
      : ((values[mid - 1] ?? 0) + (values[mid] ?? 0)) / 2;
  const p95Idx = Math.min(values.length - 1, Math.max(0, Math.ceil(values.length * 0.95) - 1));
  const p99Idx = Math.min(values.length - 1, Math.max(0, Math.ceil(values.length * 0.99) - 1));
  return {
    count: values.length,
    medianMs: medianMs !== null ? Math.round(medianMs) : null,
    p95Ms: values[p95Idx] !== undefined ? Math.round(values[p95Idx]) : null,
    p99Ms: values[p99Idx] !== undefined ? Math.round(values[p99Idx]) : null,
  };
}

function formatAxisLabel(ts: number, range: StatusTimeRange): string {
  const dt = new Date(ts);
  if (Number.isNaN(dt.getTime())) return '';
  if (range === '24h') {
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatTooltipTimestamp(iso: string, range: StatusTimeRange): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  if (range === '90d') {
    return dt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDay(dayUtc: string): string {
  const dt = new Date(`${dayUtc}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dayUtc;
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function mergeLatencySeries(
  apiSeries: readonly LatencyPoint[],
  dbSeries: readonly LatencyPoint[],
): readonly LatencyDatum[] {
  const buckets = new Map<
    number,
    { timestamp: string; apiLatencyMs: number | null; dbLatencyMs: number | null }
  >();
  for (const pt of apiSeries) {
    const ts = Date.parse(pt.timestamp);
    if (Number.isNaN(ts)) continue;
    const rounded = Math.round(ts / 60_000) * 60_000;
    const existing = buckets.get(rounded);
    buckets.set(rounded, {
      timestamp: pt.timestamp,
      apiLatencyMs: pt.latencyMs,
      dbLatencyMs: existing?.dbLatencyMs ?? null,
    });
  }
  for (const pt of dbSeries) {
    const ts = Date.parse(pt.timestamp);
    if (Number.isNaN(ts)) continue;
    const rounded = Math.round(ts / 60_000) * 60_000;
    const existing = buckets.get(rounded);
    buckets.set(rounded, {
      timestamp: existing?.timestamp ?? pt.timestamp,
      apiLatencyMs: existing?.apiLatencyMs ?? null,
      dbLatencyMs: pt.latencyMs,
    });
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([ts, value]) => ({ ts, ...value }));
}

/* =========================================================================
   1. Inline Metric Sparkline (real observations only — never fabricated)
   ========================================================================= */
export interface MetricSparklineProps {
  readonly values: readonly number[];
  readonly colorVar?: string;
  readonly ariaLabel: string;
}

export function MetricSparkline({
  values,
  colorVar = 'var(--chart-1)',
  ariaLabel,
}: MetricSparklineProps) {
  const gradId = useId();
  const data = useMemo(
    () => values.map((v, i) => ({ i, v })),
    [values],
  );
  if (data.length < 2) return null;

  return (
    <div
      className="pointer-events-none mt-2 h-8 w-full min-w-0 select-none"
      role="img"
      aria-label={ariaLabel}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 2, right: 0, bottom: 0, left: 0 }}
          accessibilityLayer={false}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colorVar} stopOpacity={0.28} />
              <stop offset="100%" stopColor={colorVar} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="v"
            stroke={colorVar}
            strokeWidth={1.5}
            fill={`url(#${gradId})`}
            isAnimationActive={false}
            dot={false}
            activeDot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/* =========================================================================
   2. Request Latency Profile (Gradient Area + Percentile Reference Lines)
   ========================================================================= */
interface TooltipProps {
  readonly active?: boolean;
  readonly payload?: readonly { readonly payload?: LatencyDatum }[];
  readonly range: StatusTimeRange;
}

function LatencyTooltip({ active, payload, range }: TooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;
  return (
    <div className="space-y-1.5 rounded-[var(--radius-menu)] border border-[var(--border)] bg-[var(--popover)] px-3 py-2 text-xs shadow-[var(--shadow-popover)]">
      <p className="font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
        {formatTooltipTimestamp(datum.timestamp, range)}
      </p>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-[var(--foreground-secondary)]">
          <span
            className="size-2 rounded-full bg-[var(--interactive-outline)]"
            aria-hidden="true"
          />
          API
        </span>
        <span className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
          {datum.apiLatencyMs !== null ? `${Math.round(datum.apiLatencyMs)} ms` : '—'}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-[var(--foreground-secondary)]">
          <span className="size-2 rounded-full bg-[var(--chart-2)]" aria-hidden="true" />
          Database
        </span>
        <span className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
          {datum.dbLatencyMs !== null ? `${Math.round(datum.dbLatencyMs)} ms` : '—'}
        </span>
      </div>
    </div>
  );
}

export interface LatencyTrendCardProps {
  readonly apiSeries: readonly LatencyPoint[];
  readonly dbSeries: readonly LatencyPoint[];
  readonly range: StatusTimeRange;
  readonly loading: boolean;
  readonly windowLabel: string;
}

export function LatencyTrendCard({
  apiSeries,
  dbSeries,
  range,
  loading,
  windowLabel,
}: LatencyTrendCardProps) {
  const apiGradId = useId();
  const dbGradId = useId();
  const [showApi, setShowApi] = useState(true);
  const [showDb, setShowDb] = useState(true);

  const data = useMemo(() => mergeLatencySeries(apiSeries, dbSeries), [apiSeries, dbSeries]);
  const apiStats = useMemo(() => computeSeriesStats(apiSeries), [apiSeries]);
  const dbStats = useMemo(() => computeSeriesStats(dbSeries), [dbSeries]);

  const seriesLabel = showApi && showDb ? 'All series' : showApi ? 'API only' : 'Database only';

  const toggleSeries = (target: 'api' | 'db') => {
    if (target === 'api') {
      if (showApi && !showDb) return;
      setShowApi((v) => !v);
      return;
    }
    if (showDb && !showApi) return;
    setShowDb((v) => !v);
  };

  return (
    <Card className="flex h-full min-w-0 flex-col overflow-hidden p-0">
      <CardHeader className="flex flex-row items-center justify-between gap-2.5 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-5">
        <div className="min-w-0 flex-1">
          <CardTitle className="text-base font-semibold">Request latency profile</CardTitle>
        </div>

        {/* Series filter dropdown (icon-only on mobile, compact label on desktop) */}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="size-9 shrink-0 justify-center px-0 sm:h-9 sm:w-auto sm:px-3.5"
              aria-label={`Filter latency series (${seriesLabel})`}
            >
              <Icon name="filter" size={14} className="shrink-0" />
              <span className="hidden whitespace-nowrap sm:inline">{seriesLabel}</span>
              <Icon name="chevronDown" size={14} className="hidden shrink-0 opacity-70 sm:inline" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem
              onSelect={() => toggleSeries('api')}
              className="flex items-center justify-between gap-3"
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <span
                  className="size-2 shrink-0 rounded-full bg-[var(--interactive-outline)]"
                  aria-hidden="true"
                />
                <span className="font-medium">API</span>
                <span className="font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
                  {apiStats.p95Ms !== null ? `p95 ${apiStats.p95Ms}ms` : '—'}
                </span>
              </span>
              {showApi ? (
                <Icon name="check" size={14} className="shrink-0 text-[var(--interactive-outline)]" />
              ) : null}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => toggleSeries('db')}
              className="flex items-center justify-between gap-3"
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <span
                  className="size-2 shrink-0 rounded-full bg-[var(--chart-2)]"
                  aria-hidden="true"
                />
                <span className="font-medium">Database</span>
                <span className="font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
                  {dbStats.medianMs !== null ? `med ${dbStats.medianMs}ms` : '—'}
                </span>
              </span>
              {showDb ? (
                <Icon name="check" size={14} className="shrink-0 text-[var(--interactive-outline)]" />
              ) : null}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col px-2 pt-4 pb-4 sm:px-6 sm:pt-6 sm:pb-5">
        {loading && data.length === 0 ? (
          <div
            className="flex h-[250px] items-center justify-center rounded-[var(--radius-panel)] border border-dashed border-[var(--border)] text-xs text-[var(--foreground-muted)]"
            role="status"
          >
            Loading observed latency series…
          </div>
        ) : data.length === 0 ? (
          <EmptyState
            icon="analytics"
            title="Awaiting historical telemetry"
            description="No monitoring probe samples were recorded for this window. Missing data is never plotted as zero."
            className="min-h-[250px] border border-dashed border-[var(--border)] bg-[var(--surface)]/40"
          />
        ) : (
          <>
            <div
              className="h-[250px] w-full min-w-0"
              role="img"
              aria-label={`API and database latency profile over ${windowLabel}`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 12 }}>
                  <defs>
                    <linearGradient id={apiGradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--interactive-outline)" stopOpacity={0.55} />
                      <stop offset="95%" stopColor="var(--interactive-outline)" stopOpacity={0.04} />
                    </linearGradient>
                    <linearGradient id={dbGradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.42} />
                      <stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.55} />
                  <XAxis
                    dataKey="ts"
                    type="number"
                    domain={['dataMin', 'dataMax']}
                    tickFormatter={(value: number) => formatAxisLabel(value, range)}
                    tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
                    axisLine={false}
                    tickLine={false}
                    tickMargin={8}
                    minTickGap={36}
                  />
                  <RechartsTooltip
                    cursor={false}
                    content={<LatencyTooltip range={range} />}
                  />
                  {showDb ? (
                    <Area
                      type="natural"
                      dataKey="dbLatencyMs"
                      stroke="var(--chart-2)"
                      strokeWidth={1.75}
                      fill={`url(#${dbGradId})`}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  ) : null}
                  {showApi ? (
                    <Area
                      type="natural"
                      dataKey="apiLatencyMs"
                      stroke="var(--interactive-outline)"
                      strokeWidth={1.75}
                      fill={`url(#${apiGradId})`}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  ) : null}
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 pt-3 text-xs text-[var(--foreground-muted)]">
              {showApi ? (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className="size-2 shrink-0 rounded-full bg-[var(--interactive-outline)]"
                    aria-hidden="true"
                  />
                  <span>API</span>
                  {apiStats.p95Ms !== null ? (
                    <span className="font-mono text-[11px] tabular-nums">p95 {apiStats.p95Ms}ms</span>
                  ) : null}
                </span>
              ) : null}
              {showDb ? (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className="size-2 shrink-0 rounded-full bg-[var(--chart-2)]"
                    aria-hidden="true"
                  />
                  <span>Database</span>
                  {dbStats.medianMs !== null ? (
                    <span className="font-mono text-[11px] tabular-nums">med {dbStats.medianMs}ms</span>
                  ) : null}
                </span>
              ) : null}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* =========================================================================
   3. Probe Outcomes Layered Step-Area Chart (replaces Donut/Pie chart)
   ========================================================================= */
export interface ProbeOutcomesAreaCardProps {
  readonly services: readonly StatusServiceItem[];
  readonly windowLabel: string;
}

export function ProbeOutcomesAreaCard({ services }: ProbeOutcomesAreaCardProps) {
  const passGradId = useId();
  const failGradId = useId();

  const { series, totalPassed, totalFailed, total } = useMemo(() => {
    const byDay = new Map<string, { passed: number; failed: number }>();
    let okSum = 0;
    let badSum = 0;
    for (const svc of services) {
      for (const day of svc.days) {
        if (day.totalChecks <= 0) continue;
        const ok = Math.max(0, day.totalChecks - day.failedChecks);
        const bad = Math.max(0, day.failedChecks);
        const prev = byDay.get(day.dayUtc) ?? { passed: 0, failed: 0 };
        byDay.set(day.dayUtc, { passed: prev.passed + ok, failed: prev.failed + bad });
        okSum += ok;
        badSum += bad;
      }
    }
    const rows = [...byDay.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([dayUtc, counts]) => ({
        dayUtc,
        label: formatShortDay(dayUtc),
        passed: counts.passed,
        failed: counts.failed,
      }));
    return { series: rows, totalPassed: okSum, totalFailed: badSum, total: okSum + badSum };
  }, [services]);

  return (
    <Card className="flex h-full min-w-0 flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
          Probe outcomes
        </h2>
        <div className="flex shrink-0 items-center gap-2.5 text-[11px] text-[var(--foreground-muted)]">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[var(--chart-2)]" />
            Pass
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[var(--chart-5)]" />
            Fail
          </span>
        </div>
      </div>

      <div className="mt-3 h-[200px] w-full min-w-0">
        {series.length === 0 ? (
          <EmptyState
            icon="check"
            title="No probe checks"
            description="Mutually exclusive counts appear once probes run."
            className="h-full w-full border border-dashed border-[var(--border)] bg-[var(--surface)]/40 py-6"
          />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 8, right: 6, bottom: 0, left: -18 }}>
              <defs>
                <linearGradient id={passGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id={failGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-5)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--chart-5)" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: 'var(--foreground-muted)' }}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 10, fill: 'var(--foreground-muted)' }}
                axisLine={false}
                tickLine={false}
              />
              <RechartsTooltip
                contentStyle={{
                  background: 'var(--popover)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
              />
              <Area
                type="stepAfter"
                dataKey="passed"
                name="Passed"
                stackId="outcomes"
                stroke="var(--chart-2)"
                strokeWidth={1.75}
                fill={`url(#${passGradId})`}
                isAnimationActive={false}
              />
              <Area
                type="stepAfter"
                dataKey="failed"
                name="Failed"
                stackId="outcomes"
                stroke="var(--chart-5)"
                strokeWidth={1.75}
                fill={`url(#${failGradId})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {total > 0 ? (
        <div className="mt-2 flex items-center justify-between gap-3 border-t border-[var(--border)] pt-2.5 text-xs">
          <span className="text-[var(--foreground-secondary)]">
            Passed <strong className="font-mono text-[var(--foreground)]">{totalPassed.toLocaleString()}</strong>
          </span>
          <span className="text-[var(--foreground-secondary)]">
            Failed <strong className="font-mono text-[var(--foreground)]">{totalFailed.toLocaleString()}</strong>
          </span>
        </div>
      ) : null}
    </Card>
  );
}

/* =========================================================================
   4. Error Budget History Step-Area Chart (replaces Radial Gauge)
   ========================================================================= */
export interface ErrorBudgetHistoryCardProps {
  readonly services: readonly StatusServiceItem[];
  readonly slo: SloEvaluationResult | null;
  readonly targetRatio: number;
  readonly onSimulate: () => void;
}

export function ErrorBudgetHistoryCard({
  services,
  slo,
  targetRatio,
  onSimulate,
}: ErrorBudgetHistoryCardProps) {
  const gradId = useId();
  const history = useMemo(() => {
    const apiSvc = services.find((s) => s.id === 'api');
    if (!apiSvc) return [];
    const allowedErrFraction = 1 - targetRatio;
    if (allowedErrFraction <= 0) return [];
    return apiSvc.days
      .filter((day) => day.totalChecks > 0)
      .map((day) => {
        const errFraction = day.failedChecks / day.totalChecks;
        const consumed = errFraction / allowedErrFraction;
        const remainingPct = Math.max(-50, Math.min(100, (1 - consumed) * 100));
        return {
          label: formatShortDay(day.dayUtc),
          remainingPct: Number(remainingPct.toFixed(1)),
          checks: day.totalChecks,
          failed: day.failedChecks,
        };
      });
  }, [services, targetRatio]);

  const currentRemainingPct =
    slo && slo.consumedBudgetRatio !== null
      ? Number.isFinite(slo.consumedBudgetRatio)
        ? Math.max(0, Math.min(100, (1 - slo.consumedBudgetRatio) * 100))
        : 0
      : null;

  const strokeColor =
    slo?.status === 'exhausted'
      ? 'var(--chart-5)'
      : currentRemainingPct !== null && currentRemainingPct < 30
        ? 'var(--chart-4)'
        : 'var(--chart-2)';

  return (
    <Card className="flex h-full min-w-0 flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
          Error budget history
        </h2>
        <Button size="sm" variant="ghost" onClick={onSimulate}>
          Simulate
        </Button>
      </div>

      <div className="mt-3 h-[200px] w-full min-w-0">
        {history.length === 0 ? (
          <EmptyState
            icon="shield"
            title="Insufficient data"
            description="No eligible observations recorded yet."
            className="h-full w-full border border-dashed border-[var(--border)] bg-[var(--surface)]/40 py-6"
          />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history} margin={{ top: 8, right: 6, bottom: 0, left: -16 }}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={strokeColor} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: 'var(--foreground-muted)' }}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                domain={[0, 100]}
                tickFormatter={(v: number) => `${v}%`}
                tick={{ fontSize: 10, fill: 'var(--foreground-muted)' }}
                axisLine={false}
                tickLine={false}
                width={40}
              />
              <ReferenceLine
                y={0}
                stroke="var(--chart-5)"
                strokeDasharray="4 4"
                strokeOpacity={0.6}
              />
              <RechartsTooltip
                formatter={(val: unknown) => [`${String(val)}%`, 'Budget remaining']}
                contentStyle={{
                  background: 'var(--popover)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
              />
              <Area
                type="stepAfter"
                dataKey="remainingPct"
                stroke={strokeColor}
                strokeWidth={1.75}
                fill={`url(#${gradId})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {slo ? (
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5 text-xs text-[var(--foreground-muted)]">
          <span>Evaluation</span>
          <Badge
            size="compact"
            tone={
              slo.status === 'satisfied'
                ? 'success'
                : slo.status === 'exhausted'
                  ? 'danger'
                  : 'neutral'
            }
          >
            {slo.status}
          </Badge>
        </div>
      ) : null}
    </Card>
  );
}

/* =========================================================================
   5. Latency Cumulative Distribution Curve (CDF — replaces Bar Histogram)
   ========================================================================= */
export interface LatencyCdfCardProps {
  readonly apiSeries: readonly LatencyPoint[];
  readonly dbSeries: readonly LatencyPoint[];
}

interface CdfPoint {
  readonly ms: number;
  readonly apiPct: number | null;
  readonly dbPct: number | null;
}

function buildCdfData(
  apiSeries: readonly LatencyPoint[],
  dbSeries: readonly LatencyPoint[],
): readonly CdfPoint[] {
  const apiSorted = apiSeries
    .map((p) => p.latencyMs)
    .filter((v): v is number => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  const dbSorted = dbSeries
    .map((p) => p.latencyMs)
    .filter((v): v is number => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);

  if (apiSorted.length === 0 && dbSorted.length === 0) return [];

  const maxMs = Math.max(
    apiSorted.at(-1) ?? 0,
    dbSorted.at(-1) ?? 0,
    100,
  );
  const steps = 20;
  const rows: CdfPoint[] = [];

  for (let i = 0; i <= steps; i += 1) {
    const threshold = Math.round((maxMs * i) / steps);
    const apiPct =
      apiSorted.length > 0
        ? Number(((apiSorted.filter((v) => v <= threshold).length / apiSorted.length) * 100).toFixed(1))
        : null;
    const dbPct =
      dbSorted.length > 0
        ? Number(((dbSorted.filter((v) => v <= threshold).length / dbSorted.length) * 100).toFixed(1))
        : null;
    rows.push({ ms: threshold, apiPct, dbPct });
  }
  return rows;
}

export function LatencyCdfCard({ apiSeries, dbSeries }: LatencyCdfCardProps) {
  const apiGradId = useId();
  const data = useMemo(() => buildCdfData(apiSeries, dbSeries), [apiSeries, dbSeries]);
  const apiStats = useMemo(() => computeSeriesStats(apiSeries), [apiSeries]);

  return (
    <Card className="flex h-full min-w-0 flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
          Latency CDF curve
        </h2>
        <div className="flex shrink-0 items-center gap-2.5 text-[11px] text-[var(--foreground-muted)]">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[var(--chart-1)]" />
            API
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[var(--chart-3)]" />
            DB
          </span>
        </div>
      </div>

      <div className="mt-3 h-[200px] w-full min-w-0">
        {data.length === 0 ? (
          <EmptyState
            icon="analytics"
            title="No distribution data"
            description="Cumulative curves render from recorded probes."
            className="h-full border border-dashed border-[var(--border)] bg-[var(--surface)]/40 py-6"
          />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: -16 }}>
              <defs>
                <linearGradient id={apiGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="ms"
                type="number"
                tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${v}ms`)}
                tick={{ fontSize: 10, fill: 'var(--foreground-muted)' }}
                axisLine={false}
                tickLine={false}
                minTickGap={28}
              />
              <YAxis
                domain={[0, 100]}
                tickFormatter={(v: number) => `${v}%`}
                tick={{ fontSize: 10, fill: 'var(--foreground-muted)' }}
                axisLine={false}
                tickLine={false}
                width={40}
              />
              <ReferenceLine y={50} stroke="var(--border-strong)" strokeDasharray="3 3" />
              <ReferenceLine y={95} stroke="var(--chart-4)" strokeDasharray="3 3" strokeOpacity={0.55} />
              <RechartsTooltip
                labelFormatter={(label) => `<= ${String(label)} ms`}
                formatter={(val: unknown, name) => [`${String(val)}%`, String(name)]}
                contentStyle={{
                  background: 'var(--popover)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="apiPct"
                name="API"
                stroke="var(--chart-1)"
                strokeWidth={1.75}
                fill={`url(#${apiGradId})`}
                isAnimationActive={false}
                connectNulls
              />
              <Line
                type="monotone"
                dataKey="dbPct"
                name="Database"
                stroke="var(--chart-3)"
                strokeWidth={1.75}
                dot={false}
                isAnimationActive={false}
                connectNulls
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {apiStats.count > 0 ? (
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5 text-[11px] font-mono text-[var(--foreground-muted)] tabular-nums">
          <span>p50 {apiStats.medianMs ?? '—'}ms</span>
          <span>p95 {apiStats.p95Ms ?? '—'}ms</span>
          <span>p99 {apiStats.p99Ms ?? '—'}ms</span>
        </div>
      ) : null}
    </Card>
  );
}

/* =========================================================================
   6. Interactive Service Latency Bar Chart (shadcn ChartBarInteractive style)
   ========================================================================= */
type ServiceLatencySeriesKey = 'api' | 'database';

export interface ServiceSmallMultiplesProps {
  readonly services: readonly StatusServiceItem[];
  readonly apiSeries?: readonly LatencyPoint[];
  readonly dbSeries?: readonly LatencyPoint[];
  readonly windowLabel?: string;
  readonly onSelectService?: (serviceId: string) => void;
}

interface ProbeBarDatum {
  readonly index: number;
  readonly timestamp: string;
  readonly tickLabel: string;
  readonly latencyMs: number;
  readonly status: StatusServiceItem['status'];
}

function formatServiceStatusLabel(status: StatusServiceItem['status']): string {
  switch (status) {
    case 'operational':
      return 'Healthy';
    case 'degraded':
      return 'Degraded';
    case 'partial_outage':
      return 'Partial outage';
    case 'major_outage':
      return 'Major outage';
    case 'maintenance':
      return 'Maintenance';
    default:
      return 'Unknown';
  }
}

function buildProbeBars(
  series: readonly LatencyPoint[],
  range: StatusTimeRange,
): readonly ProbeBarDatum[] {
  return [...series]
    .filter((pt) => typeof pt.latencyMs === 'number' && Number.isFinite(pt.latencyMs) && pt.latencyMs >= 0)
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
    .map((pt, index) => {
      const ts = Date.parse(pt.timestamp);
      return {
        index,
        timestamp: pt.timestamp,
        tickLabel: Number.isNaN(ts) ? pt.timestamp : formatAxisLabel(ts, range),
        latencyMs: Math.round(pt.latencyMs),
        status: pt.status,
      };
    });
}

function inferRangeFromLabel(windowLabel?: string): StatusTimeRange {
  if (!windowLabel) return '24h';
  const lower = windowLabel.toLowerCase();
  if (lower.includes('90')) return '90d';
  if (lower.includes('30')) return '30d';
  if (lower.includes('7')) return '7d';
  return '24h';
}

interface ProbeBarTooltipProps {
  readonly active?: boolean;
  readonly payload?: readonly {
    readonly payload?: ProbeBarDatum;
  }[];
  readonly seriesLabel: string;
  readonly colorVar: string;
  readonly range: StatusTimeRange;
}

function ProbeBarTooltip({
  active,
  payload,
  seriesLabel,
  colorVar,
  range,
}: ProbeBarTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0]?.payload;
  if (!entry) return null;

  return (
    <div className="min-w-[172px] rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--popover)] p-2.5 text-xs text-[var(--popover-foreground)] shadow-[var(--shadow-popover)]">
      <p className="pb-1.5 font-medium text-[var(--foreground)]">
        {formatTooltipTimestamp(entry.timestamp, range)}
      </p>
      <div className="flex items-center justify-between gap-4 border-t border-[var(--border)] pt-1.5">
        <span className="inline-flex items-center gap-1.5 text-[var(--foreground-muted)]">
          <span
            className="size-2 shrink-0 rounded-[2px]"
            style={{ backgroundColor: colorVar }}
          />
          {seriesLabel}
        </span>
        <span className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
          {entry.latencyMs.toLocaleString()} ms
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-4 text-[11px] text-[var(--foreground-muted)]">
        <span>Status</span>
        <span>{formatServiceStatusLabel(entry.status)}</span>
      </div>
    </div>
  );
}

interface SeriesTabMeta {
  readonly key: ServiceLatencySeriesKey;
  readonly label: string;
  readonly colorVar: string;
}

const API_TAB: SeriesTabMeta = {
  key: 'api',
  label: 'Core API',
  colorVar: 'var(--interactive-outline)',
};

const SERIES_TABS: readonly SeriesTabMeta[] = [
  API_TAB,
  {
    key: 'database',
    label: 'Database',
    colorVar: 'var(--chart-2)',
  },
];

const BAR_CATEGORY_GAP_RATIO = 0.22;

interface BarMatchedCursorProps {
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
}

/**
 * Matches Recharts' exact bar width for a single bar with `barCategoryGap`.
 * Recharts computes `size = Math.round(bandSize - 2 * bandSize * gapRatio)`.
 */
function BarMatchedCursor({ x = 0, y = 0, width = 0, height = 0 }: BarMatchedCursorProps) {
  if (width <= 0 || height <= 0) return null;
  const rawWidth = width - 2 * (width * BAR_CATEGORY_GAP_RATIO);
  const barWidth = rawWidth > 1 ? Math.round(rawWidth) : Math.max(rawWidth, 0);
  const barX = x + (width - barWidth) / 2;
  return (
    <rect
      x={barX}
      y={y}
      width={barWidth}
      height={height}
      fill="var(--foreground)"
      fillOpacity={0.08}
      stroke="none"
      pointerEvents="none"
    />
  );
}

export function ServiceSmallMultiples({
  services,
  apiSeries = [],
  dbSeries = [],
  windowLabel,
}: ServiceSmallMultiplesProps) {
  const [activeTab, setActiveTab] = useState<ServiceLatencySeriesKey>('api');
  const range = useMemo(() => inferRangeFromLabel(windowLabel), [windowLabel]);

  const apiBars = useMemo(() => buildProbeBars(apiSeries, range), [apiSeries, range]);
  const dbBars = useMemo(() => buildProbeBars(dbSeries, range), [dbSeries, range]);

  const apiStats = useMemo(() => computeSeriesStats(apiSeries), [apiSeries]);
  const dbStats = useMemo(() => computeSeriesStats(dbSeries), [dbSeries]);

  if (services.length === 0 && apiBars.length === 0 && dbBars.length === 0) return null;

  const activeTabMeta = SERIES_TABS.find((t) => t.key === activeTab) ?? API_TAB;
  const activeBars = activeTab === 'api' ? apiBars : dbBars;
  const totals: Record<ServiceLatencySeriesKey, number | null> = {
    api: apiStats.medianMs,
    database: dbStats.medianMs,
  };

  return (
    <Card className="min-w-0 overflow-hidden p-0">
      <CardHeader className="flex flex-col items-stretch gap-0 border-b border-[var(--border)] p-0 sm:flex-row">
        <div className="flex min-w-0 flex-1 flex-col justify-center px-4 py-3.5 sm:px-6 sm:py-5">
          <CardTitle className="text-base font-semibold">Service latency</CardTitle>
        </div>
        <div className="flex shrink-0">
          {SERIES_TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            const value = totals[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                data-active={isActive}
                aria-pressed={isActive}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  'relative flex flex-1 flex-col justify-center gap-1 border-t border-[var(--border)] px-5 py-3.5 text-left transition-colors even:border-l sm:min-w-[152px] sm:flex-none sm:border-t-0 sm:border-l sm:px-8 sm:py-5',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]',
                  isActive
                    ? 'bg-[var(--surface-elevated)]/70'
                    : 'hover:bg-[var(--surface-hover)]/45',
                )}
              >
                <span className="text-xs whitespace-nowrap text-[var(--foreground-muted)]">
                  {tab.label}
                </span>
                <span className="text-xl leading-none font-bold whitespace-nowrap text-[var(--foreground)] tabular-nums sm:text-3xl">
                  {value !== null ? `${value.toLocaleString()} ms` : '—'}
                </span>
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent className="px-2 pt-5 pb-4 sm:px-6 sm:pt-6 sm:pb-6">
        <div className="h-[240px] w-full min-w-0 sm:h-[260px]">
          {activeBars.length === 0 ? (
            <EmptyState
              icon="analytics"
              title="No probe history"
              description="Latency bars populate once scheduled checks record measurements."
              className="h-full border border-dashed border-[var(--border)] bg-[var(--surface)]/40 py-6"
            />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={activeBars}
                margin={{ top: 8, right: 12, bottom: 0, left: 12 }}
                barCategoryGap={`${BAR_CATEGORY_GAP_RATIO * 100}%`}
                className="cursor-pointer"
              >
                <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.55} />
                <XAxis
                  dataKey="tickLabel"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={10}
                  minTickGap={36}
                  tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
                />
                <RechartsTooltip
                  cursor={<BarMatchedCursor />}
                  content={
                    <ProbeBarTooltip
                      seriesLabel={activeTabMeta.label}
                      colorVar={activeTabMeta.colorVar}
                      range={range}
                    />
                  }
                />
                <Bar
                  dataKey="latencyMs"
                  fill={activeTabMeta.colorVar}
                  isAnimationActive={false}
                  className="cursor-pointer"
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/* =========================================================================
   7. Service Availability Timeline (Segmented SVG Bars)
   ========================================================================= */
export interface ServiceAvailabilityTimelineProps {
  readonly services: readonly StatusServiceItem[];
  readonly windowLabel: string;
}

function dayColor(status: string): string {
  if (status === 'operational') return 'var(--success-foreground)';
  if (status === 'degraded' || status === 'partial_outage') return 'var(--warning-foreground)';
  if (status === 'major_outage') return 'var(--danger-foreground)';
  return 'var(--border-strong)';
}

function useIsNarrowTimeline(): boolean {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (event: MediaQueryListEvent) => setNarrow(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return narrow;
}

export function ServiceAvailabilityTimeline({
  services,
  windowLabel,
}: ServiceAvailabilityTimelineProps) {
  const isNarrow = useIsNarrowTimeline();
  const range = useMemo(() => inferRangeFromLabel(windowLabel), [windowLabel]);

  const timelineMeta = useMemo(() => {
    const requestedDays =
      range === '90d' ? 90 : range === '30d' ? 30 : range === '7d' ? 7 : 14;
    const maxVisible = isNarrow ? Math.min(requestedDays, 21) : requestedDays;
    const rows = services.map((svc) => ({
      svc,
      visibleDays: svc.days.length > maxVisible ? svc.days.slice(-maxVisible) : svc.days,
    }));
    const sampleDays = rows.find((r) => r.visibleDays.length > 0)?.visibleDays ?? [];
    const firstDay = sampleDays[0];
    const lastDay = sampleDays[sampleDays.length - 1];
    const isTruncatedToMobile =
      isNarrow && services.some((svc) => svc.days.length > maxVisible && requestedDays > maxVisible);
    return {
      rows,
      shownCount: sampleDays.length,
      startLabel: firstDay ? formatShortDay(firstDay.dayUtc) : null,
      endLabel: lastDay ? formatShortDay(lastDay.dayUtc) : null,
      isTruncatedToMobile,
    };
  }, [services, range, isNarrow]);

  if (services.length === 0) return null;

  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <div className="flex flex-col gap-2.5 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="min-w-0 text-sm font-semibold text-[var(--foreground)]">
          Service availability timeline
        </h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-[var(--foreground-muted)] sm:shrink-0 sm:justify-end">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="size-2 shrink-0 rounded-full bg-[var(--success-foreground)]" />
            Healthy
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="size-2 shrink-0 rounded-full bg-[var(--warning-foreground)]" />
            Degraded
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="size-2 shrink-0 rounded-full bg-[var(--danger-foreground)]" />
            Outage
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="size-2 shrink-0 rounded-full bg-[var(--border-strong)]" />
            No data
          </span>
        </div>
      </div>

      <div className="space-y-3.5">
        {timelineMeta.rows.map(({ svc, visibleDays }) => (
          <div key={svc.id} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="min-w-0 truncate font-medium text-[var(--foreground)]">
                {svc.displayName}
              </span>
              <span className="shrink-0 font-mono text-[var(--foreground-muted)] tabular-nums">
                {svc.uptimePercent !== null ? `${svc.uptimePercent.toFixed(2)}%` : '—'}
              </span>
            </div>
            <div
              className={cn(
                'flex h-4 w-full items-center sm:h-3.5',
                timelineMeta.shownCount > 45 ? 'gap-[2px]' : 'gap-[3px] sm:gap-1',
              )}
            >
              {visibleDays.length === 0 ? (
                <div className="h-full w-full rounded-[3px] bg-[var(--border-strong)]/35" />
              ) : (
                visibleDays.map((day) => (
                  <Tooltip
                    key={day.dayUtc}
                    content={`${day.dayUtc} · ${
                      day.totalChecks > 0
                        ? `${day.totalChecks - day.failedChecks}/${day.totalChecks} checks passed`
                        : 'No checks recorded'
                    }`}
                  >
                    <div
                      className="h-full min-w-[2px] flex-1 cursor-pointer rounded-[2px] transition-opacity hover:opacity-80"
                      style={{
                        backgroundColor:
                          day.totalChecks > 0 ? dayColor(day.status) : 'var(--border-strong)',
                        opacity: day.totalChecks > 0 ? 0.92 : 0.28,
                      }}
                    />
                  </Tooltip>
                ))
              )}
            </div>
          </div>
        ))}
      </div>

      {timelineMeta.startLabel && timelineMeta.endLabel ? (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5 text-[11px] font-mono text-[var(--foreground-muted)] tabular-nums">
          <span>{timelineMeta.startLabel}</span>
          <span>{timelineMeta.endLabel}</span>
        </div>
      ) : null}
    </Card>
  );
}
