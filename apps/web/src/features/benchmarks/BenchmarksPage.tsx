import { useMemo, useState } from 'react';
import {
  BUILTIN_BENCHMARK_DEFINITIONS,
  DEFAULT_BENCHMARK_SAFETY_BUDGET,
  DEFAULT_REGRESSION_POLICY,
  type ArenaAlgorithmId,
  type BenchmarkDefinitionV1,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  Dialog,
  DialogContent,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SystemStateIllustration,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Timestamp,
} from '@synclab/ui';
import { PageLayout, PageTitle } from '../../layouts/page-layout/PageLayout';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { AlgorithmArenaPanel, type PersistedArenaRun } from './AlgorithmArenaPanel';
import { CapacitySimulatorPanel } from './CapacitySimulatorPanel';
import { validateAndComputeCapacity, type CapacityPreset } from './capacity-model';
import { runBenchmarkSuite, type SuiteExecutionResult } from './suite-runners';

const HISTORY_STORAGE_KEY = 'synclab.benchmarks.arena-history.v1';
const SUITE_HISTORY_STORAGE_KEY = 'synclab.benchmarks.suite-history.v1';

function loadSuiteHistory(): readonly SuiteExecutionResult[] {
  try {
    const raw = window.localStorage.getItem(SUITE_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 20) as SuiteExecutionResult[];
  } catch {
    return [];
  }
}

function saveSuiteHistory(items: readonly SuiteExecutionResult[]): void {
  try {
    window.localStorage.setItem(SUITE_HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

function suiteRunnerLabel(mode: BenchmarkDefinitionV1['mode']): string {
  if (mode === 'algorithm_microbenchmark') return 'Browser Arena';
  if (mode === 'local_sqlite') return 'Browser store';
  if (mode === 'multi_device_concurrency') return 'Browser sim';
  if (mode === 'deterministic_simulation') return 'Browser CRDT';
  return 'Not configured';
}

function loadBrowserHistory(): readonly PersistedArenaRun[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 30) as PersistedArenaRun[];
  } catch {
    return [];
  }
}

function saveBrowserHistory(items: readonly PersistedArenaRun[]): void {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, 30)));
  } catch {
    // Ignore storage quota failures for ephemeral browser history
  }
}

