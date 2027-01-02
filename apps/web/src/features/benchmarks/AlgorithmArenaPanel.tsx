import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ALGORITHM_ARENA_CATALOG,
  computeDistributionSummary,
  executeArenaAlgorithm,
  type ArenaAlgorithmId,
  type ArenaAssertion,
  type ArenaExecutionResult,
  type ArenaThroughputUnit,
  type ArenaVerificationStatus,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  CopyableValue,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Progress,
  Select,
  SystemStateIllustration,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Timestamp,
  useCopyToClipboard,
  useToast,
} from '@synclab/ui';
import { ExpandableTable } from '../local-storage/ExpandableTable';

export interface ArenaTimelineEvent {
  readonly phase: string;
  readonly detail: string;
  readonly at: string;
}

export interface PersistedArenaRun {
  readonly runId: string;
  readonly algorithmId: ArenaAlgorithmId;
  readonly algorithmName: string;
  readonly algorithmVersion?: string;
  readonly inputSize: number;
  readonly seed: number;
  readonly samples: number;
  readonly warmup: number;
  readonly executionsPerBatch?: number;
  readonly measurementMethod?: 'single_invocation' | 'batched_invocation';
  readonly belowTimerResolution?: boolean;
  readonly durationMs: number;
  readonly totalDurationMs?: number;
  readonly medianMs: number;
  readonly minMs: number;
  readonly maxMs: number;
  readonly meanMs: number;
  readonly stdDevMs?: number | null;
  readonly p95Ms?: number | null;
  readonly opsPerSec: number | null;
  readonly throughputUnit?: ArenaThroughputUnit;
  readonly sampleDurationsMs: readonly number[];
  readonly inputFingerprint?: string;
  readonly rootDigest?: string | null;
  readonly outputSummary?: string;
  readonly assertions?: readonly ArenaAssertion[];
  readonly verificationStatus?: ArenaVerificationStatus;
  readonly correctnessPassed: boolean;
  readonly verificationSummary: string;
  readonly timeline?: readonly ArenaTimelineEvent[];
  readonly sourcePath?: string;
  readonly executedAt: string;
  readonly source: 'browser_microbenchmark';
}

export interface AlgorithmArenaPanelProps {
  readonly selectedAlgo: ArenaAlgorithmId;
  readonly onSelectedAlgoChange: (algo: ArenaAlgorithmId) => void;
  readonly history: readonly PersistedArenaRun[];
  readonly onRunComplete: (run: PersistedArenaRun) => void;
  readonly onClearHistory: () => void;
}

type ArenaLifecycle =
  | 'idle'
  | 'preparing'
  | 'warming_up'
  | 'measuring'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled';

type BatchMode = 'auto' | 'single';

const ALGO_OPTIONS = ALGORITHM_ARENA_CATALOG.map((algo) => ({
  value: algo.id,
  label: algo.name,
}));

const BATCH_MODE_OPTIONS = [
  { value: 'auto', label: 'Auto batch (for <0.5ms ops)' },
  { value: 'single', label: 'Single invocation (1×)' },
];

const QUICK_SIZES = [10, 100, 250, 500] as const;

let runSequence = 0;

function createRunId(): string {
  runSequence += 1;
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `arena-${globalThis.crypto.randomUUID()}`;
  }
  return `arena-${Date.now()}-${runSequence}`;
}

function sortedPercentile(values: readonly number[], q: number): number | null {
  if (values.length < 20) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = (sorted.length - 1) * q;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const lv = sorted[lo] ?? 0;
  const hv = sorted[hi] ?? lv;
  return lv + (hv - lv) * (idx - lo);
}

function chooseBatchSize(probeMs: number, isAsyncMerkle: boolean): number {
  if (probeMs >= 0.5) return 1;
  if (isAsyncMerkle) return 5;
  if (probeMs >= 0.1) return 10;
  if (probeMs >= 0.02) return 25;
  return 50;
}

function getRunStatus(run: PersistedArenaRun): ArenaVerificationStatus {
  if (run.verificationStatus) return run.verificationStatus;
  if (!run.correctnessPassed) return 'failed';
  if (run.belowTimerResolution) return 'inconclusive';
  return 'passed';
}

