import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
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

  const demandSeries = useMemo(() => {
    const dur = Math.max(0, result.durationSec);
    const steps = 6;
    if (dur === 0) {
      return [
        {
          label: '0s',
          demand: result.incomingOpsPerSec,
          capacity: result.totalCapacityPerSec,
        },
      ];
    }
    return Array.from({ length: steps + 1 }, (_, i) => {
      const t = (dur * i) / steps;
      return {
        label: `${Math.round(t)}s`,
        demand: result.incomingOpsPerSec,
        capacity: result.totalCapacityPerSec,
      };
    });
  }, [result.durationSec, result.incomingOpsPerSec, result.totalCapacityPerSec]);

  const additionalWorkers =
    result.minWorkersToMatch !== null ? Math.max(0, result.minWorkersToMatch - result.workers) : null;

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
          description={`Queue grows ${result.queueGrowthPerSec.toLocaleString()} ops/s and cannot drain while processing capacity is zero.`}
        />
      ) : result.capacityExceeded && additionalWorkers !== null && additionalWorkers > 0 ? (
        <Alert
          tone="warning"
          title="Additional capacity required"
          description={`Add at least ${additionalWorkers.toLocaleString()} more worker${additionalWorkers === 1 ? '' : 's'} (total ${result.minWorkersToMatch?.toLocaleString()}+) to match ${result.incomingOpsPerSec.toLocaleString()} ops/s without accumulating a backlog under constant-rate model assumptions.`}
        />
      ) : null}

      {/* Two responsive time-series Recharts visualizations (no bar/pie/donut/radial charts) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-0">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
            <h3 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
              Demand vs. processing capacity
            </h3>
            <Badge tone="neutral" size="sm" className="shrink-0 font-mono whitespace-nowrap">
              ops/s
            </Badge>
          </div>
          <div className="px-2 pt-4 pb-3 sm:px-5 sm:pb-4">
            <div
              className="h-56 w-full min-w-0"
              role="img"
              aria-label={`Demand versus processing capacity over ${result.durationSec}s: incoming demand ${result.incomingOpsPerSec} ops/s versus capacity ${result.totalCapacityPerSec} ops/s.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={demandSeries} margin={{ top: 10, right: 12, left: 4, bottom: 2 }}>
                  <defs>
                    <linearGradient id="synclabDemandFill" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="5%"
                        stopColor={
                          result.capacityExceeded ? 'var(--warning)' : 'var(--interactive-outline)'
                        }
                        stopOpacity={0.34}
                      />
                      <stop
                        offset="95%"
                        stopColor={
                          result.capacityExceeded ? 'var(--warning)' : 'var(--interactive-outline)'
                        }
                        stopOpacity={0.03}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.55} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: 'var(--foreground-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickMargin={8}
                  />
                  <YAxis
                    domain={[
                      0,
                      Math.max(
                        100,
                        Math.ceil(
                          Math.max(result.incomingOpsPerSec, result.totalCapacityPerSec) * 1.15,
                        ),
                      ),
                    ]}
                    tick={{ fill: 'var(--foreground-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                    tickFormatter={(v: number) =>
                      v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : String(v)
                    }
                  />
                  <RechartsTooltip
                    cursor={false}
                    content={({ active, payload }) => {
                      const entry = payload?.[0]?.payload as
                        | { label: string; demand: number; capacity: number }
                        | undefined;
                      if (!active || !entry) return null;
                      return (
                        <div className="min-w-[180px] space-y-1 rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--popover)] px-3 py-2 text-xs shadow-[var(--shadow-popover)]">
                          <p className="font-semibold text-[var(--foreground)]">t = {entry.label}</p>
                          <div className="flex items-center justify-between gap-4 border-t border-[var(--border)] pt-1">
                            <span className="inline-flex items-center gap-1.5 text-[var(--foreground-muted)]">
                              <span
                                className="size-2 rounded-full"
                                style={{
                                  backgroundColor: result.capacityExceeded
                                    ? 'var(--warning)'
                                    : 'var(--interactive-outline)',
                                }}
                                aria-hidden
                              />
                              Incoming
                            </span>
                            <span className="font-mono font-semibold tabular-nums">
                              {entry.demand.toLocaleString()} ops/s
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="inline-flex items-center gap-1.5 text-[var(--foreground-muted)]">
                              <span
                                className="size-2 rounded-full bg-[var(--success)]"
                                aria-hidden
                              />
                              Capacity
                            </span>
                            <span className="font-mono font-semibold tabular-nums">
                              {entry.capacity.toLocaleString()} ops/s
                            </span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="linear"
                    dataKey="demand"
                    stroke={
                      result.capacityExceeded ? 'var(--warning)' : 'var(--interactive-outline)'
                    }
                    strokeWidth={2}
                    fill="url(#synclabDemandFill)"
                    isAnimationActive={false}
                  />
                  <Line
                    type="linear"
                    dataKey="capacity"
                    stroke="var(--success)"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    dot={false}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 pt-2 text-xs text-[var(--foreground-muted)]">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="size-2 rounded-full"
                  style={{
                    backgroundColor: result.capacityExceeded
                      ? 'var(--warning)'
                      : 'var(--interactive-outline)',
                  }}
                />
                Incoming workload
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="h-0.5 w-3 bg-[var(--success)]" />
                Processing capacity
              </span>
            </div>
          </div>
        </Card>

        <Card className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-0">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
            <h3 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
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
          <div className="px-2 pt-4 pb-3 sm:px-5 sm:pb-4">
            <div
              className="h-56 w-full min-w-0"
              role="img"
              aria-label={`Area chart showing queue backlog peaking at ${result.accumulatedBacklog.toLocaleString()} operations at ${result.durationSec}s.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={backlogSeries} margin={{ top: 10, right: 12, left: 4, bottom: 2 }}>
                  <defs>
                    <linearGradient id="synclabBacklogFill" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="5%"
                        stopColor={
                          result.accumulatedBacklog > 0 ? 'var(--warning)' : 'var(--success)'
                        }
                        stopOpacity={0.34}
                      />
                      <stop
                        offset="95%"
                        stopColor={
                          result.accumulatedBacklog > 0 ? 'var(--warning)' : 'var(--success)'
                        }
                        stopOpacity={0.03}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.55} />
                  <XAxis
                    dataKey="label"
                    minTickGap={22}
                    tick={{ fill: 'var(--foreground-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickMargin={8}
                  />
                  <YAxis
                    tick={{ fill: 'var(--foreground-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                    tickFormatter={(v: number) =>
                      v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : String(v)
                    }
                  />
                  <RechartsTooltip
                    cursor={false}
                    content={({ active, payload }) => {
                      const entry = payload?.[0]?.payload as
                        | { label: string; backlog: number; phase: string }
                        | undefined;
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
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 pt-2 text-xs text-[var(--foreground-muted)]">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="size-2 rounded-full"
                  style={{
                    backgroundColor:
                      result.accumulatedBacklog > 0 ? 'var(--warning)' : 'var(--success)',
                  }}
                />
                Estimated pending queue
              </span>
              {result.durationSec > 0 && result.accumulatedBacklog > 0 ? (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="h-0.5 w-3 bg-[var(--foreground-muted)]" />
                  Arrivals stop ({Math.round(result.durationSec)}s)
                </span>
              ) : null}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