function formatPctDelta(delta: number | null): string {
  if (delta === null || !Number.isFinite(delta)) return '—';
  const pct = delta * 100;
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

export default function BenchmarksPage() {
  const [activeTab, setActiveTab] = useState('capacity');

  // Capacity Simulator state (Phase 30 defaults: 800 / 4 / 150 / 30 -> 600 / 6,000 / 10.0s)
  const [incomingText, setIncomingText] = useState('800');
  const [workersText, setWorkersText] = useState('4');
  const [perWorkerText, setPerWorkerText] = useState('150');
  const [durationText, setDurationText] = useState('30');

  // Algorithm Arena + browser-session history
  const [selectedAlgo, setSelectedAlgo] = useState<ArenaAlgorithmId>('g_counter_merge');
  const [arenaHistory, setArenaHistory] = useState<readonly PersistedArenaRun[]>(() =>
    typeof window !== 'undefined' ? loadBrowserHistory() : [],
  );

  // Suite runner state (isolated in-browser execution)
  const [suiteHistory, setSuiteHistory] = useState<readonly SuiteExecutionResult[]>(() =>
    typeof window !== 'undefined' ? loadSuiteHistory() : [],
  );
  const [runningSuiteId, setRunningSuiteId] = useState<string | null>(null);
  const [suiteError, setSuiteError] = useState<string | null>(null);
  const [inspectedSuite, setInspectedSuite] = useState<SuiteExecutionResult | null>(null);

  const handleRunSuite = async (def: BenchmarkDefinitionV1) => {
    setSuiteError(null);
    setRunningSuiteId(def.id);
    try {
      const res = await runBenchmarkSuite(def);
      setSuiteHistory((prev) => {
        const next = [res, ...prev].slice(0, 20);
        saveSuiteHistory(next);
        return next;
      });
      setInspectedSuite(res);
    } catch (err) {
      setSuiteError(err instanceof Error ? err.message : 'Suite execution failed.');
    } finally {
      setRunningSuiteId(null);
    }
  };

  // Regression Policy Comparator state
  const [baseThroughputText, setBaseThroughputText] = useState('1000');
  const [candThroughputText, setCandThroughputText] = useState('920');
  const [baseP95Text, setBaseP95Text] = useState('20');
  const [candP95Text, setCandP95Text] = useState('22');
  const [baseMemText, setBaseMemText] = useState('64');
  const [candMemText, setCandMemText] = useState('70');
  const [candCorrectness, setCandCorrectness] = useState(true);
  const [envCompatible, setEnvCompatible] = useState(true);

  const capacityState = useMemo(
    () =>
      validateAndComputeCapacity({
        incoming: incomingText,
        workers: workersText,
        perWorker: perWorkerText,
        duration: durationText,
      }),
    [incomingText, workersText, perWorkerText, durationText],
  );

  const resetCapacity = () => {
    setIncomingText('800');
    setWorkersText('4');
    setPerWorkerText('150');
    setDurationText('30');
  };

  const applyPreset = (preset: CapacityPreset) => {
    setIncomingText(String(preset.incomingOpsPerSec));
    setWorkersText(String(preset.workers));
    setPerWorkerText(String(preset.workerCapacityPerSec));
    setDurationText(String(preset.durationSec));
  };

  const handleArenaComplete = (run: PersistedArenaRun) => {
    setArenaHistory((prev) => {
      const next = [run, ...prev].slice(0, 30);
      saveBrowserHistory(next);
      return next;
    });
  };

  const handleClearHistory = () => {
    setArenaHistory([]);
    saveBrowserHistory([]);
  };

  const regression = useMemo(() => {
    const bt = Number(baseThroughputText);
    const ct = Number(candThroughputText);
    const bp = Number(baseP95Text);
    const cp = Number(candP95Text);
    const bm = Number(baseMemText);
    const cm = Number(candMemText);

    const relDelta = (b: number, c: number): number | null =>
      Number.isFinite(b) && Number.isFinite(c) && b > 0 ? (c - b) / b : null;

    const tpDelta = relDelta(bt, ct);
    const p95Delta = relDelta(bp, cp);
    const memDelta = relDelta(bm, cm);

    if (!envCompatible) {
      return {
        verdict: 'incompatible' as const,
        tpDelta,
        p95Delta,
        memDelta,
        reason: 'Execution mode or cache condition mismatch (BENCH-012).',
      };
    }
    if (!candCorrectness) {
      return {
        verdict: 'confirmed_policy_violation' as const,
        tpDelta,
        p95Delta,
        memDelta,
        reason: 'Correctness failure invalidates performance acceptance (BENCH-027).',
      };
    }

    const breaches: string[] = [];
    if (tpDelta !== null && tpDelta < -DEFAULT_REGRESSION_POLICY.maxThroughputDropRatio) {
      breaches.push(`Throughput dropped ${(Math.abs(tpDelta) * 100).toFixed(1)}% (max 10.0%).`);
    }
    if (p95Delta !== null && p95Delta > DEFAULT_REGRESSION_POLICY.maxP95IncreaseRatio) {
      breaches.push(`P95 increased +${(p95Delta * 100).toFixed(1)}% (max +15.0%).`);
    }
    if (memDelta !== null && memDelta > DEFAULT_REGRESSION_POLICY.maxMemoryIncreaseRatio) {
      breaches.push(`Memory increased +${(memDelta * 100).toFixed(1)}% (max +20.0%).`);
    }

    if (breaches.length > 0) {
      return {
        verdict: 'confirmed_policy_violation' as const,
        tpDelta,
        p95Delta,
        memDelta,
        reason: breaches.join(' '),
      };
    }
    if (tpDelta !== null && tpDelta > 0.05) {
      return {
        verdict: 'improved' as const,
        tpDelta,
        p95Delta,
        memDelta,
        reason: 'Candidate improved throughput within safety bounds.',
      };
    }
    return {
      verdict: 'within_tolerance' as const,
      tpDelta,
      p95Delta,
      memDelta,
      reason: 'Candidate stays within documented regression policy tolerances.',
    };
  }, [
    baseThroughputText,
    candThroughputText,
    baseP95Text,
    candP95Text,
    baseMemText,
    candMemText,
    candCorrectness,
    envCompatible,
  ]);

  const verdictTone = (verdict: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' => {
    if (verdict === 'improved') return 'success';
    if (verdict === 'confirmed_policy_violation') return 'danger';
    if (verdict === 'incompatible') return 'warning';
    return 'info';
  };

  const totalHistoryCount = arenaHistory.length + suiteHistory.length;

  return (
    <PageLayout variant="wide" className="gap-1.5 sm:gap-2">
      {/* Single-row balanced header across mobile & desktop (UI-031) */}
      <header className="flex min-h-[3.25rem] min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-[var(--border)] py-1.5 sm:min-h-[3.75rem] sm:gap-4 sm:py-2">
        <PageTitle className="min-w-0 truncate">Benchmarks</PageTitle>
        <div className="flex shrink-0 flex-nowrap items-center gap-2">
          <Popover modal={false}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Runner capabilities and measurement boundaries"
                className="size-9 shrink-0 justify-center px-0 sm:w-auto sm:px-3"
              >
                <Icon name="info" size={15} className="shrink-0" />
                <span className="hidden whitespace-nowrap sm:inline">Capabilities</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(calc(100vw-2rem),22rem)] space-y-3 p-3.5 text-xs sm:w-96">
              <p className="font-semibold text-[var(--foreground)]">
                Runner capabilities &amp; boundaries
              </p>
              <ul className="divide-y divide-[var(--border)]">
                <li className="flex items-center justify-between gap-3 py-2">
                  <span className="text-[var(--foreground)]">Capacity model</span>
                  <Badge size="compact" tone="success" className="shrink-0 whitespace-nowrap">
                    Available
                  </Badge>
                </li>
                <li className="flex items-center justify-between gap-3 py-2">
                  <span className="text-[var(--foreground)]">Browser Algorithm Arena</span>
                  <Badge size="compact" tone="success" className="shrink-0 whitespace-nowrap">
                    Available
                  </Badge>
                </li>
                <li className="flex items-center justify-between gap-3 py-2">
                  <span className="text-[var(--foreground)]">Browser in-memory suites</span>
                  <Badge size="compact" tone="success" className="shrink-0 whitespace-nowrap">
                    Available
                  </Badge>
                </li>
                <li className="flex items-center justify-between gap-3 py-2">
                  <span className="text-[var(--foreground)]">Remote PG / k6 runner</span>
                  <Badge size="compact" tone="neutral" className="shrink-0 whitespace-nowrap">
                    Not configured
                  </Badge>
                </li>
              </ul>
              <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
                Remote execution (<code className="font-mono">POST /benchmarks/:id/runs</code>)
                returns <code className="font-mono">503 BENCHMARK_RUNNER_UNAVAILABLE</code> until
                an isolated load-test runner is provisioned.
              </p>
            </PopoverContent>
          </Popover>
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="h-9 shrink-0 whitespace-nowrap px-3.5"
            leadingIcon={<Icon name="play" size={14} />}
            onClick={() => setActiveTab('arena')}
          >
            <span className="sm:hidden">Arena</span>
            <span className="hidden sm:inline">Run benchmark</span>
          </Button>
        </div>
      </header>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0 space-y-4">
        {/* Horizontally scrollable underline tabs across all viewports */}
        <div className="relative min-w-0">
          <TabsList
            variant="underline"
            aria-label="Benchmark sections"
            className="scrollbar-none w-full flex-nowrap justify-start overflow-x-auto overscroll-x-contain touch-pan-x pr-6 md:pr-0"
          >
            <TabsTrigger value="capacity" className="shrink-0 whitespace-nowrap px-3 md:px-2.5">
              Capacity Simulator
            </TabsTrigger>
            <TabsTrigger value="suites" className="shrink-0 whitespace-nowrap px-3 md:px-2.5">
              Benchmark Suites
            </TabsTrigger>
            <TabsTrigger value="arena" className="shrink-0 whitespace-nowrap px-3 md:px-2.5">
              Algorithm Arena
            </TabsTrigger>
            <TabsTrigger value="history" className="shrink-0 whitespace-nowrap px-3 md:px-2.5">
              History
              {totalHistoryCount > 0 ? (
                <Badge
                  tone="neutral"
                  size="sm"
                  className="ml-1.5 shrink-0 whitespace-nowrap tabular-nums"
                >
                  {totalHistoryCount}
                </Badge>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="regression" className="shrink-0 whitespace-nowrap px-3 md:px-2.5">
              Regression Policy
            </TabsTrigger>
          </TabsList>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--background)] to-transparent md:hidden"
          />
        </div>

        {/* Tab 1: Capacity Simulator */}
        <TabsContent value="capacity">
          <CapacitySimulatorPanel
            incomingText={incomingText}
            workersText={workersText}
            perWorkerText={perWorkerText}
            durationText={durationText}
            onIncomingChange={setIncomingText}
            onWorkersChange={setWorkersText}
            onPerWorkerChange={setPerWorkerText}
            onDurationChange={setDurationText}
            onReset={resetCapacity}
            onApplyPreset={applyPreset}
            result={capacityState.result}
            errors={capacityState.errors}
          />
        </TabsContent>

        {/* Tab 2: Benchmark Suites */}
        <TabsContent value="suites" className="space-y-4">
          {suiteError ? (
            <Alert tone="danger" title="Suite execution failed" description={suiteError} />
          ) : null}

          <Card className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
            <ExpandableTable
              title="Versioned Benchmark Definitions & Safety Budgets"
              description={`Capped at ${DEFAULT_BENCHMARK_SAFETY_BUDGET.maxOperations.toLocaleString()} ops/run, ${DEFAULT_BENCHMARK_SAFETY_BUDGET.maxDevices} devices, and ${DEFAULT_BENCHMARK_SAFETY_BUDGET.maxPayloadBytes.toLocaleString()} B payloads (BENCH-005, BENCH-014).`}
            >
              <div className="scrollbar-premium overflow-x-auto">
                <Table className="min-w-[920px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Suite ID</TableHead>
                      <TableHead className="whitespace-nowrap">Mode</TableHead>
                      <TableHead className="whitespace-nowrap">Boundary</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Ops</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Devices</TableHead>
                      <TableHead className="whitespace-nowrap">Runner</TableHead>
                      <TableHead className="w-36 text-right whitespace-nowrap">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {BUILTIN_BENCHMARK_DEFINITIONS.map((def) => {
                      const isArena = def.mode === 'algorithm_microbenchmark';
                      const isRunning = runningSuiteId === def.id;
                      const lastRun = suiteHistory.find((r) => r.suiteId === def.id);
                      return (
                        <TableRow key={def.id}>
                          <TableCell className="align-middle whitespace-nowrap">
                            <div className="flex items-center gap-1.5 font-mono text-xs">
                              <span className="font-medium text-[var(--foreground)]">{def.id}</span>
                              <Badge tone="neutral" size="sm" className="shrink-0">
                                v{def.revision}
                              </Badge>
                            </div>
                          </TableCell>
                          <TableCell className="align-middle font-mono text-xs whitespace-nowrap">
                            {def.mode}
                          </TableCell>
                          <TableCell className="align-middle font-mono text-xs whitespace-nowrap">
                            {def.measurementBoundary}
                          </TableCell>
                          <TableCell className="text-right align-middle font-mono text-xs tabular-nums whitespace-nowrap">
                            {def.workload.operationCount.toLocaleString()}
                          </TableCell>
                          <TableCell className="text-right align-middle font-mono text-xs tabular-nums whitespace-nowrap">
                            {def.workload.deviceCount}
                          </TableCell>
                          <TableCell className="align-middle whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <Badge
                                tone="success"
                                size="sm"
                                className="shrink-0 whitespace-nowrap"
                              >
                                {suiteRunnerLabel(def.mode)}
                              </Badge>
                              {lastRun ? (
                                <Badge
                                  tone={lastRun.correctnessPassed ? 'info' : 'danger'}
                                  size="sm"
                                  className="shrink-0 font-mono whitespace-nowrap"
                                >
                                  {lastRun.durationMs.toFixed(0)} ms
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-right align-middle whitespace-nowrap">
                            {isArena ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 shrink-0 px-3 text-xs whitespace-nowrap [overflow-wrap:normal]"
                                onClick={() => setActiveTab('arena')}
                              >
                                Open Arena
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={runningSuiteId !== null}
                                className="h-8 shrink-0 gap-1.5 px-3 text-xs whitespace-nowrap [overflow-wrap:normal]"
                                onClick={() => void handleRunSuite(def)}
                              >
                                <Icon
                                  name={isRunning ? 'loading' : 'play'}
                                  size={12}
                                  className={isRunning ? 'animate-spin' : ''}
                                />
                                {isRunning ? 'Running…' : 'Run suite'}
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </ExpandableTable>
          </Card>

          {suiteHistory.length > 0 ? (
            <Card className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
              <ExpandableTable
                title="Recent Suite Executions (Isolated Browser)"
                description="Real in-browser measurements against SyncLab engines — click Details to inspect full metrics and provenance."
              >
                <div className="scrollbar-premium overflow-x-auto">
                  <Table className="min-w-[720px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Suite</TableHead>
                        <TableHead className="whitespace-nowrap">Runner</TableHead>
                        <TableHead className="text-right whitespace-nowrap">Duration</TableHead>
                        <TableHead className="text-right whitespace-nowrap">Throughput</TableHead>
                        <TableHead className="whitespace-nowrap">Verdict</TableHead>
                        <TableHead className="text-right whitespace-nowrap">Inspect</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {suiteHistory.slice(0, 8).map((res) => (
                        <TableRow key={res.runId}>
                          <TableCell className="align-middle font-mono text-xs whitespace-nowrap">
                            {res.suiteId}
                          </TableCell>
                          <TableCell className="align-middle whitespace-nowrap">
                            <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
                              {res.runnerLabel}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right align-middle font-mono text-xs tabular-nums whitespace-nowrap">
                            {res.durationMs.toFixed(1)} ms
                          </TableCell>
                          <TableCell className="text-right align-middle font-mono text-xs tabular-nums whitespace-nowrap">
                            {res.opsPerSec === null
                              ? '—'
                              : `${Math.round(res.opsPerSec).toLocaleString()}/s`}
                          </TableCell>
                          <TableCell className="align-middle whitespace-nowrap">
                            <Badge
                              tone={res.correctnessPassed ? 'success' : 'danger'}
                              size="sm"
                              className="shrink-0 whitespace-nowrap"
                            >
                              {res.correctnessPassed ? 'Verified' : 'Failed'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right align-middle whitespace-nowrap">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 shrink-0 px-2.5 text-xs whitespace-nowrap [overflow-wrap:normal]"
                              onClick={() => setInspectedSuite(res)}
                            >
                              Details
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </ExpandableTable>
            </Card>
          ) : null}

          <Dialog
            open={inspectedSuite !== null}
            onOpenChange={(open) => {
              if (!open) setInspectedSuite(null);
            }}
          >
            <DialogContent
              title={
                inspectedSuite
                  ? `${inspectedSuite.suiteId} v${inspectedSuite.suiteRevision}`
                  : 'Suite result'
              }
            >
              {inspectedSuite ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={inspectedSuite.correctnessPassed ? 'success' : 'danger'}
                      size="sm"
                      className="shrink-0 whitespace-nowrap"
                    >
                      {inspectedSuite.correctnessPassed ? 'Verified' : 'Failed'}
                    </Badge>
                    <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
                      {inspectedSuite.runnerLabel}
                    </Badge>
                    <span className="font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
                      {inspectedSuite.durationMs.toFixed(1)} ms · seed {inspectedSuite.seed}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {inspectedSuite.metrics.map((m) => (
                      <div
                        key={m.label}
                        className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-2.5"
                      >
                        <span className="text-[11px] text-[var(--foreground-muted)]">
                          {m.label}
                        </span>
                        <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                          {m.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  <CodeBlock
                    title="Suite evidence JSON"
                    code={JSON.stringify(
                      {
                        ...inspectedSuite,
                        durationMs: Number(inspectedSuite.durationMs.toFixed(2)),
                        opsPerSec:
                          inspectedSuite.opsPerSec === null
                            ? null
                            : Math.round(inspectedSuite.opsPerSec),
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
        </TabsContent>

        {/* Tab 3: Algorithm Arena */}
        <TabsContent value="arena">
          <AlgorithmArenaPanel
            selectedAlgo={selectedAlgo}
            onSelectedAlgoChange={setSelectedAlgo}
            history={arenaHistory}
            onRunComplete={handleArenaComplete}
            onClearHistory={handleClearHistory}
          />
        </TabsContent>

        {/* Tab 4: History (browser-persisted real Arena runs) */}
        <TabsContent value="history" className="space-y-4">
          <Card className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
            {arenaHistory.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <SystemStateIllustration kind="empty-operations" size="sm" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[var(--foreground)]">
                    No persisted benchmark runs
                  </p>
                  <p className="max-w-md text-xs text-[var(--foreground-muted)]">
                    Run a live microbenchmark in the Algorithm Arena to populate local browser
                    history. Remote PostgreSQL history is not enabled in this runtime.
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setActiveTab('arena')}>
                  Open Algorithm Arena
                </Button>
              </div>
            ) : (
              <ExpandableTable
                title="Browser-Persisted Benchmark History"
                description="Saved in localStorage for this browser — never labeled as authoritative PostgreSQL results."
              >
                <div className="scrollbar-premium overflow-x-auto">
                  <Table className="min-w-[720px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Algorithm</TableHead>
                        <TableHead className="whitespace-nowrap">Source</TableHead>
                        <TableHead className="text-right whitespace-nowrap">Size</TableHead>
                        <TableHead className="text-right whitespace-nowrap">Median</TableHead>
                        <TableHead className="text-right whitespace-nowrap">Throughput</TableHead>
                        <TableHead className="whitespace-nowrap">Verdict</TableHead>
                        <TableHead className="text-right whitespace-nowrap">Executed</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {arenaHistory.map((run) => (
                        <TableRow key={run.runId}>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {run.algorithmId}
                          </TableCell>
                          <TableCell>
                            <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
                              Browser
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {run.inputSize}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {run.medianMs.toFixed(3)} ms
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {run.opsPerSec === null ? '—' : `${run.opsPerSec.toFixed(0)}/s`}
                          </TableCell>
                          <TableCell>
                            <Badge
                              tone={run.correctnessPassed ? 'success' : 'danger'}
                              size="sm"
                              className="shrink-0 whitespace-nowrap"
                            >
                              {run.correctnessPassed ? 'Verified' : 'Failed'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs whitespace-nowrap text-[var(--foreground-muted)]">
                            <Timestamp value={run.executedAt} mode="relative" />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </ExpandableTable>
            )}
          </Card>
        </TabsContent>

        {/* Tab 5: Regression Policy */}
        <TabsContent value="regression" className="space-y-4">
          <Card className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-0">
            <div className="flex flex-row items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
              <h2 className="min-w-0 truncate text-sm font-semibold tracking-[-0.02em] text-[var(--foreground)] sm:text-base">
                <span className="sm:hidden">Regression Policy</span>
                <span className="hidden sm:inline">Regression Policy Comparator</span>
              </h2>
              <Badge
                tone={verdictTone(regression.verdict)}
                size="compact"
                className="shrink-0 whitespace-nowrap"
              >
                {regression.verdict}
              </Badge>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
                <div className="space-y-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-[var(--foreground)]">
                        Throughput
                      </span>
                      <span className="font-mono text-[10px] text-[var(--foreground-muted)]">
                        ops/s · max −10%
                      </span>
                    </div>
                    <Badge
                      size="sm"
                      tone={
                        regression.tpDelta !== null &&
                        regression.tpDelta < -DEFAULT_REGRESSION_POLICY.maxThroughputDropRatio
                          ? 'danger'
                          : regression.tpDelta !== null && regression.tpDelta > 0.05
                            ? 'success'
                            : 'neutral'
                      }
                      className="shrink-0 font-mono whitespace-nowrap tabular-nums"
                    >
                      {formatPctDelta(regression.tpDelta)}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <FormField>
                      <FieldLabel htmlFor="reg-bt">Baseline</FieldLabel>
                      <Input
                        id="reg-bt"
                        type="number"
                        min={0}
                        value={baseThroughputText}
                        onChange={(e) => setBaseThroughputText(e.target.value)}
                      />
                    </FormField>
                    <FormField>
                      <FieldLabel htmlFor="reg-ct">Candidate</FieldLabel>
                      <Input
                        id="reg-ct"
                        type="number"
                        min={0}
                        value={candThroughputText}
                        onChange={(e) => setCandThroughputText(e.target.value)}
                      />
                    </FormField>
                  </div>
                </div>

                <div className="space-y-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-[var(--foreground)]">
                        P95 latency
                      </span>
                      <span className="font-mono text-[10px] text-[var(--foreground-muted)]">
                        ms · max +15%
                      </span>
                    </div>
                    <Badge
                      size="sm"
                      tone={
                        regression.p95Delta !== null &&
                        regression.p95Delta > DEFAULT_REGRESSION_POLICY.maxP95IncreaseRatio
                          ? 'danger'
                          : regression.p95Delta !== null && regression.p95Delta < -0.05
                            ? 'success'
                            : 'neutral'
                      }
                      className="shrink-0 font-mono whitespace-nowrap tabular-nums"
                    >
                      {formatPctDelta(regression.p95Delta)}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <FormField>
                      <FieldLabel htmlFor="reg-bp">Baseline</FieldLabel>
                      <Input
                        id="reg-bp"
                        type="number"
                        min={0}
                        value={baseP95Text}
                        onChange={(e) => setBaseP95Text(e.target.value)}
                      />
                    </FormField>
                    <FormField>
                      <FieldLabel htmlFor="reg-cp">Candidate</FieldLabel>
                      <Input
                        id="reg-cp"
                        type="number"
                        min={0}
                        value={candP95Text}
                        onChange={(e) => setCandP95Text(e.target.value)}
                      />
                    </FormField>
                  </div>
                </div>

                <div className="space-y-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-[var(--foreground)]">
                        Peak heap
                      </span>
                      <span className="font-mono text-[10px] text-[var(--foreground-muted)]">
                        MiB · max +20%
                      </span>
                    </div>
                    <Badge
                      size="sm"
                      tone={
                        regression.memDelta !== null &&
                        regression.memDelta > DEFAULT_REGRESSION_POLICY.maxMemoryIncreaseRatio
                          ? 'danger'
                          : 'neutral'
                      }
                      className="shrink-0 font-mono whitespace-nowrap tabular-nums"
                    >
                      {formatPctDelta(regression.memDelta)}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <FormField>
                      <FieldLabel htmlFor="reg-bm">Baseline</FieldLabel>
                      <Input
                        id="reg-bm"
                        type="number"
                        min={0}
                        value={baseMemText}
                        onChange={(e) => setBaseMemText(e.target.value)}
                      />
                    </FormField>
                    <FormField>
                      <FieldLabel htmlFor="reg-cm">Candidate</FieldLabel>
                      <Input
                        id="reg-cm"
                        type="number"
                        min={0}
                        value={candMemText}
                        onChange={(e) => setCandMemText(e.target.value)}
                      />
                    </FormField>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                <Button
                  variant={candCorrectness ? 'secondary' : 'destructive'}
                  size="sm"
                  className="justify-center whitespace-nowrap sm:justify-start"
                  onClick={() => setCandCorrectness((v) => !v)}
                >
                  <span
                    aria-hidden="true"
                    className={
                      candCorrectness
                        ? 'size-2 shrink-0 rounded-full bg-[var(--success-foreground)]'
                        : 'size-2 shrink-0 rounded-full bg-current'
                    }
                  />
                  Correctness: {candCorrectness ? 'PASS' : 'FAIL'}
                </Button>
                <Button
                  variant={envCompatible ? 'secondary' : 'destructive'}
                  size="sm"
                  className="justify-center whitespace-nowrap sm:justify-start"
                  onClick={() => setEnvCompatible((v) => !v)}
                >
                  <span
                    aria-hidden="true"
                    className={
                      envCompatible
                        ? 'size-2 shrink-0 rounded-full bg-[var(--success-foreground)]'
                        : 'size-2 shrink-0 rounded-full bg-current'
                    }
                  />
                  Environment: {envCompatible ? 'Compatible' : 'Incompatible'}
                </Button>
              </div>

              <Alert
                tone={
                  regression.verdict === 'confirmed_policy_violation'
                    ? 'danger'
                    : regression.verdict === 'incompatible'
                      ? 'warning'
                      : regression.verdict === 'improved'
                        ? 'success'
                        : 'info'
                }
                title={`Verdict: ${regression.verdict}`}
                description={regression.reason}
              />
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
