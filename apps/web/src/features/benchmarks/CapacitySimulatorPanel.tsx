import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Alert,
  Badge,
  Button,
  Card,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Progress,
  Select,
  Slider,
} from '@synclab/ui';
import {
  CAPACITY_PRESETS,
  buildBacklogSeries,
  type CapacityPreset,
  type CapacityValidationErrors,
  type ExtendedCapacityResult,
} from './capacity-model';

export interface CapacitySimulatorPanelProps {
  readonly incomingText: string;
  readonly workersText: string;
  readonly perWorkerText: string;
  readonly durationText: string;
  readonly onIncomingChange: (value: string) => void;
  readonly onWorkersChange: (value: string) => void;
  readonly onPerWorkerChange: (value: string) => void;
  readonly onDurationChange: (value: string) => void;
  readonly onReset: () => void;
  readonly onApplyPreset: (preset: CapacityPreset) => void;
  readonly result: ExtendedCapacityResult;
  readonly errors: CapacityValidationErrors;
}

const PRESET_OPTIONS = [
  ...CAPACITY_PRESETS.map((p) => ({ value: p.id, label: p.label })),
  { value: 'custom', label: 'Custom workload' },
];

export function CapacitySimulatorPanel({
  incomingText,
  workersText,
  perWorkerText,
  durationText,
  onIncomingChange,
  onWorkersChange,
  onPerWorkerChange,
  onDurationChange,
  onReset,
  onApplyPreset,
  result,
  errors,
}: CapacitySimulatorPanelProps) {
  const activePresetId = useMemo(() => {
    const match = CAPACITY_PRESETS.find(
      (p) =>
        p.incomingOpsPerSec === result.incomingOpsPerSec &&
        p.workers === result.workers &&
        p.workerCapacityPerSec === result.workerCapacityPerSec &&
        p.durationSec === result.durationSec,
    );
    return match?.id ?? 'custom';
  }, [result]);

  const throughputBars = useMemo(
    () => [
      {
        metric: 'Demand',
        fullLabel: 'Incoming demand',
        opsPerSec: result.incomingOpsPerSec,
        color: result.capacityExceeded ? 'var(--warning)' : 'var(--interactive-outline)',
      },
      {
        metric: 'Capacity',
        fullLabel: 'Processing capacity',
        opsPerSec: result.totalCapacityPerSec,
        color: 'var(--success)',
      },
      {
        metric: 'Throughput',
        fullLabel: 'Achieved throughput',
        opsPerSec: result.achievedThroughputPerSec,
        color: 'var(--interactive-outline)',
      },
    ],
    [
      result.incomingOpsPerSec,
      result.totalCapacityPerSec,
      result.achievedThroughputPerSec,
      result.capacityExceeded,
    ],
  );

  const backlogSeries = useMemo(() => buildBacklogSeries(result), [result]);

  const utilizationLabel =
    result.state === 'unavailable'
      ? 'Unavailable'
      : result.state === 'exceeded'
        ? 'Exceeded'
        : result.state === 'full'
          ? 'Full'
          : 'Spare';

  const utilizationTone =
    result.state === 'unavailable' || result.state === 'exceeded'
      ? 'warning'
      : result.state === 'full'
        ? 'info'
        : 'success';

  return (
    <div className="space-y-4">
      {/* Configuration card */}
      <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
        <div className="flex flex-col gap-2.5 border-b border-[var(--border)] pb-3.5 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
            Workload Capacity Simulator
          </h2>
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:shrink-0">
            <div className="min-w-0 flex-1 sm:w-48 sm:flex-none">
              <Select
                aria-label="Workload preset"
                value={activePresetId}
                options={PRESET_OPTIONS}
                onValueChange={(id) => {
                  const preset = CAPACITY_PRESETS.find((p) => p.id === id);
                  if (preset) onApplyPreset(preset);
                }}
              />
            </div>
            <Button variant="outline" size="sm" onClick={onReset} className="h-9 shrink-0 gap-1.5">
              <Icon name="recovery" size={14} />
              <span>Reset</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-4 lg:gap-4">
          <FormField>
            <FieldLabel htmlFor="cap-incoming" className="truncate whitespace-nowrap">
              Incoming (ops/s)
            </FieldLabel>
            <Input
              id="cap-incoming"
              type="number"
              min={0}
              max={100000}
              value={incomingText}
              onChange={(e) => onIncomingChange(e.target.value)}
            />
            <Slider
              aria-label="Incoming operations per second slider"
              min={0}
              max={2000}
              step={25}
              value={[Math.min(2000, Math.max(0, result.incomingOpsPerSec))]}
              onValueChange={(vals) => {
                const v = vals[0];
                if (v !== undefined) onIncomingChange(String(v));
              }}
            />
            {errors.incoming ? <FieldError>{errors.incoming}</FieldError> : null}
          </FormField>

          <FormField>
            <FieldLabel htmlFor="cap-workers" className="truncate whitespace-nowrap">
              Workers
            </FieldLabel>
            <Input
              id="cap-workers"
              type="number"
              min={0}
              max={1000}
              step={1}
              value={workersText}
              onChange={(e) => onWorkersChange(e.target.value)}
            />
            <Slider
              aria-label="Concurrent workers slider"
              min={0}
              max={24}
              step={1}
              value={[Math.min(24, Math.max(0, result.workers))]}
              onValueChange={(vals) => {
                const v = vals[0];
                if (v !== undefined) onWorkersChange(String(v));
              }}
            />
            {errors.workers ? <FieldError>{errors.workers}</FieldError> : null}
          </FormField>

          <FormField>
            <FieldLabel htmlFor="cap-per-worker" className="truncate whitespace-nowrap">
              Per worker (ops/s)
            </FieldLabel>
            <Input
              id="cap-per-worker"
              type="number"
              min={0}
              max={100000}
              value={perWorkerText}
              onChange={(e) => onPerWorkerChange(e.target.value)}
            />
            <Slider
              aria-label="Capacity per worker slider"
              min={0}
              max={500}
              step={10}
              value={[Math.min(500, Math.max(0, result.workerCapacityPerSec))]}
              onValueChange={(vals) => {
                const v = vals[0];
                if (v !== undefined) onPerWorkerChange(String(v));
              }}
            />
            {errors.perWorker ? <FieldError>{errors.perWorker}</FieldError> : null}
          </FormField>

          <FormField>
            <FieldLabel htmlFor="cap-duration" className="truncate whitespace-nowrap">
              Duration (s)
            </FieldLabel>
            <Input
              id="cap-duration"
              type="number"
              min={0}
              max={3600}
              value={durationText}
              onChange={(e) => onDurationChange(e.target.value)}
            />
            <Slider
              aria-label="Workload duration slider"
              min={0}
              max={120}
              step={5}
              value={[Math.min(120, Math.max(0, result.durationSec))]}
              onValueChange={(vals) => {
                const v = vals[0];
                if (v !== undefined) onDurationChange(String(v));
              }}
            />
            {errors.duration ? <FieldError>{errors.duration}</FieldError> : null}
          </FormField>
        </div>

        {/* Utilization progress bar (capped at 100%; demand ratio labeled separately) */}
        <div className="space-y-2 border-t border-[var(--border)] pt-4">
          <div className="flex flex-col gap-1.5 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-nowrap items-center justify-between gap-2 sm:justify-start">
              <span className="truncate font-medium text-[var(--foreground)]">
                Worker utilization
              </span>
              <Badge tone={utilizationTone} size="sm" className="shrink-0 whitespace-nowrap">
                {utilizationLabel}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
              <span>
                utilization:{' '}
                <strong className="text-[var(--foreground)]">
                  {result.utilizationPct === null ? '—' : `${result.utilizationPct.toFixed(1)}%`}
                </strong>
              </span>
              {result.demandToCapacityRatio !== null ? (
                <span>
                  demand/cap:{' '}
                  <strong className="text-[var(--foreground)]">
                    {(result.demandToCapacityRatio * 100).toFixed(0)}%
                  </strong>
                </span>
              ) : null}
              {result.spareCapacityPerSec > 0 ? (
                <span>
                  spare:{' '}
                  <strong className="text-[var(--foreground)]">
                    {result.spareCapacityPerSec.toLocaleString()} ops/s
                  </strong>
                </span>
              ) : null}
            </div>
          </div>
          <Progress label="Worker utilization" value={result.utilizationPct ?? 0} />
        </div>
      </Card>

      {/* 4 Primary KPI cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="flex min-w-0 flex-col justify-between gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Processing capacity</span>
          <p className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {result.totalCapacityPerSec.toLocaleString()}
          </p>
          <span className="text-[11px] text-[var(--foreground-muted)]">operations/sec</span>
        </Card>

        <Card className="flex min-w-0 flex-col justify-between gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Achieved throughput</span>
          <p className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {result.achievedThroughputPerSec.toLocaleString()}
          </p>
          <span className="text-[11px] text-[var(--foreground-muted)]">operations/sec</span>
        </Card>

        <Card className="flex min-w-0 flex-col justify-between gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Accumulated backlog</span>
          <p className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {result.accumulatedBacklog.toLocaleString()}
          </p>
          <span className="text-[11px] text-[var(--foreground-muted)]">
            {result.totalIncomingOps.toLocaleString()} total arriving
          </span>
        </Card>

        <Card className="flex min-w-0 flex-col justify-between gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Queue drain time</span>
          <p className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {result.drainTimeSec === null ? 'Unbounded' : `${result.drainTimeSec.toFixed(1)}s`}
          </p>
          <span className="text-[11px] text-[var(--foreground-muted)]">
            {result.drainTimeSec === null ? 'zero processing capacity' : 'after arrivals stop'}
          </span>
        </Card>
      </div>

      {/* Actionable model recommendation */}
      {result.state === 'unavailable' ? (
        <Alert
          tone="danger"
          title="Processing unavailable"
          description={`Queue grows ${result.queueGrowthPerSec.toLocaleString()} ops/s and cannot drain.`}
        />
      ) : result.capacityExceeded ? (
        <Alert
          tone="warning"
          title="Capacity exceeded"
          description={`+${result.queueGrowthPerSec.toLocaleString()} ops/s backlog.${
            result.minWorkersToMatch !== null
              ? ` Need ${result.minWorkersToMatch.toLocaleString()}+ workers to match demand.`
              : ''
          }`}
        />
      ) : null}

      {/* Two responsive Recharts visualizations */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[var(--foreground)]">Workload throughput</h3>
            <Badge tone="neutral" size="sm" className="shrink-0 font-mono whitespace-nowrap">
              ops/s
            </Badge>
          </div>
          <div
            className="h-56 w-full min-w-0 [&_svg]:outline-none [&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none [&_.recharts-layer]:outline-none [&_.recharts-bar-rectangle]:outline-none"
            role="img"
            aria-label={`Bar chart comparing incoming demand (${result.incomingOpsPerSec} ops/s), processing capacity (${result.totalCapacityPerSec} ops/s), and achieved throughput (${result.achievedThroughputPerSec} ops/s).`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={throughputBars}
                margin={{ top: 10, right: 8, left: 0, bottom: 2 }}
                barCategoryGap="24%"
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="metric"
                  interval={0}
                  tick={{ fill: 'var(--foreground-muted)', fontSize: 11 }}
                  axisLine={{ stroke: 'var(--border)' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: 'var(--foreground-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : String(v)
                  }
                />
                <RechartsTooltip
                  cursor={false}
                  content={({ active, payload }) => {
                    const entry = payload?.[0]?.payload as
                      { fullLabel: string; opsPerSec: number; color: string } | undefined;
                    if (!active || !entry) return null;
                    return (
                      <div className="rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--popover)] px-3 py-2 text-xs shadow-[var(--shadow-popover)]">
                        <p className="flex items-center gap-1.5 font-medium text-[var(--foreground)]">
                          <span
                            className="size-2 rounded-full"
                            style={{ backgroundColor: entry.color }}
                            aria-hidden
                          />
                          {entry.fullLabel}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
                          {entry.opsPerSec.toLocaleString()} ops/s
                        </p>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="opsPerSec"
                  maxBarSize={56}
                  radius={[10, 10, 2, 2]}
                  isAnimationActive={false}
                  activeBar={{ fillOpacity: 0.88, stroke: 'none' }}
                >
                  {throughputBars.map((entry) => (
                    <Cell key={entry.metric} fill={entry.color} stroke="none" />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[var(--foreground)]">
              Queue backlog &amp; drain
            </h3>
            <Badge tone="neutral" size="sm" className="shrink-0 font-mono whitespace-nowrap">
              {result.accumulatedBacklog > 0
                ? result.drainTimeSec === null
                  ? 'No recovery'
                  : `Peak ${result.accumulatedBacklog.toLocaleString()}`
                : 'Zero backlog'}
            </Badge>
          </div>
          <div
            className="h-56 w-full min-w-0 [&_svg]:outline-none [&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none"
            role="img"
            aria-label={`Area chart showing queue backlog peaking at ${result.accumulatedBacklog.toLocaleString()} operations at ${result.durationSec}s.`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={backlogSeries} margin={{ top: 10, right: 8, left: 0, bottom: 2 }}>
                <defs>
                  <linearGradient id="synclabBacklogFill" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor={
                        result.accumulatedBacklog > 0 ? 'var(--warning)' : 'var(--success)'
                      }
                      stopOpacity={0.28}
                    />
                    <stop
                      offset="95%"
                      stopColor={
                        result.accumulatedBacklog > 0 ? 'var(--warning)' : 'var(--success)'
                      }
                      stopOpacity={0.01}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  minTickGap={22}
                  tick={{ fill: 'var(--foreground-muted)', fontSize: 11 }}
                  axisLine={{ stroke: 'var(--border)' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: 'var(--foreground-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : String(v)
                  }
                />
                <RechartsTooltip
                  cursor={{ stroke: 'var(--border)', strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    const entry = payload?.[0]?.payload as
                      { label: string; backlog: number; phase: string } | undefined;
                    if (!active || !entry) return null;
                    return (
                      <div className="rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--popover)] px-3 py-2 text-xs shadow-[var(--shadow-popover)]">
                        <p className="font-medium text-[var(--foreground)]">
                          {entry.label} · {entry.phase === 'drain' ? 'Drain' : 'Workload'}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
                          {entry.backlog.toLocaleString()} ops
                        </p>
                      </div>
                    );
                  }}
                />
                {result.durationSec > 0 && result.accumulatedBacklog > 0 ? (
                  <ReferenceLine
                    x={`${Math.round(result.durationSec)}s`}
                    stroke="var(--foreground-muted)"
                    strokeDasharray="4 4"
                  />
                ) : null}
                <Area
                  type="linear"
                  dataKey="backlog"
                  stroke={result.accumulatedBacklog > 0 ? 'var(--warning)' : 'var(--success)'}
                  strokeWidth={2}
                  fill="url(#synclabBacklogFill)"
                  activeDot={{ r: 4, strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  );
}