function statusBadgeMeta(status: ArenaVerificationStatus): {
  readonly tone: 'success' | 'danger' | 'warning';
  readonly label: string;
} {
  if (status === 'passed') return { tone: 'success', label: 'Passed' };
  if (status === 'failed') return { tone: 'danger', label: 'Failed' };
  return { tone: 'warning', label: 'Inconclusive' };
}

function formatDuration(ms: number): string {
  if (ms === 0) return '<0.01 ms';
  if (ms < 0.01) return `${ms.toFixed(4)} ms`;
  if (ms < 10) return `${ms.toFixed(3)} ms`;
  return `${ms.toFixed(2)} ms`;
}

function truncateSha(hash: string): string {
  return hash.length > 16 ? `${hash.slice(0, 8)}…${hash.slice(-4)}` : hash;
}

export function AlgorithmArenaPanel({
  selectedAlgo,
  onSelectedAlgoChange,
  history,
  onRunComplete,
  onClearHistory,
}: AlgorithmArenaPanelProps) {
  const { copy } = useCopyToClipboard();
  const { notify } = useToast();

  const [inputSizeText, setInputSizeText] = useState('100');
  const [seedText, setSeedText] = useState('20263001');
  const [warmupText, setWarmupText] = useState('2');
  const [samplesText, setSamplesText] = useState('5');
  const [batchMode, setBatchMode] = useState<BatchMode>('auto');
  const [lifecycle, setLifecycle] = useState<ArenaLifecycle>('idle');
  const [progressPct, setProgressPct] = useState(0);
  const [phaseLabel, setPhaseLabel] = useState('Idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestRun, setLatestRun] = useState<PersistedArenaRun | null>(history[0] ?? null);
  const [inspectedRun, setInspectedRun] = useState<PersistedArenaRun | null>(null);
  const [timelineOpen, setTimelineOpen] = useState(false);

  const cancelRef = useRef(false);
  const activeRunTokenRef = useRef(0);

  const meta =
    ALGORITHM_ARENA_CATALOG.find((a) => a.id === selectedAlgo) ?? ALGORITHM_ARENA_CATALOG[0];

  const running =
    lifecycle === 'preparing' ||
    lifecycle === 'warming_up' ||
    lifecycle === 'measuring' ||
    lifecycle === 'verifying';

  const handleResetConfig = () => {
    setInputSizeText('100');
    setSeedText('20263001');
    setWarmupText('2');
    setSamplesText('5');
    setBatchMode('auto');
    setErrorMsg(null);
  };

  const handleRun = async () => {
    if (running || !meta) return;

    const runToken = activeRunTokenRef.current + 1;
    activeRunTokenRef.current = runToken;
    const isStale = () => activeRunTokenRef.current !== runToken;

    const snapshotAlgo = selectedAlgo;
    const snapshotMeta = meta;
    const size = Math.max(
      10,
      Math.min(snapshotMeta.maxSafeInputSize, Number.parseInt(inputSizeText, 10) || 100),
    );
    const seed = Number.parseInt(seedText, 10) || 20263001;
    const warmup = Math.max(0, Math.min(10, Number.parseInt(warmupText, 10) || 0));
    const samples = Math.max(1, Math.min(50, Number.parseInt(samplesText, 10) || 1));

    const timeline: ArenaTimelineEvent[] = [];
    const pushEvent = (phase: string, detail: string) => {
      timeline.push({ phase, detail, at: new Date().toISOString() });
    };

    cancelRef.current = false;
    setErrorMsg(null);
    setProgressPct(0);
    setLifecycle('preparing');
    setPhaseLabel('Preparing deterministic input…');

    try {
      // Untimed probe selects safe batching for sub-resolution fast algorithms without affecting stats.
      let executionsPerBatch = 1;
      if (batchMode === 'auto') {
        const probe = await executeArenaAlgorithm(snapshotAlgo, size, seed, {
          executionsPerBatch: 1,
        });
        if (isStale() || cancelRef.current) {
          if (!isStale()) {
            setLifecycle('cancelled');
            setPhaseLabel('Cancelled');
          }
          return;
        }
        executionsPerBatch = chooseBatchSize(
          probe.durationMs,
          snapshotAlgo === 'merkle_tree_build',
        );
        pushEvent(
          'Input prepared',
          `n=${size}, seed=${seed}, batch=${executionsPerBatch}× (${probe.durationMs < 0.5 ? 'auto-batched for timer resolution' : 'single invocation'})`,
        );
      } else {
        pushEvent('Input prepared', `n=${size}, seed=${seed}, single invocation (1×)`);
      }

      const totalSteps = warmup + samples;
      let done = 0;

      if (warmup > 0) {
        setLifecycle('warming_up');
        setPhaseLabel(`Warming up (0/${warmup})`);
        for (let w = 0; w < warmup; w += 1) {
          if (isStale() || cancelRef.current) {
            if (!isStale()) {
              setLifecycle('cancelled');
              setPhaseLabel('Cancelled');
            }
            return;
          }
          await executeArenaAlgorithm(snapshotAlgo, size, seed, { executionsPerBatch });
          done += 1;
          setProgressPct(Math.round((done / totalSteps) * 100));
          setPhaseLabel(`Warming up (${w + 1}/${warmup})`);
        }
        pushEvent(
          'Warm-up completed',
          `${warmup} iteration${warmup === 1 ? '' : 's'} executed and excluded from statistics.`,
        );
      }

      setLifecycle('measuring');
      const sampleDurations: number[] = [];
      let totalBatchDurationMs = 0;
      let totalInvocations = 0;
      let lastRes: ArenaExecutionResult | null = null;
      let allAssertionsPassed = true;
      let anyBelowResolution = false;

      for (let s = 0; s < samples; s += 1) {
        if (isStale() || cancelRef.current) {
          if (!isStale()) {
            setLifecycle('cancelled');
            setPhaseLabel('Cancelled');
          }
          return;
        }
        setPhaseLabel(`Measuring sample ${s + 1}/${samples}`);
        const res = await executeArenaAlgorithm(snapshotAlgo, size, seed, {
          executionsPerBatch,
        });
        sampleDurations.push(res.durationMs);
        totalBatchDurationMs += res.batchDurationMs;
        totalInvocations += res.executionsPerBatch;
        if (!res.correctnessPassed) allAssertionsPassed = false;
        if (res.belowTimerResolution) anyBelowResolution = true;
        lastRes = res;
        done += 1;
        setProgressPct(Math.round((done / totalSteps) * 100));
      }

      if (isStale() || !lastRes) return;
      pushEvent(
        'Measurement completed',
        `${samples} sample${samples === 1 ? '' : 's'} (${totalInvocations} total invocations, ${totalBatchDurationMs.toFixed(3)} ms raw).`,
      );

      setLifecycle('verifying');
      const stats = computeDistributionSummary(sampleDurations);
      const medianMs = stats.median ?? lastRes.durationMs;
      const meanMs = stats.mean ?? lastRes.durationMs;
      const minMs = stats.min ?? lastRes.durationMs;
      const maxMs = stats.max ?? lastRes.durationMs;
      const opsPerSec =
        totalBatchDurationMs > 0 ? totalInvocations / (totalBatchDurationMs / 1000) : null;

      const verificationStatus: ArenaVerificationStatus = !allAssertionsPassed
        ? 'failed'
        : anyBelowResolution && totalBatchDurationMs === 0
          ? 'inconclusive'
          : 'passed';

      pushEvent(
        'Verification completed',
        `${lastRes.assertions.filter((a) => a.passed).length}/${lastRes.assertions.length} assertions passed (${verificationStatus}).`,
      );

      const persisted: PersistedArenaRun = {
        runId: createRunId(),
        algorithmId: snapshotAlgo,
        algorithmName: snapshotMeta.name,
        algorithmVersion: snapshotMeta.version,
        inputSize: lastRes.inputSize,
        seed,
        samples,
        warmup,
        executionsPerBatch,
        measurementMethod: executionsPerBatch > 1 ? 'batched_invocation' : 'single_invocation',
        belowTimerResolution: anyBelowResolution,
        durationMs: lastRes.durationMs,
        totalDurationMs: totalBatchDurationMs,
        medianMs,
        minMs,
        maxMs,
        meanMs,
        stdDevMs: stats.stdDev,
        p95Ms: sortedPercentile(sampleDurations, 0.95),
        opsPerSec,
        throughputUnit: lastRes.throughputUnit,
        sampleDurationsMs: sampleDurations,
        inputFingerprint: lastRes.inputFingerprint,
        rootDigest: lastRes.rootDigest,
        outputSummary: lastRes.outputSummary,
        assertions: lastRes.assertions,
        verificationStatus,
        correctnessPassed: allAssertionsPassed,
        verificationSummary: lastRes.verificationSummary,
        timeline,
        sourcePath: snapshotMeta.sourcePath,
        executedAt: new Date().toISOString(),
        source: 'browser_microbenchmark',
      };

      setLatestRun(persisted);
      setLifecycle('completed');
      setPhaseLabel('Completed');
      onRunComplete(persisted);
    } catch (err) {
      if (isStale()) return;
      setErrorMsg(err instanceof Error ? err.message : 'Algorithm execution failed.');
      setLifecycle('failed');
      setPhaseLabel('Failed');
    }
  };

  const chartData = useMemo(() => {
    if (!latestRun) return [];
    return latestRun.sampleDurationsMs.map((ms, idx) => ({
      sample: `#${idx + 1}`,
      ms: Number(ms.toFixed(4)),
    }));
  }, [latestRun]);

  const handleCopyLatest = () => {
    if (!latestRun) return;
    void copy(JSON.stringify(latestRun, null, 2)).then((ok) => {
      if (ok) notify({ title: 'Latest run JSON copied', variant: 'success' });
    });
  };

  const handleExportJson = () => {
    if (history.length === 0) return;
    const blob = new Blob([JSON.stringify(history, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `synclab-arena-runs-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const latestStatus = latestRun ? getRunStatus(latestRun) : null;
  const latestBadge = latestStatus ? statusBadgeMeta(latestStatus) : null;
  const latestUnit = latestRun?.throughputUnit ?? 'ops/s';
  const parsedWarmup = Math.max(0, Math.min(10, Number.parseInt(warmupText, 10) || 0));
  const parsedSamples = Math.max(1, Math.min(50, Number.parseInt(samplesText, 10) || 1));

  return (
    <div className="space-y-4">
      <Card className="min-w-0 space-y-3.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
        <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-3.5 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField className="sm:col-span-2">
              <FieldLabel htmlFor="arena-algo">Algorithm</FieldLabel>
              <Select
                id="arena-algo"
                aria-label="Algorithm"
                value={selectedAlgo}
                disabled={running}
                options={ALGO_OPTIONS}
                onValueChange={(v) => onSelectedAlgoChange(v as ArenaAlgorithmId)}
              />
            </FormField>

            <FormField>
              <FieldLabel htmlFor="arena-size">
                Input size (max {meta?.maxSafeInputSize ?? 500})
              </FieldLabel>
              <Input
                id="arena-size"
                type="number"
                min={10}
                max={meta?.maxSafeInputSize ?? 500}
                disabled={running}
                value={inputSizeText}
                onChange={(e) => setInputSizeText(e.target.value)}
              />
            </FormField>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={running}
                  className="h-9 shrink-0 gap-1.5"
                  aria-label="Advanced arena settings"
                >
                  <Icon name="settings" size={14} />
                  <span className="hidden sm:inline">Config</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 space-y-3 p-3.5 text-xs">
                <p className="font-semibold text-[var(--foreground)]">Measurement harness</p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SIZES.filter((q) => q <= (meta?.maxSafeInputSize ?? 500)).map((q) => (
                    <Button
                      key={q}
                      type="button"
                      size="sm"
                      variant={inputSizeText === String(q) ? 'primary' : 'outline'}
                      className="h-6 min-h-0 px-2.5 text-[11px]"
                      onClick={() => setInputSizeText(String(q))}
                    >
                      n={q}
                    </Button>
                  ))}
                </div>
                <FormField>
                  <FieldLabel htmlFor="arena-seed">Seed</FieldLabel>
                  <Input
                    id="arena-seed"
                    type="number"
                    value={seedText}
                    onChange={(e) => setSeedText(e.target.value)}
                  />
                </FormField>
                <div className="grid grid-cols-2 gap-2.5">
                  <FormField>
                    <FieldLabel htmlFor="arena-warmup">Warm-up (0–10)</FieldLabel>
                    <Input
                      id="arena-warmup"
                      type="number"
                      min={0}
                      max={10}
                      value={warmupText}
                      onChange={(e) => setWarmupText(e.target.value)}
                    />
                  </FormField>
                  <FormField>
                    <FieldLabel htmlFor="arena-samples">Samples (1–50)</FieldLabel>
                    <Input
                      id="arena-samples"
                      type="number"
                      min={1}
                      max={50}
                      value={samplesText}
                      onChange={(e) => setSamplesText(e.target.value)}
                    />
                  </FormField>
                </div>
                <FormField>
                  <FieldLabel htmlFor="arena-batch-mode">Timer resolution mode</FieldLabel>
                  <Select
                    id="arena-batch-mode"
                    aria-label="Timer resolution mode"
                    value={batchMode}
                    options={BATCH_MODE_OPTIONS}
                    onValueChange={(v) => setBatchMode(v as BatchMode)}
                  />
                </FormField>
                <p className="text-[11px] text-[var(--foreground-muted)]">
                  Same seed across warm-up & all samples ({parsedWarmup + parsedSamples} timed
                  iterations + verification outside timer).
                </p>
              </PopoverContent>
            </Popover>

            {running ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="h-9 shrink-0 gap-1.5"
                onClick={() => {
                  cancelRef.current = true;
                }}
              >
                Cancel
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="sm"
                aria-label="Run algorithm benchmark"
                className="h-9 min-w-0 flex-1 justify-center whitespace-nowrap sm:flex-none"
                leadingIcon={<Icon name="play" size={14} className="shrink-0" />}
                onClick={() => void handleRun()}
              >
                <span className="sm:hidden">Run benchmark</span>
                <span className="hidden sm:inline">Run algorithm benchmark</span>
              </Button>
            )}

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="icon"
                  size="compact"
                  aria-label="Arena actions"
                  className="size-9 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0"
                >
                  <Icon name="more" size={15} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem disabled={running} onSelect={handleResetConfig}>
                  <Icon name="refresh" size={14} className="mr-2" />
                  Reset configuration
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!latestRun} onSelect={handleCopyLatest}>
                  <Icon name="copy" size={14} className="mr-2" />
                  Copy latest JSON
                </DropdownMenuItem>
                <DropdownMenuItem disabled={history.length === 0} onSelect={handleExportJson}>
                  <Icon name="download" size={14} className="mr-2" />
                  Export runs (JSON)
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={history.length === 0 || running}
                  onSelect={onClearHistory}
                >
                  <Icon name="delete" size={14} className="mr-2" />
                  Clear browser history
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex flex-col gap-2 text-xs text-[var(--foreground-muted)] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2">
            <span className="leading-snug">{meta?.description}</span>
            <span className="hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1">
              Complexity:{' '}
              <code className="font-mono text-[var(--foreground)]">{meta?.complexity}</code>
            </span>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Complexity and measurement details"
                  className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-subtle)] hover:bg-[var(--sidebar)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <Icon name="info" size={13} />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 space-y-2 p-3.5 text-xs">
                <p className="font-semibold text-[var(--foreground)]">Measurement boundary</p>
                <p className="text-[var(--foreground-muted)]">{meta?.complexityDetail}</p>
                <p className="font-mono text-[11px] text-[var(--foreground-subtle)]">
                  {meta?.sourcePath}
                </p>
                <p className="text-[11px] text-[var(--foreground-muted)]">
                  Client-reported browser measurement via{' '}
                  <code className="font-mono">performance.now()</code>. Input generation, warm-up,
                  and correctness assertions run outside the timed bracket.
                </p>
              </PopoverContent>
            </Popover>
          </div>
          <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
            Browser runner · seed {seedText || '20263001'}
          </Badge>
        </div>

        {running ? (
          <div className="space-y-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--foreground)]">{phaseLabel}</span>
              <span className="font-mono text-[var(--foreground-muted)] tabular-nums">
                {progressPct}%
              </span>
            </div>
            <Progress label="Algorithm benchmark progress" value={progressPct} />
          </div>
        ) : null}

        {lifecycle === 'cancelled' ? (
          <Alert
            tone="warning"
            title="Run cancelled"
            description="Benchmark execution was cancelled before completion. No partial result was recorded."
          />
        ) : null}

        {errorMsg ? (
          <Alert tone="danger" title="Arena execution error" description={errorMsg} />
        ) : null}
      </Card>

      {latestRun && latestBadge ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="grid grid-cols-2 gap-3 lg:col-span-1">
              <Card className="flex min-w-0 flex-col justify-between gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                <span className="text-xs text-[var(--foreground-muted)]">Median</span>
                <p className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
                  {formatDuration(latestRun.medianMs)}
                </p>
                <span className="font-mono text-[11px] text-[var(--foreground-muted)]">
                  min {formatDuration(latestRun.minMs)}
                </span>
              </Card>
              <Card className="flex min-w-0 flex-col justify-between gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                <span className="text-xs text-[var(--foreground-muted)]">Mean</span>
                <p className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
                  {formatDuration(latestRun.meanMs)}
                </p>
                <span className="font-mono text-[11px] text-[var(--foreground-muted)]">
                  max {formatDuration(latestRun.maxMs)}
                </span>
              </Card>
              <Card className="flex min-w-0 flex-col justify-between gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                <span className="text-xs text-[var(--foreground-muted)]">Throughput</span>
                <p className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
                  {latestRun.opsPerSec === null
                    ? '—'
                    : `${Math.round(latestRun.opsPerSec).toLocaleString()}`}
                </p>
                <span className="font-mono text-[11px] text-[var(--foreground-muted)]">
                  {latestRun.opsPerSec === null ? 'below timer floor' : latestUnit}
                </span>
              </Card>
              <Card className="flex min-w-0 flex-col justify-between gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                <span className="text-xs text-[var(--foreground-muted)]">Verification</span>
                <div>
                  <Badge tone={latestBadge.tone} className="shrink-0 whitespace-nowrap">
                    {latestBadge.label}
                  </Badge>
                </div>
                <span className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
                  n={latestRun.inputSize} · w={latestRun.warmup} ·{' '}
                  {latestRun.executionsPerBatch ?? 1}×
                </span>
              </Card>
            </div>

            <Card className="min-w-0 space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[var(--foreground)]">
                  Sample durations · {latestRun.algorithmName}
                </h3>
                <span className="font-mono text-[11px] text-[var(--foreground-muted)]">
                  warm-up excluded · {latestRun.samples} sample{latestRun.samples === 1 ? '' : 's'}
                </span>
              </div>
              <div className="h-44 w-full min-w-0 [&_svg]:outline-none [&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none [&_.recharts-layer]:outline-none [&_.recharts-bar-rectangle]:outline-none">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                    <XAxis
                      dataKey="sample"
                      tick={{ fill: 'var(--foreground-muted)', fontSize: 11 }}
                      axisLine={{ stroke: 'var(--border)' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: 'var(--foreground-muted)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={48}
                      unit="ms"
                    />
                    <ReferenceLine
                      y={Number(latestRun.medianMs.toFixed(4))}
                      stroke="var(--foreground-muted)"
                      strokeDasharray="4 4"
                    />
                    <RechartsTooltip
                      cursor={false}
                      content={({ active, payload }) => {
                        const entry = payload?.[0]?.payload as
                          { sample: string; ms: number } | undefined;
                        if (!active || !entry) return null;
                        return (
                          <div className="rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--popover)] px-3 py-2 text-xs shadow-[var(--shadow-popover)]">
                            <p className="font-medium text-[var(--foreground)]">
                              Sample {entry.sample}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-[var(--foreground)] tabular-nums">
                              {formatDuration(entry.ms)} / exec
                            </p>
                            <p className="mt-0.5 font-mono text-[10px] text-[var(--foreground-muted)]">
                              n={latestRun.inputSize} · batch={latestRun.executionsPerBatch ?? 1}×
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="ms"
                      fill="var(--interactive-outline)"
                      maxBarSize={40}
                      radius={[8, 8, 2, 2]}
                      activeBar={{ fillOpacity: 0.85, stroke: 'none' }}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {latestRun.timeline && latestRun.timeline.length > 0 ? (
            <Collapsible
              open={timelineOpen}
              onOpenChange={setTimelineOpen}
              className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]"
            >
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left text-xs font-medium text-[var(--foreground)] focus-visible:rounded-[var(--radius-card)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="terminal" size={14} className="text-[var(--foreground-muted)]" />
                    <span>Execution timeline</span>
                    <Badge tone="neutral" size="sm">
                      {latestRun.timeline.length} events
                    </Badge>
                  </span>
                  <Icon
                    name="chevronDown"
                    size={14}
                    className={
                      timelineOpen
                        ? 'rotate-180 text-[var(--foreground-muted)] transition-transform duration-[var(--duration-fast)]'
                        : 'text-[var(--foreground-muted)] transition-transform duration-[var(--duration-fast)]'
                    }
                  />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="border-t border-[var(--border)] px-4 py-3">
                <ol className="space-y-2 text-xs">
                  {latestRun.timeline.map((evt, idx) => (
                    <li key={`${evt.at}-${idx}`} className="flex flex-wrap items-baseline gap-2">
                      <span className="font-mono text-[11px] text-[var(--foreground-subtle)] tabular-nums">
                        {new Date(evt.at).toLocaleTimeString()}
                      </span>
                      <span className="font-medium text-[var(--foreground)]">{evt.phase}</span>
                      <span className="text-[var(--foreground-muted)]">{evt.detail}</span>
                    </li>
                  ))}
                </ol>
              </CollapsibleContent>
            </Collapsible>
          ) : null}
        </div>
      ) : null}

      <Card className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
        {history.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <SystemStateIllustration kind="empty-operations" size="sm" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--foreground)]">No arena runs yet</p>
              <p className="max-w-md text-xs text-[var(--foreground-muted)]">
                Select a curated <code className="font-mono">@synclab/algorithms</code> routine and
                click <strong className="text-[var(--foreground)]">Run algorithm benchmark</strong>{' '}
                to collect real monotonic timing samples.
              </p>
            </div>
          </div>
        ) : (
          <ExpandableTable
            title="Recent Algorithm Arena executions (Browser session)"
            description="Client-reported browser timings — click Details to inspect assertions, provenance, and raw samples."
          >
            <div className="scrollbar-premium overflow-x-auto">
              <Table className="min-w-[780px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-nowrap">Algorithm</TableHead>
                    <TableHead className="text-right whitespace-nowrap">Size</TableHead>
                    <TableHead className="text-right whitespace-nowrap">Samples</TableHead>
                    <TableHead className="text-right whitespace-nowrap">Median</TableHead>
                    <TableHead className="text-right whitespace-nowrap">Throughput</TableHead>
                    <TableHead className="whitespace-nowrap">Status</TableHead>
                    <TableHead className="whitespace-nowrap">Executed</TableHead>
                    <TableHead className="text-right whitespace-nowrap">Inspect</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.slice(0, 12).map((item) => {
                    const rowBadge = statusBadgeMeta(getRunStatus(item));
                    return (
                      <TableRow key={item.runId}>
                        <TableCell className="text-xs font-medium text-[var(--foreground)] whitespace-nowrap">
                          {item.algorithmName}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {item.inputSize}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {item.samples}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {formatDuration(item.medianMs)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {item.opsPerSec === null
                            ? '—'
                            : `${Math.round(item.opsPerSec).toLocaleString()} ${item.throughputUnit ?? 'ops/s'}`}
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          <Badge tone={rowBadge.tone} size="sm" className="shrink-0">
                            {rowBadge.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-[var(--foreground-muted)] whitespace-nowrap">
                          <Timestamp value={item.executedAt} mode="relative" />
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setInspectedRun(item)}
                            className="h-7 shrink-0 px-2.5 text-xs whitespace-nowrap [overflow-wrap:normal]"
                          >
                            Details
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </ExpandableTable>
        )}
      </Card>

      <Dialog
        open={inspectedRun !== null}
        onOpenChange={(open) => {
          if (!open) setInspectedRun(null);
        }}
      >
        <DialogContent title={inspectedRun?.algorithmName ?? 'Run details'}>
          {inspectedRun ? (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  tone={statusBadgeMeta(getRunStatus(inspectedRun)).tone}
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                >
                  {statusBadgeMeta(getRunStatus(inspectedRun)).label}
                </Badge>
                <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
                  {inspectedRun.measurementMethod === 'batched_invocation'
                    ? `Batched ${inspectedRun.executionsPerBatch ?? 1}×`
                    : 'Single invocation'}
                </Badge>
                <span className="font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
                  {inspectedRun.algorithmId} · seed {inspectedRun.seed}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-2.5">
                  <span className="text-[11px] text-[var(--foreground-muted)]">Median</span>
                  <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                    {formatDuration(inspectedRun.medianMs)}
                  </p>
                </div>
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-2.5">
                  <span className="text-[11px] text-[var(--foreground-muted)]">Std dev</span>
                  <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                    {typeof inspectedRun.stdDevMs === 'number'
                      ? formatDuration(inspectedRun.stdDevMs)
                      : '—'}
                  </p>
                </div>
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-2.5">
                  <span className="text-[11px] text-[var(--foreground-muted)]">Throughput</span>
                  <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                    {inspectedRun.opsPerSec === null
                      ? '—'
                      : `${Math.round(inspectedRun.opsPerSec).toLocaleString()} ${inspectedRun.throughputUnit ?? 'ops/s'}`}
                  </p>
                </div>
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-2.5">
                  <span className="text-[11px] text-[var(--foreground-muted)]">p95</span>
                  <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                    {typeof inspectedRun.p95Ms === 'number'
                      ? formatDuration(inspectedRun.p95Ms)
                      : 'n < 20'}
                  </p>
                </div>
              </div>

              {inspectedRun.inputFingerprint || inspectedRun.rootDigest ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {inspectedRun.inputFingerprint ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[var(--foreground-muted)]">Input</span>
                      <CopyableValue
                        label="Input fingerprint"
                        value={inspectedRun.inputFingerprint}
                        displayValue={truncateSha(inspectedRun.inputFingerprint)}
                        className="rounded-full"
                      />
                    </div>
                  ) : null}
                  {inspectedRun.rootDigest ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[var(--foreground-muted)]">Merkle root</span>
                      <CopyableValue
                        label="Merkle root SHA-256"
                        value={inspectedRun.rootDigest}
                        displayValue={truncateSha(inspectedRun.rootDigest)}
                        className="rounded-full"
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {inspectedRun.assertions && inspectedRun.assertions.length > 0 ? (
                <div className="space-y-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/50 p-3">
                  <p className="text-xs font-semibold text-[var(--foreground)]">
                    Correctness assertions
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    {inspectedRun.assertions.map((assertion) => (
                      <li key={assertion.id} className="flex items-start gap-2">
                        <Icon
                          name={assertion.passed ? 'check' : 'close'}
                          size={14}
                          className={
                            assertion.passed
                              ? 'mt-0.5 shrink-0 text-[var(--success-foreground)]'
                              : 'mt-0.5 shrink-0 text-[var(--danger-foreground)]'
                          }
                        />
                        <div className="min-w-0">
                          <span className="font-medium text-[var(--foreground)]">
                            {assertion.label}:
                          </span>{' '}
                          <span className="text-[var(--foreground-muted)]">{assertion.detail}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <CodeBlock
                title="Run evidence JSON"
                code={JSON.stringify(
                  {
                    ...inspectedRun,
                    durationMs: Number(inspectedRun.durationMs.toFixed(4)),
                    medianMs: Number(inspectedRun.medianMs.toFixed(4)),
                    meanMs: Number(inspectedRun.meanMs.toFixed(4)),
                    minMs: Number(inspectedRun.minMs.toFixed(4)),
                    maxMs: Number(inspectedRun.maxMs.toFixed(4)),
                    opsPerSec:
                      inspectedRun.opsPerSec === null
                        ? null
                        : Number(inspectedRun.opsPerSec.toFixed(1)),
                    sampleDurationsMs: inspectedRun.sampleDurationsMs.map((v) =>
                      Number(v.toFixed(4)),
                    ),
                  },
                  null,
                  2,
                )}
                language="json"
                allowCopy
                defaultWrap
                showLineNumbers={false}
                maxHeight={200}
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
