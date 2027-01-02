import { useId, useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Badge, Card, CardContent, CardHeader, EmptyState, cn } from '@synclab/ui';
import type { PersistedArenaRun } from '../benchmarks/AlgorithmArenaPanel';
import {
  BUNDLE_MANIFEST,
  VERIFIED_BENCHMARK_COMPARISONS,
  computeSpeedupLabel,
  formatKb,
  formatPercentChange,
} from './performance-data';

/* =========================================================================
   1. Normalized Baseline vs Candidate Slope Chart (No intermediate fake pts)
   ========================================================================= */
interface SlopePoint {
  readonly stage: string;
  readonly entryRaw: number;
  readonly entryGz: number;
  readonly sqliteInserts: number;
  readonly sqliteReads: number;
  readonly distTotalRaw: number;
}

const SLOPE_SERIES = [
  { key: 'entryRaw', id: 'entry-raw', label: 'Raw entry JS', color: 'var(--interactive-outline)' },
  { key: 'entryGz', id: 'entry-gz', label: 'Gzip entry JS', color: 'var(--chart-1)' },
  { key: 'sqliteInserts', id: 'sqlite-tx-inserts', label: 'SQLite inserts', color: 'var(--chart-2)' },
  { key: 'sqliteReads', id: 'sqlite-indexed-reads', label: 'Indexed reads', color: 'var(--chart-3)' },
  { key: 'distTotalRaw', id: 'dist-total-raw', label: 'Baseline dist raw', color: 'var(--chart-4)' },
] as const;

function buildSlopeData(): readonly SlopePoint[] {
  const ratioOf = (id: string): number => {
    const rec = VERIFIED_BENCHMARK_COMPARISONS.find((r) => r.id === id);
    if (!rec || rec.baselineValue === null || rec.candidateValue === null || rec.baselineValue <= 0) {
      return 100;
    }
    return Math.round((rec.candidateValue / rec.baselineValue) * 1000) / 10;
  };
  return [
    {
      stage: 'Baseline (100%)',
      entryRaw: 100,
      entryGz: 100,
      sqliteInserts: 100,
      sqliteReads: 100,
      distTotalRaw: 100,
    },
    {
      stage: 'Candidate',
      entryRaw: ratioOf('entry-raw'),
      entryGz: ratioOf('entry-gz'),
      sqliteInserts: ratioOf('sqlite-tx-inserts'),
      sqliteReads: ratioOf('sqlite-indexed-reads'),
      distTotalRaw: ratioOf('dist-total-raw'),
    },
  ];
}

interface SlopeTooltipProps {
  readonly active?: boolean;
  readonly label?: string;
}

