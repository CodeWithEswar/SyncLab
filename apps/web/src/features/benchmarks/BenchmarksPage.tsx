import { useMemo, useState } from 'react';
import {
  ALGORITHM_ARENA_CATALOG,
  BUILTIN_BENCHMARK_DEFINITIONS,
  DEFAULT_BENCHMARK_SAFETY_BUDGET,
  DEFAULT_REGRESSION_POLICY,
  executeArenaAlgorithm,
  simulateWorkloadCapacity,
  type ArenaAlgorithmId,
  type ArenaExecutionResult,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  FieldLabel,
  FormField,
  Input,
  PanelBody,
  PanelHeader,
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
} from '@synclab/ui';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

export default function BenchmarksPage() {
  // Interactive Workload Capacity Simulator (Phase 30 Section 5 defaults)
  const [incomingText, setIncomingText] = useState('800');
  const [workersText, setWorkersText] = useState('4');
  const [perWorkerText, setPerWorkerText] = useState('150');
  const [durationText, setDurationText] = useState('30');

  // Algorithm Arena state
  const [selectedAlgo, setSelectedAlgo] = useState<ArenaAlgorithmId>('g_counter_merge');
  const [arenaInputSize, setArenaInputSize] = useState('100');
  const [arenaSeed, setArenaSeed] = useState('20263001');
  const [arenaRunning, setArenaRunning] = useState(false);
  const [arenaError, setArenaError] = useState<string | null>(null);
  const [arenaHistory, setArenaHistory] = useState<readonly ArenaExecutionResult[]>([]);

  // Regression Policy Comparator state
  const [baseThroughputText, setBaseThroughputText] = useState('1000');
  const [candThroughputText, setCandThroughputText] = useState('920');
  const [baseP95Text, setBaseP95Text] = useState('20');
  const [candP95Text, setCandP95Text] = useState('22');
  const [baseMemText, setBaseMemText] = useState('64');
  const [candMemText, setCandMemText] = useState('70');
  const [candCorrectness, setCandCorrectness] = useState(true);
  const [envCompatible, setEnvCompatible] = useState(true);

  const capacity = useMemo(
    () =>
      simulateWorkloadCapacity({
        incomingOpsPerSec: Number(incomingText) || 0,
        workers: Number(workersText) || 0,
        workerCapacityPerSec: Number(perWorkerText) || 0,
        durationSec: Number(durationText) || 0,
      }),
    [incomingText, workersText, perWorkerText, durationText],
  );

  const resetCapacity = () => {
    setIncomingText('800');
    setWorkersText('4');
    setPerWorkerText('150');
    setDurationText('30');
  };

  const selectedAlgoMeta =
    ALGORITHM_ARENA_CATALOG.find((a) => a.id === selectedAlgo) ?? ALGORITHM_ARENA_CATALOG[0];

  const handleRunArena = async () => {
    setArenaRunning(true);
    setArenaError(null);
    try {
      const result = await executeArenaAlgorithm(
        selectedAlgo,
        Number(arenaInputSize) || 100,
        Number(arenaSeed) || 20263001,
      );
      setArenaHistory((prev) => [result, ...prev].slice(0, 12));
    } catch (err) {
      setArenaError(err instanceof Error ? err.message : 'Algorithm execution failed.');
    } finally {
      setArenaRunning(false);
    }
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
    <PageLayout>
      <PageHeader
        title="Benchmark Studio"
        description="Reproducible performance experimentation, queue capacity modeling, isolated Algorithm Arena microbenchmarks, and correctness-first regression policy evaluation."
        status={
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">Remote Runner: not-configured</Badge>
            <Badge tone={capacity.capacityExceeded ? 'warning' : 'success'}>
              {capacity.capacityExceeded ? 'Capacity exceeded' : 'Within capacity'}
            </Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Honest measurement boundary"
        description="No remote PostgreSQL load generator or k6 runner is connected in this environment. The Capacity Simulator is a mathematical demonstration; only the Algorithm Arena executes live in-browser microbenchmarks against @synclab/algorithms."
      />

      <Tabs defaultValue="capacity" className="space-y-4">
        <TabsList aria-label="Benchmark Studio sections">
          <TabsTrigger value="capacity">Capacity Simulator</TabsTrigger>
          <TabsTrigger value="suites">Benchmark Suites</TabsTrigger>
          <TabsTrigger value="arena">Algorithm Arena</TabsTrigger>
          <TabsTrigger value="regression">Regression Policy</TabsTrigger>
        </TabsList>

        <TabsContent value="capacity" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    Interactive Workload Capacity Simulator
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Mathematical demonstration only — assumes constant arrival/service rates, linear
                    worker scaling, unlimited queue capacity, and zero failures.
                  </p>
                </div>
                <Button variant="secondary" size="compact" onClick={resetCapacity}>
                  Reset simulation
                </Button>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <FormField>
                  <FieldLabel htmlFor="cap-incoming">Incoming ops/sec</FieldLabel>
                  <Input
                    id="cap-incoming"
                    type="number"
                    min={0}
                    max={100000}
                    value={incomingText}
                    onChange={(e) => setIncomingText(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="cap-workers">Concurrent workers</FieldLabel>
                  <Input
                    id="cap-workers"
                    type="number"
                    min={0}
                    max={1000}
                    value={workersText}
                    onChange={(e) => setWorkersText(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="cap-per-worker">Capacity per worker (ops/s)</FieldLabel>
                  <Input
                    id="cap-per-worker"
                    type="number"
                    min={0}
                    max={100000}
                    value={perWorkerText}
                    onChange={(e) => setPerWorkerText(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="cap-duration">Workload duration (s)</FieldLabel>
                  <Input
                    id="cap-duration"
                    type="number"
                    min={0}
                    max={3600}
                    value={durationText}
                    onChange={(e) => setDurationText(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Processing capacity</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {capacity.totalCapacityPerSec.toLocaleString()}
                  </div>
                  <div className="text-xs text-[var(--foreground-subtle)]">operations/sec</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Achieved throughput</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {capacity.achievedThroughputPerSec.toLocaleString()}
                  </div>
                  <div className="text-xs text-[var(--foreground-subtle)]">operations/sec</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Accumulated backlog</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {capacity.accumulatedBacklog.toLocaleString()}
                  </div>
                  <div className="text-xs text-[var(--foreground-subtle)]">operations</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Queue drain time</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {capacity.drainTimeSec === null
                      ? 'Unbounded'
                      : `${capacity.drainTimeSec.toFixed(1)}s`}
                  </div>
                  <div className="text-xs text-[var(--foreground-subtle)]">after arrivals stop</div>
                </div>
              </div>

              {capacity.capacityExceeded ? (
                <Alert
                  tone="warning"
                  title="Capacity exceeded"
                  description={`The queue grows by ${capacity.netQueueGrowthPerSec.toLocaleString()} operations every second.`}
                />
              ) : null}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="suites" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Versioned Benchmark Definitions &amp; Safety Budgets
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Immutable presets capped at{' '}
                  {DEFAULT_BENCHMARK_SAFETY_BUDGET.maxOperations.toLocaleString()} ops/run,{' '}
                  {DEFAULT_BENCHMARK_SAFETY_BUDGET.maxDevices} devices, and{' '}
                  {DEFAULT_BENCHMARK_SAFETY_BUDGET.maxPayloadBytes.toLocaleString()} byte payloads
                  (BENCH-005, BENCH-014).
                </p>
              </div>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID (Rev)</TableHead>
                    <TableHead>Mode</TableHead>
                    <TableHead>Boundary</TableHead>
                    <TableHead>Ops</TableHead>
                    <TableHead>Devices</TableHead>
                    <TableHead>Model / Cache</TableHead>
                    <TableHead>Seed</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {BUILTIN_BENCHMARK_DEFINITIONS.map((def) => (
                    <TableRow key={def.id}>
                      <TableCell className="font-mono text-xs">
                        {def.id} <Badge tone="neutral">v{def.revision}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{def.mode}</TableCell>
                      <TableCell className="font-mono text-xs">{def.measurementBoundary}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {def.workload.operationCount.toLocaleString()}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {def.workload.deviceCount}
                      </TableCell>
                      <TableCell className="text-xs">
                        {def.execution.model} / {def.execution.cacheCondition}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{def.workload.seed}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="arena" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Algorithm Arena (Isolated Live Execution)
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Executes curated `@synclab/algorithms` routines only — zero arbitrary user JS or
                  external network access (BENCH-016, BENCH-022).
                </p>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <FormField className="sm:col-span-2">
                  <FieldLabel htmlFor="arena-algo">Algorithm</FieldLabel>
                  <select
                    id="arena-algo"
                    className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)]"
                    value={selectedAlgo}
                    onChange={(e) => setSelectedAlgo(e.target.value as ArenaAlgorithmId)}
                  >
                    {ALGORITHM_ARENA_CATALOG.map((algo) => (
                      <option key={algo.id} value={algo.id}>
                        {algo.name} ({algo.complexity})
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="arena-size">
                    Input size (max {selectedAlgoMeta?.maxSafeInputSize ?? 500})
                  </FieldLabel>
                  <Input
                    id="arena-size"
                    type="number"
                    min={10}
                    max={selectedAlgoMeta?.maxSafeInputSize ?? 500}
                    value={arenaInputSize}
                    onChange={(e) => setArenaInputSize(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="arena-seed">Seed</FieldLabel>
                  <Input
                    id="arena-seed"
                    type="number"
                    value={arenaSeed}
                    onChange={(e) => setArenaSeed(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--foreground-muted)]">
                  {selectedAlgoMeta?.description} Theoretical complexity:{' '}
                  <span className="font-mono text-[var(--foreground)]">
                    {selectedAlgoMeta?.complexity}
                  </span>
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={arenaRunning}
                  onClick={() => void handleRunArena()}
                >
                  {arenaRunning ? 'Running…' : 'Run algorithm benchmark'}
                </Button>
              </div>

              {arenaError ? (
                <Alert tone="danger" title="Arena execution error" description={arenaError} />
              ) : null}

              {arenaHistory.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Algorithm</TableHead>
                        <TableHead>Size</TableHead>
                        <TableHead>Seed</TableHead>
                        <TableHead>Duration</TableHead>
                        <TableHead>Verification</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {arenaHistory.map((item, idx) => (
                        <TableRow key={`${item.algorithmId}-${item.seed}-${idx}`}>
                          <TableCell className="font-mono text-xs">{item.algorithmId}</TableCell>
                          <TableCell className="font-mono text-xs">{item.inputSize}</TableCell>
                          <TableCell className="font-mono text-xs">{item.seed}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {item.durationMs.toFixed(3)} ms
                          </TableCell>
                          <TableCell className="text-xs">
                            <Badge tone={item.correctnessPassed ? 'success' : 'danger'}>
                              {item.correctnessPassed ? 'Verified' : 'Failed'}
                            </Badge>{' '}
                            {item.verificationSummary}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-xs text-[var(--foreground-muted)]">
                  No arena microbenchmarks executed in this session yet.
                </p>
              )}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="regression" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    Correctness-First Regression Policy Comparator
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Default policy: max -10% throughput, +15% p95 latency, +20% peak heap;
                    correctness failure triggers immediate policy violation.
                  </p>
                </div>
                <Badge tone={verdictTone(regression.verdict)}>{regression.verdict}</Badge>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
                  <FieldLabel htmlFor="reg-ct">Candidate throughput (ops/s)</FieldLabel>
                  <Input
                    id="reg-ct"
                    type="number"
                    min={0}
                    value={candThroughputText}
                    onChange={(e) => setCandThroughputText(e.target.value)}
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
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
