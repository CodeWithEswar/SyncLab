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
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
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

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Benchmark Studio"
        description="Workload capacity modeling, versioned benchmark suites, live @synclab/algorithms microbenchmarks, and correctness-first regression policy evaluation."
        status={
          <Badge tone="neutral" size="compact" dot>
            Runner: not-configured
          </Badge>
        }
      />

      {/* Compact single-row measurement-mode indicator bar */}
      <Card className="flex w-full min-w-0 flex-nowrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 sm:px-4 sm:py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
          <Badge tone="neutral" size="sm" dot className="shrink-0 whitespace-nowrap">
            {activeTab === 'capacity'
              ? 'Mathematical model'
              : activeTab === 'arena'
                ? 'Browser microbenchmark'
                : activeTab === 'history'
                  ? 'Browser history'
                  : 'Runner unavailable'}
          </Badge>
          <span className="hidden min-w-0 truncate text-[var(--foreground-muted)] sm:inline">
            {activeTab === 'capacity'
              ? 'Estimated constant-rate queuing metrics — not live backend throughput.'
              : activeTab === 'arena'
                ? 'Real @synclab/algorithms timings via performance.now().'
                : activeTab === 'history'
                  ? 'Stored in this browser — PostgreSQL history not enabled.'
                  : 'No remote PostgreSQL load generator or k6 runner connected.'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Badge
            tone={capacityState.result.capacityExceeded ? 'warning' : 'success'}
            size="sm"
            className="hidden shrink-0 whitespace-nowrap sm:inline-flex"
          >
            {capacityState.result.capacityExceeded ? 'Capacity exceeded' : 'Within capacity'}
          </Badge>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="compact"
                aria-label="Measurement boundary details"
                className="size-7 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="info" size={14} />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 space-y-2.5 p-3.5 text-xs sm:w-96">
              <p className="font-semibold text-[var(--foreground)]">
                Evidence &amp; Measurement Boundaries
              </p>
              <ul className="space-y-1.5 leading-relaxed text-[var(--foreground-muted)]">
                <li>
                  <strong className="text-[var(--foreground)]">Capacity model:</strong> Pure
                  constant-rate queuing equations (<code className="font-mono">BENCH-001</code>).
                </li>
                <li>
                  <strong className="text-[var(--foreground)]">Algorithm Arena:</strong> Real
                  in-browser timings on curated{' '}
                  <code className="font-mono">@synclab/algorithms</code> exports.
                </li>
                <li>
                  <strong className="text-[var(--foreground)]">Remote runner:</strong> Fastify{' '}
                  <code className="font-mono">POST /benchmarks/:id/runs</code> returns{' '}
                  <code className="font-mono">503 BENCHMARK_RUNNER_UNAVAILABLE</code> until an
                  isolated PG/k6 runner is provisioned.
                </li>
              </ul>
            </PopoverContent>
          </Popover>
        </div>
      </Card>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0 space-y-4">
        <div className="scrollbar-none -mx-1 overflow-x-auto px-1">
          <TabsList
            aria-label="Benchmark Studio sections"
            className="w-max min-w-full justify-start sm:w-auto sm:min-w-0"
          >
            <TabsTrigger value="capacity">Capacity Simulator</TabsTrigger>
            <TabsTrigger value="suites">Benchmark Suites</TabsTrigger>
            <TabsTrigger value="arena">Algorithm Arena</TabsTrigger>
            <TabsTrigger value="history">
              History
              {arenaHistory.length > 0 ? (
                <Badge
                  tone="neutral"
                  size="sm"
                  className="ml-1.5 shrink-0 whitespace-nowrap tabular-nums"
                >
                  {arenaHistory.length}
                </Badge>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="regression">Regression Policy</TabsTrigger>
          </TabsList>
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
          <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
            <div className="flex flex-col gap-2 border-b border-[var(--border)] pb-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Correctness-First Regression Policy Comparator
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Thresholds: max −10% throughput, +15% P95 latency, +20% peak heap. Correctness
                  failure triggers immediate violation.
                </p>
              </div>
              <Badge
                tone={verdictTone(regression.verdict)}
                className="w-fit shrink-0 whitespace-nowrap"
              >
                {regression.verdict}
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--foreground)]">Throughput</span>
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
                    className="shrink-0 font-mono whitespace-nowrap"
                  >
                    {formatPctDelta(regression.tpDelta)}
                  </Badge>
                </div>
                <FormField>
                  <FieldLabel htmlFor="reg-bt">Baseline throughput (ops/s)</FieldLabel>
                  <Input
                    id="reg-bt"
                    type="number"
                    min={0}
                    value={baseThroughputText}
                    onChange={(e) => setBaseThroughputText(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="reg-ct">Candidate throughput (ops/s)</FieldLabel>
                  <Input
                    id="reg-ct"
                    type="number"
                    min={0}
                    value={candThroughputText}
                    onChange={(e) => setCandThroughputText(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="space-y-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--foreground)]">
                    P95 latency
                  </span>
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
                    className="shrink-0 font-mono whitespace-nowrap"
                  >
                    {formatPctDelta(regression.p95Delta)}
                  </Badge>
                </div>
                <FormField>
                  <FieldLabel htmlFor="reg-bp">Baseline P95 latency (ms)</FieldLabel>
                  <Input
                    id="reg-bp"
                    type="number"
                    min={0}
                    value={baseP95Text}
                    onChange={(e) => setBaseP95Text(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="reg-cp">Candidate P95 latency (ms)</FieldLabel>
                  <Input
                    id="reg-cp"
                    type="number"
                    min={0}
                    value={candP95Text}
                    onChange={(e) => setCandP95Text(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="space-y-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--foreground)]">Peak heap</span>
                  <Badge
                    size="sm"
                    tone={
                      regression.memDelta !== null &&
                      regression.memDelta > DEFAULT_REGRESSION_POLICY.maxMemoryIncreaseRatio
                        ? 'danger'
                        : 'neutral'
                    }
                    className="shrink-0 font-mono whitespace-nowrap"
                  >
                    {formatPctDelta(regression.memDelta)}
                  </Badge>
                </div>
                <FormField>
                  <FieldLabel htmlFor="reg-bm">Baseline peak heap (MiB)</FieldLabel>
                  <Input
                    id="reg-bm"
                    type="number"
                    min={0}
                    value={baseMemText}
                    onChange={(e) => setBaseMemText(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="reg-cm">Candidate peak heap (MiB)</FieldLabel>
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

            <div className="flex flex-wrap gap-2">
              <Button
                variant={candCorrectness ? 'secondary' : 'destructive'}
                size="compact"
                onClick={() => setCandCorrectness((v) => !v)}
              >
                Correctness: {candCorrectness ? 'PASS' : 'FAIL'}
              </Button>
              <Button
                variant={envCompatible ? 'secondary' : 'destructive'}
                size="compact"
                onClick={() => setEnvCompatible((v) => !v)}
              >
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
          </Card>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