function SlopeTooltip({ active, label }: SlopeTooltipProps) {
  if (!active) return null;
  const isCandidate = label === 'Candidate';
  return (
    <div className="min-w-[210px] space-y-1.5 rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--popover)] p-3 text-xs text-[var(--popover-foreground)] shadow-[var(--shadow-popover)]">
      <p className="font-semibold text-[var(--foreground)]">{label}</p>
      <div className="space-y-1 border-t border-[var(--border)] pt-1.5">
        {SLOPE_SERIES.map((series) => {
          const rec = VERIFIED_BENCHMARK_COMPARISONS.find((r) => r.id === series.id);
          if (!rec || rec.baselineValue === null || rec.candidateValue === null) return null;
          const display = isCandidate ? rec.candidateDisplay : rec.baselineDisplay;
          const pct = isCandidate
            ? Math.round((rec.candidateValue / rec.baselineValue) * 1000) / 10
            : 100;
          return (
            <div key={series.id} className="flex items-center justify-between gap-3">
              <span className="inline-flex min-w-0 items-center gap-1.5 text-[var(--foreground-muted)]">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: series.color }}
                />
                <span className="truncate">{series.label}</span>
              </span>
              <span className="shrink-0 font-mono text-[11px] font-medium text-[var(--foreground)] tabular-nums">
                {display} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function NormalizedComparisonChart() {
  const data = useMemo(() => buildSlopeData(), []);

  return (
    <Card className="flex h-full min-w-0 flex-col overflow-hidden p-0">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
        <h2 className="min-w-0 truncate text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
          Performance improvements
        </h2>
        <Badge size="compact" tone="neutral" className="shrink-0 whitespace-nowrap">
          Baseline = 100%
        </Badge>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col px-2 pt-4 pb-4 sm:px-6 sm:pt-5 sm:pb-5">
        <div
          className="h-[240px] w-full min-w-0"
          role="img"
          aria-label="Normalized baseline versus candidate slope comparison; lower is better"
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 12, right: 24, bottom: 4, left: 24 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.55} />
              <XAxis
                dataKey="stage"
                tickLine={false}
                axisLine={false}
                tickMargin={10}
                tick={{ fontSize: 12, fill: 'var(--foreground-muted)' }}
              />
              <YAxis
                domain={[0, 115]}
                tickFormatter={(v: number) => `${v}%`}
                tickLine={false}
                axisLine={false}
                width={42}
                tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
              />
              <ReferenceLine y={100} stroke="var(--border-strong)" strokeDasharray="3 3" />
              <RechartsTooltip content={<SlopeTooltip />} />
              {SLOPE_SERIES.map((series) => (
                <Line
                  key={series.key}
                  type="linear"
                  dataKey={series.key}
                  name={series.label}
                  stroke={series.color}
                  strokeWidth={2}
                  dot={{ r: 4, fill: series.color, strokeWidth: 0 }}
                  activeDot={{ r: 5.5 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-3 text-xs text-[var(--foreground-muted)]">
          {SLOPE_SERIES.map((series) => {
            const rec = VERIFIED_BENCHMARK_COMPARISONS.find((r) => r.id === series.id);
            const speedup = rec
              ? computeSpeedupLabel(rec.baselineValue, rec.candidateValue, rec.lowerIsBetter)
              : null;
            const deltaPct =
              rec && rec.baselineValue && rec.candidateValue
                ? ((rec.candidateValue - rec.baselineValue) / rec.baselineValue) * 100
                : null;
            return (
              <span key={series.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: series.color }}
                />
                <span>{series.label}</span>
                <span className="font-mono text-[11px] text-[var(--foreground)] tabular-nums">
                  {series.id.startsWith('sqlite') && speedup
                    ? speedup
                    : formatPercentChange(deltaPct)}
                </span>
              </span>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

/* =========================================================================
   2. Cumulative Bundle Size Curve (AreaChart — no bar/pie/donut charts)
   ========================================================================= */
interface CumulativeChunkDatum {
  readonly rank: number;
  readonly file: string;
  readonly category: string;
  readonly rawKb: number;
  readonly gzKb: number;
  readonly cumulativeGzKb: number;
}

interface BundleTooltipProps {
  readonly active?: boolean;
  readonly payload?: readonly { readonly payload?: CumulativeChunkDatum }[];
}

function BundleTooltip({ active, payload }: BundleTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;
  return (
    <div className="max-w-[260px] space-y-1 rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--popover)] p-2.5 text-xs text-[var(--popover-foreground)] shadow-[var(--shadow-popover)]">
      <p className="truncate font-mono font-semibold text-[var(--foreground)]">{pt.file}</p>
      <div className="flex items-center justify-between gap-4 border-t border-[var(--border)] pt-1">
        <span className="text-[var(--foreground-muted)]">Chunk gz / raw</span>
        <span className="font-mono tabular-nums">
          {pt.gzKb.toFixed(1)} / {pt.rawKb.toFixed(1)} kB
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[var(--foreground-muted)]">Cumulative gz</span>
        <span className="font-mono font-semibold tabular-nums">
          {pt.cumulativeGzKb >= 1024
            ? `${(pt.cumulativeGzKb / 1024).toFixed(2)} MB`
            : `${pt.cumulativeGzKb.toFixed(1)} kB`}
        </span>
      </div>
    </div>
  );
}

export function BundleCumulativeChart() {
  const gradId = useId();
  const data = useMemo<readonly CumulativeChunkDatum[]>(() => {
    let runningGz = 0;
    return BUNDLE_MANIFEST.assets.slice(0, 40).map((asset, index) => {
      runningGz += asset.gz;
      return {
        rank: index + 1,
        file: asset.file,
        category: asset.category,
        rawKb: asset.raw / 1024,
        gzKb: asset.gz / 1024,
        cumulativeGzKb: runningGz / 1024,
      };
    });
  }, []);

  if (data.length === 0) return null;

  return (
    <Card className="min-w-0 overflow-hidden p-0">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
        <h2 className="min-w-0 truncate text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
          Cumulative asset footprint
        </h2>
        <Badge size="compact" tone="neutral" className="shrink-0 whitespace-nowrap">
          Top 40 chunks (gz)
        </Badge>
      </CardHeader>
      <CardContent className="px-2 pt-4 pb-4 sm:px-6 sm:pt-5 sm:pb-5">
        <div className="h-[240px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 4 }}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--interactive-outline)" stopOpacity={0.48} />
                  <stop offset="95%" stopColor="var(--interactive-outline)" stopOpacity={0.04} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.55} />
              <XAxis
                dataKey="rank"
                tickFormatter={(v: number) => `#${v}`}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                minTickGap={24}
                tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
              />
              <YAxis
                tickFormatter={(v: number) =>
                  v >= 1024 ? `${(v / 1024).toFixed(1)}M` : `${Math.round(v)}k`
                }
                tickLine={false}
                axisLine={false}
                width={44}
                tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
              />
              <ReferenceLine
                y={BUNDLE_MANIFEST.entryBudgetGzBytes / 1024}
                stroke="var(--chart-4)"
                strokeDasharray="4 4"
                strokeOpacity={0.75}
              />
              <RechartsTooltip cursor={false} content={<BundleTooltip />} />
              <Area
                type="monotone"
                dataKey="cumulativeGzKb"
                stroke="var(--interactive-outline)"
                strokeWidth={2}
                fill={`url(#${gradId})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5 text-[11px] text-[var(--foreground-muted)]">
          <span className="font-mono tabular-nums">
            Total dist: {formatKb(BUNDLE_MANIFEST.totalGzBytes)} gz across{' '}
            {BUNDLE_MANIFEST.assetCount} assets
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-0.5 w-3 bg-[var(--chart-4)]" />
            Entry budget 220 kB gz
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/* =========================================================================
   3. Adaptive Batch Controller Live Simulation (Composed Area + Step Line)
   ========================================================================= */
export interface AdaptiveSimPoint {
  readonly step: number;
  readonly eventLabel: string;
  readonly batchSize: number;
  readonly ewmaLatencyMs: number | null;
}

export interface AdaptiveControllerChartProps {
  readonly history: readonly AdaptiveSimPoint[];
  readonly targetLatencyMs: number;
}

interface AdaptiveTooltipProps {
  readonly active?: boolean;
  readonly payload?: readonly { readonly payload?: AdaptiveSimPoint }[];
}

function AdaptiveTooltip({ active, payload }: AdaptiveTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;
  return (
    <div className="min-w-[180px] space-y-1 rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--popover)] p-2.5 text-xs shadow-[var(--shadow-popover)]">
      <p className="font-semibold text-[var(--foreground)]">
        Step #{pt.step} · {pt.eventLabel}
      </p>
      <div className="flex items-center justify-between gap-4 border-t border-[var(--border)] pt-1">
        <span className="inline-flex items-center gap-1.5 text-[var(--foreground-muted)]">
          <span className="size-2 rounded-full bg-[var(--interactive-outline)]" />
          Batch size
        </span>
        <span className="font-mono font-semibold tabular-nums">{pt.batchSize} ops</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-[var(--foreground-muted)]">
          <span className="size-2 rounded-full bg-[var(--chart-2)]" />
          EWMA latency
        </span>
        <span className="font-mono font-semibold tabular-nums">
          {pt.ewmaLatencyMs !== null ? `${pt.ewmaLatencyMs.toFixed(0)} ms` : '—'}
        </span>
      </div>
    </div>
  );
}

export function AdaptiveControllerChart({
  history,
  targetLatencyMs,
}: AdaptiveControllerChartProps) {
  const gradId = useId();

  return (
    <Card className="min-w-0 overflow-hidden p-0">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
        <h2 className="min-w-0 truncate text-sm font-semibold tracking-[-0.02em] text-[var(--foreground)] sm:text-base">
          <span className="sm:hidden">Batch &amp; EWMA</span>
          <span className="hidden sm:inline">Batch size &amp; EWMA response</span>
        </h2>
        <Badge size="compact" tone="info" className="shrink-0 whitespace-nowrap">
          <span className="sm:hidden">Simulator</span>
          <span className="hidden sm:inline">Isolated simulator</span>
        </Badge>
      </CardHeader>
      <CardContent className="px-2 pt-4 pb-4 sm:px-6 sm:pt-5 sm:pb-5">
        <div className="h-[230px] w-full min-w-0">
          {history.length === 0 ? (
            <EmptyState
              icon="activity"
              title="No simulated events yet"
              description="Send sample outcomes below to watch AdaptiveBatchController adjust batch size."
              className="h-full border border-dashed border-[var(--border)] bg-[var(--surface)]/40 py-6"
            />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={history} margin={{ top: 8, right: 12, bottom: 0, left: 4 }}>
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.55} />
                <XAxis
                  dataKey="step"
                  tickFormatter={(v: number) => `#${v}`}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
                />
                <YAxis
                  yAxisId="batch"
                  orientation="left"
                  domain={[0, 'dataMax + 15']}
                  tickLine={false}
                  axisLine={false}
                  width={34}
                  tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
                />
                <YAxis
                  yAxisId="lat"
                  orientation="right"
                  tickFormatter={(v: number) => `${v}ms`}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
                />
                <ReferenceLine
                  yAxisId="lat"
                  y={targetLatencyMs}
                  stroke="var(--chart-4)"
                  strokeDasharray="3 3"
                  strokeOpacity={0.6}
                />
                <RechartsTooltip cursor={false} content={<AdaptiveTooltip />} />
                <Area
                  yAxisId="lat"
                  type="monotone"
                  dataKey="ewmaLatencyMs"
                  stroke="var(--chart-2)"
                  strokeWidth={1.75}
                  fill={`url(#${gradId})`}
                  connectNulls
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="batch"
                  type="stepAfter"
                  dataKey="batchSize"
                  stroke="var(--interactive-outline)"
                  strokeWidth={2.25}
                  dot={{ r: 3, fill: 'var(--interactive-outline)', strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 pt-3 text-xs text-[var(--foreground-muted)]">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="size-2 rounded-full bg-[var(--interactive-outline)]" />
            Batch size (ops)
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="size-2 rounded-full bg-[var(--chart-2)]" />
            EWMA latency (ms)
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-0.5 w-3 bg-[var(--chart-4)]" />
            Target {targetLatencyMs}ms
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/* =========================================================================
   4. Algorithm Empirical Scaling Scatter Chart (Real browser runs only)
   ========================================================================= */
export interface AlgorithmScalingChartProps {
  readonly runs: readonly PersistedArenaRun[];
}

interface ScatterTooltipProps {
  readonly active?: boolean;
  readonly payload?: readonly { readonly payload?: PersistedArenaRun }[];
}

function ScatterTooltip({ active, payload }: ScatterTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const run = payload[0]?.payload;
  if (!run) return null;
  return (
    <div className="min-w-[190px] space-y-1 rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--popover)] p-2.5 text-xs shadow-[var(--shadow-popover)]">
      <p className="font-semibold text-[var(--foreground)]">{run.algorithmName}</p>
      <div className="flex items-center justify-between gap-4 border-t border-[var(--border)] pt-1">
        <span className="text-[var(--foreground-muted)]">Input size</span>
        <span className="font-mono tabular-nums">n = {run.inputSize.toLocaleString()}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[var(--foreground-muted)]">Median time</span>
        <span className="font-mono font-semibold tabular-nums">{run.medianMs.toFixed(3)} ms</span>
      </div>
    </div>
  );
}

export function AlgorithmScalingChart({ runs }: AlgorithmScalingChartProps) {
  return (
    <Card className="min-w-0 overflow-hidden p-0">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
        <h2 className="min-w-0 truncate text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
          Empirical scaling observations
        </h2>
        <Badge size="compact" tone="neutral" className="shrink-0 whitespace-nowrap">
          {runs.length} run{runs.length === 1 ? '' : 's'}
        </Badge>
      </CardHeader>
      <CardContent className="px-2 pt-4 pb-4 sm:px-6 sm:pt-5 sm:pb-5">
        <div className="h-[220px] w-full min-w-0">
          {runs.length === 0 ? (
            <EmptyState
              icon="analytics"
              title="No algorithm runs recorded"
              description="Run a browser microbenchmark below to plot measured input size versus duration."
              className="h-full border border-dashed border-[var(--border)] bg-[var(--surface)]/40 py-6"
            />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, bottom: 4, left: 4 }}>
                <CartesianGrid stroke="var(--border)" strokeOpacity={0.55} />
                <XAxis
                  type="number"
                  dataKey="inputSize"
                  name="Input size"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
                />
                <YAxis
                  type="number"
                  dataKey="medianMs"
                  name="Median (ms)"
                  tickFormatter={(v: number) => `${v.toFixed(1)}ms`}
                  tickLine={false}
                  axisLine={false}
                  width={54}
                  tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
                />
                <ZAxis range={[60, 120]} />
                <RechartsTooltip cursor={{ strokeDasharray: '3 3' }} content={<ScatterTooltip />} />
                <Scatter
                  data={[...runs]}
                  fill="var(--interactive-outline)"
                  isAnimationActive={false}
                />
              </ScatterChart>
            </ResponsiveContainer>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/* =========================================================================
   5. Linear Performance Budget Indicator (No circular gauges)
   ========================================================================= */
export interface BudgetMeterProps {
  readonly label: string;
  readonly usedDisplay: string;
  readonly limitDisplay: string;
  readonly remainingDisplay: string;
  readonly ratio: number;
  readonly tone: 'success' | 'warning' | 'danger' | 'neutral';
  readonly badgeText: string;
}

export function BudgetMeter({
  label,
  usedDisplay,
  limitDisplay,
  remainingDisplay,
  ratio,
  tone,
  badgeText,
}: BudgetMeterProps) {
  const clampedPct = Math.max(0, Math.min(100, ratio * 100));
  const fillClass =
    tone === 'success'
      ? 'bg-[var(--success-foreground)]'
      : tone === 'warning'
        ? 'bg-[var(--warning-foreground)]'
        : tone === 'danger'
          ? 'bg-[var(--danger-foreground)]'
          : 'bg-[var(--border-strong)]';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-[var(--foreground)]">{label}</span>
        <Badge size="compact" tone={tone} className="whitespace-nowrap">
          {badgeText}
        </Badge>
      </div>
      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/4 w-px bg-[var(--border-strong)]/40"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-[var(--border-strong)]/40"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-3/4 w-px bg-[var(--border-strong)]/40"
        />
        <div
          className={cn('relative z-10 h-full rounded-full transition-all', fillClass)}
          style={{ width: `${clampedPct}%` }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--foreground-muted)]">
        <span className="font-mono tabular-nums">
          {usedDisplay} used · {limitDisplay} limit
        </span>
        <span className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
          {remainingDisplay}
        </span>
      </div>
    </div>
  );
}
