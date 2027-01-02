import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALGORITHM_ARENA_CATALOG,
  AdaptiveBatchController,
  BUILTIN_BENCHMARK_DEFINITIONS,
  CACHE_POLICY_REGISTRY,
  DEFAULT_ADAPTIVE_BATCH_POLICY,
  PHASE_37_ALGORITHM_COMPLEXITY_TABLE,
  PHASE_37_PERFORMANCE_BUDGETS,
  calculateSequentialBatchModel,
  comparePerformanceBaselines,
  computeDistributionSummary,
  executeArenaAlgorithm,
  type ArenaAlgorithmId,
  type BatchOutcomeKind,
} from '@synclab/core';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  EmptyState,
  Icon,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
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
  cn,
  formatByteSize,
} from '@synclab/ui';
import { PageLayout, PageTitle } from '../../layouts/page-layout/PageLayout';
import {
  clientMetricCollector,
  probeBrowserStorage,
  type BrowserStorageObservation,
} from '../../lib/observability/client-telemetry';
import type { PersistedArenaRun } from '../benchmarks/AlgorithmArenaPanel';
import { runBenchmarkSuite, type SuiteExecutionResult } from '../benchmarks/suite-runners';
import { LatencyTrendCard } from '../observability/ObservabilityCharts';
import {
  fetchPublicStatusSnapshot,
  type PublicStatusSnapshot,
} from '../status/status-api';
import {
  AdaptiveControllerChart,
  AlgorithmScalingChart,
  BudgetMeter,
  BundleCumulativeChart,
  type AdaptiveSimPoint,
} from './PerformanceCharts';
import { PerformanceMetricCard } from './PerformanceCardBackground';
import {
  BundleTreemapCard,
  PerformanceDumbbellPlot,
  RegressionHeatmapCard,
} from './PerformanceD3Charts';
import {
  BUNDLE_MANIFEST,
  MEASUREMENT_COVERAGE_ITEMS,
  PERFORMANCE_SECTIONS,
  RECORDED_ENVIRONMENT,
  VERIFIED_BENCHMARK_COMPARISONS,
  computeSpeedupLabel,
  evaluateBaselineMetric,
  formatKb,
  formatPercentChange,
  readSharedArenaHistory,
  readSharedSuiteHistory,
  saveSharedArenaHistory,
  saveSharedSuiteHistory,
  scopeLabel,
  sourceLabel,
  useSessionWebVitals,
  type BundleAssetRecord,
  type EvaluationStatus,
  type PerformanceSectionId,
} from './performance-data';

function statusBadgeTone(
  status: EvaluationStatus,
): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'pass') return 'success';
  if (status === 'warning' || status === 'blocked') return 'warning';
  if (status === 'fail') return 'danger';
  return 'neutral';
}

function statusDisplayLabel(status: EvaluationStatus): string {
  switch (status) {
    case 'pass':
      return 'Pass';
    case 'warning':
      return 'Warning';
    case 'fail':
      return 'Fail';
    case 'blocked':
      return 'Blocked';
    default:
      return 'Unavailable';
  }
}

function formatVitalMs(value: number | null, thresholdMs: number): {
  readonly text: string;
  readonly tone: 'success' | 'warning' | 'danger' | 'neutral';
  readonly status: string;
} {
  if (value === null) {
    return { text: 'Not observed', tone: 'neutral', status: 'Not available' };
  }
  const text = value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${value} ms`;
  if (value <= thresholdMs) return { text, tone: 'success', status: 'Good' };
  if (value <= thresholdMs * 1.6) return { text, tone: 'warning', status: 'Needs work' };
  return { text, tone: 'danger', status: 'Poor' };
}

function formatCls(value: number | null): {
  readonly text: string;
  readonly tone: 'success' | 'warning' | 'danger' | 'neutral';
  readonly status: string;
} {
  if (value === null) return { text: 'Not observed', tone: 'neutral', status: 'Not available' };
  if (value <= 0.1) return { text: value.toFixed(3), tone: 'success', status: 'Good' };
  if (value <= 0.25) return { text: value.toFixed(3), tone: 'warning', status: 'Needs work' };
  return { text: value.toFixed(3), tone: 'danger', status: 'Poor' };
}

const BUNDLE_CATEGORIES: readonly { readonly value: string; readonly label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'entry', label: 'Entry' },
  { value: 'shell', label: 'Shell' },
  { value: 'worker', label: 'Workers' },
  { value: 'wasm', label: 'WASM' },
  { value: 'css', label: 'CSS' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'route', label: 'Routes' },
];

function categoryLabel(category: BundleAssetRecord['category']): string {
  switch (category) {
    case 'entry':
      return 'Entry';
    case 'shell':
      return 'Shell';
    case 'worker':
      return 'Worker';
    case 'wasm':
      return 'WASM';
    case 'css':
      return 'CSS';
    case 'vendor':
      return 'Vendor';
    default:
      return 'Route';
  }
}

export default function PerformanceStudioPage() {
  const [activeSection, setActiveSection] = useState<PerformanceSectionId>('overview');

  const isProjectScoped = useMemo(
    () =>
      typeof window !== 'undefined' &&
      /\/w\/[^/]+\/p\/[^/]+\/performance/.test(window.location.pathname),
    [],
  );

  // Adaptive batching interactive simulator (real @synclab/core AdaptiveBatchController)
  const controllerRef = useRef<AdaptiveBatchController>(
    new AdaptiveBatchController(DEFAULT_ADAPTIVE_BATCH_POLICY),
  );
  const [adaptiveSnap, setAdaptiveSnap] = useState(() => controllerRef.current.getSnapshot());
  const [adaptiveHistory, setAdaptiveHistory] = useState<readonly AdaptiveSimPoint[]>([
    {
      step: 0,
      eventLabel: 'Initial',
      batchSize: DEFAULT_ADAPTIVE_BATCH_POLICY.initialBatchSize,
      ewmaLatencyMs: null,
    },
  ]);

  const recordAdaptiveEvent = useCallback(
    (outcome: BatchOutcomeKind, latencyMs: number, eventLabel: string) => {
      const next = controllerRef.current.record({
        outcome,
        latencyMs,
        batchSize: controllerRef.current.getSnapshot().currentBatchSize,
        payloadBytes: 32 * 1024,
      });
      setAdaptiveSnap(next);
      setAdaptiveHistory((prev) => [
        ...prev.slice(-24),
        {
          step: (prev[prev.length - 1]?.step ?? 0) + 1,
          eventLabel,
          batchSize: next.currentBatchSize,
          ewmaLatencyMs: next.ewmaLatencyMs,
        },
      ]);
    },
    [],
  );

  const resetAdaptiveSim = useCallback(() => {
    controllerRef.current = new AdaptiveBatchController(DEFAULT_ADAPTIVE_BATCH_POLICY);
    setAdaptiveSnap(controllerRef.current.getSnapshot());
    setAdaptiveHistory([
      {
        step: 0,
        eventLabel: 'Initial',
        batchSize: DEFAULT_ADAPTIVE_BATCH_POLICY.initialBatchSize,
        ewmaLatencyMs: null,
      },
    ]);
  }, []);

  // Educational sequential batching calculator (defaults match verified regression tests)
  const [pendingOps, setPendingOps] = useState(1000);
  const [batchSize, setBatchSize] = useState(50);
  const [overheadMs, setOverheadMs] = useState(100);
  const [perOpMs, setPerOpMs] = useState(2);

  const batchModel = useMemo(
    () =>
      calculateSequentialBatchModel({
        pendingOperations: pendingOps,
        operationsPerBatch: batchSize,
        fixedRequestOverheadMs: overheadMs,
        processingPerOperationMs: perOpMs,
      }),
    [pendingOps, batchSize, overheadMs, perOpMs],
  );

  // Baseline regression comparator
  const [baselineVal, setBaselineVal] = useState(100);
  const [candidateVal, setCandidateVal] = useState(92);
  const [lowerIsBetter, setLowerIsBetter] = useState(true);
  const [warnThreshold, setWarnThreshold] = useState(5);
  const [failThreshold, setFailThreshold] = useState(15);

  const comparison = useMemo(
    () =>
      comparePerformanceBaselines({
        metricName: lowerIsBetter ? 'Latency (lower is better)' : 'Throughput (higher is better)',
        baselineValue: baselineVal,
        candidateValue: candidateVal,
        lowerIsBetter,
        warningRegressionPercent: warnThreshold,
        failRegressionPercent: failThreshold,
      }),
    [baselineVal, candidateVal, lowerIsBetter, warnThreshold, failThreshold],
  );

  // Bundle explorer filters
  const [bundleSearch, setBundleSearch] = useState('');
  const [bundleCategory, setBundleCategory] = useState('all');

  const filteredAssets = useMemo(() => {
    const query = bundleSearch.trim().toLowerCase();
    return BUNDLE_MANIFEST.assets.filter((asset) => {
      if (bundleCategory !== 'all' && asset.category !== bundleCategory) return false;
      if (query && !asset.file.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [bundleSearch, bundleCategory]);

  // Shared browser-session benchmark & algorithm runs
  const [arenaHistory, setArenaHistory] = useState<readonly PersistedArenaRun[]>(() =>
    readSharedArenaHistory(),
  );
  const [suiteHistory, setSuiteHistory] = useState<readonly SuiteExecutionResult[]>(() =>
    readSharedSuiteHistory(),
  );
  const [selectedAlgo, setSelectedAlgo] = useState<ArenaAlgorithmId>('g_counter_merge');
  const [algoInputSize, setAlgoInputSize] = useState(250);
  const [isRunningAlgo, setIsRunningAlgo] = useState(false);
  const [runningSuiteId, setRunningSuiteId] = useState<string | null>(null);
  const [benchError, setBenchError] = useState<string | null>(null);

  const handleRunAlgo = useCallback(async () => {
    setBenchError(null);
    setIsRunningAlgo(true);
    try {
      const sampleCount = 5;
      const warmupCount = 2;
      const targetSize = Math.max(10, Math.min(5000, algoInputSize));
      for (let w = 0; w < warmupCount; w += 1) {
        await executeArenaAlgorithm(selectedAlgo, targetSize, 42 + w);
      }
      const durations: number[] = [];
      let lastResult = await executeArenaAlgorithm(selectedAlgo, targetSize, 42);
      durations.push(lastResult.durationMs);
      for (let s = 1; s < sampleCount; s += 1) {
        lastResult = await executeArenaAlgorithm(selectedAlgo, targetSize, 42 + s);
        durations.push(lastResult.durationMs);
      }
      const dist = computeDistributionSummary(durations);
      const entryMeta = ALGORITHM_ARENA_CATALOG.find((a) => a.id === selectedAlgo);
      const medianMs = dist.median ?? lastResult.durationMs;
      const opsPerSec =
        medianMs > 0 ? Math.round((lastResult.inputSize / medianMs) * 1000) : null;
      const totalDurationMs = durations.reduce((sum, d) => sum + d, 0);
      const run: PersistedArenaRun = {
        runId: `perf-algo-${selectedAlgo}-${Date.now()}`,
        algorithmId: selectedAlgo,
        algorithmName: entryMeta?.name ?? selectedAlgo,
        algorithmVersion: lastResult.algorithmVersion,
        inputSize: lastResult.inputSize,
        seed: lastResult.seed,
        samples: sampleCount,
        warmup: warmupCount,
        durationMs: totalDurationMs,
        medianMs,
        minMs: dist.min ?? lastResult.durationMs,
        maxMs: dist.max ?? lastResult.durationMs,
        meanMs: dist.mean ?? lastResult.durationMs,
        opsPerSec,
        sampleDurationsMs: durations,
        inputFingerprint: lastResult.inputFingerprint,
        rootDigest: lastResult.rootDigest,
        outputSummary: lastResult.outputSummary,
        assertions: lastResult.assertions,
        verificationStatus: lastResult.verificationStatus,
        correctnessPassed: lastResult.correctnessPassed,
        verificationSummary: lastResult.verificationSummary,
        executedAt: new Date().toISOString(),
        source: 'browser_microbenchmark',
      };
      setArenaHistory((prev) => {
        const next = [run, ...prev].slice(0, 30);
        saveSharedArenaHistory(next);
        return next;
      });
    } catch (err) {
      setBenchError(err instanceof Error ? err.message : 'Algorithm benchmark failed.');
    } finally {
      setIsRunningAlgo(false);
    }
  }, [selectedAlgo, algoInputSize]);

  const handleRunSuite = useCallback(async (suiteId: string) => {
    const def = BUILTIN_BENCHMARK_DEFINITIONS.find((d) => d.id === suiteId);
    if (!def) return;
    setBenchError(null);
    setRunningSuiteId(suiteId);
    try {
      const result = await runBenchmarkSuite(def);
      setSuiteHistory((prev) => {
        const next = [result, ...prev].slice(0, 20);
        saveSharedSuiteHistory(next);
        return next;
      });
    } catch (err) {
      setBenchError(err instanceof Error ? err.message : 'Benchmark suite execution failed.');
    } finally {
      setRunningSuiteId(null);
    }
  }, []);

  // Browser storage & collector snapshot (client-local, non-mutating)
  const [storageObs, setStorageObs] = useState<BrowserStorageObservation | null>(null);
  const [collectorSnap, setCollectorSnap] = useState(() => clientMetricCollector.snapshot());

  useEffect(() => {
    let active = true;
    void probeBrowserStorage().then((obs) => {
      if (active) setStorageObs(obs);
    });
    return () => {
      active = false;
    };
  }, []);

  // Live API & DB probe latency shared with Observability (silent fallback if offline)
  const [statusSnapshot, setStatusSnapshot] = useState<PublicStatusSnapshot | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  useEffect(() => {
    if (activeSection !== 'vitals' && activeSection !== 'overview') return;
    if (statusSnapshot !== null) return;
    const controller = new AbortController();
    const apiBaseUrl =
      typeof import.meta !== 'undefined' &&
      import.meta.env &&
      typeof import.meta.env.VITE_API_BASE_URL === 'string' &&
      import.meta.env.VITE_API_BASE_URL.length > 0
        ? import.meta.env.VITE_API_BASE_URL
        : 'http://localhost:4000';
    let active = true;
    setStatusLoading(true);
    void fetchPublicStatusSnapshot(apiBaseUrl, '24h', controller.signal)
      .then((snap) => {
        if (active) setStatusSnapshot(snap);
      })
      .catch(() => {
        // Offline or unreachable API — keep null (never fabricate latency)
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeSection, statusSnapshot]);

  // Single-session Web Vitals via native PerformanceObserver
  const sessionVitals = useSessionWebVitals();
  const lcpInfo = formatVitalMs(sessionVitals.lcpMs, 2500);
  const fcpInfo = formatVitalMs(sessionVitals.fcpMs, 1800);
  const ttfbInfo = formatVitalMs(sessionVitals.ttfbMs, 800);
  const clsInfo = formatCls(sessionVitals.cls);

  const entryGzBytes = BUNDLE_MANIFEST.entryChunk?.gz ?? 0;
  const shellGzBytes = BUNDLE_MANIFEST.shellChunk?.gz ?? 0;
  const budgetGzBytes = BUNDLE_MANIFEST.entryBudgetGzBytes;
  const entryBudgetRemaining = Math.max(0, budgetGzBytes - entryGzBytes);
  const entryBudgetRatio = budgetGzBytes > 0 ? entryGzBytes / budgetGzBytes : 0;

  const runnableSuites = useMemo(
    () =>
      BUILTIN_BENCHMARK_DEFINITIONS.filter(
        (d) =>
          d.mode === 'local_sqlite' ||
          d.mode === 'algorithm_microbenchmark' ||
          d.mode === 'multi_device_concurrency' ||
          d.mode === 'deterministic_simulation',
      ),
    [],
  );

  return (
    <PageLayout variant="wide" className="gap-1.5 sm:gap-2">
      {/* Single-row balanced header across mobile & desktop (UI-031) */}
      <header className="flex min-h-[3.25rem] min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-[var(--border)] py-1.5 sm:min-h-[3.75rem] sm:gap-4 sm:py-2">
        <PageTitle className="min-w-0 truncate">Performance</PageTitle>
        <div className="flex shrink-0 flex-nowrap items-center gap-2">
          <Badge
            size="compact"
            tone={isProjectScoped ? 'info' : 'neutral'}
            className="hidden shrink-0 whitespace-nowrap sm:inline-flex"
          >
            {isProjectScoped ? 'Project scope' : 'Platform'}
          </Badge>
          <Popover modal={false}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="size-9 shrink-0 justify-center px-0 sm:w-auto sm:px-3"
                aria-label="Measurement environment and provenance"
              >
                <Icon name="info" size={15} className="shrink-0" />
                <span className="hidden whitespace-nowrap sm:inline">Provenance</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(calc(100vw-2rem),20rem)] space-y-2.5 text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-[var(--foreground)]">
                  Lab vs field telemetry
                </p>
                <p className="leading-relaxed text-[var(--foreground-muted)]">
                  Build sizes come directly from the current production dist manifest. SQLite
                  comparisons come from reproducible Node v24 benchmarks ({RECORDED_ENVIRONMENT.runDate}).
                  Real-user p75 Web Vitals and live PostgreSQL EXPLAIN ANALYZE remain unavailable
                  without external runners.
                </p>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-[var(--border)] pt-2 font-mono text-[11px]">
                <dt className="text-[var(--foreground-muted)]">Runtime</dt>
                <dd className="truncate text-right text-[var(--foreground)]">
                  {RECORDED_ENVIRONMENT.runtime}
                </dd>
                <dt className="text-[var(--foreground-muted)]">CPU</dt>
                <dd className="truncate text-right text-[var(--foreground)]">
                  i5-1235U (12 cores)
                </dd>
                <dt className="text-[var(--foreground-muted)]">Memory</dt>
                <dd className="truncate text-right text-[var(--foreground)]">
                  {RECORDED_ENVIRONMENT.memory}
                </dd>
                <dt className="text-[var(--foreground-muted)]">Baseline</dt>
                <dd className="truncate text-right text-[var(--foreground)]">
                  {RECORDED_ENVIRONMENT.commitBaseline}
                </dd>
              </dl>
            </PopoverContent>
          </Popover>
          <Button
            variant="primary"
            size="sm"
            loading={isRunningAlgo}
            loadingText="Running…"
            className="h-9 shrink-0 whitespace-nowrap px-3.5"
            leadingIcon={<Icon name="play" size={14} />}
            onClick={() => {
              setActiveSection('algorithms');
              void handleRunAlgo();
            }}
          >
            <span className="sm:hidden">Run</span>
            <span className="hidden sm:inline">Run benchmark</span>
          </Button>
        </div>
      </header>

      <Tabs
        value={activeSection}
        onValueChange={(value) => setActiveSection(value as PerformanceSectionId)}
        className="space-y-5"
      >
        {/* Horizontally scrollable underline tabs across all viewports */}
        <div className="relative min-w-0">
          <TabsList
            variant="underline"
            aria-label="Performance sections"
            className="scrollbar-none w-full flex-nowrap justify-start overflow-x-auto overscroll-x-contain touch-pan-x pr-6 md:pr-0"
          >
            {PERFORMANCE_SECTIONS.map((section) => (
              <TabsTrigger
                key={section.id}
                value={section.id}
                className="shrink-0 whitespace-nowrap px-3 md:px-2.5"
              >
                {section.shortLabel}
              </TabsTrigger>
            ))}
          </TabsList>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--background)] to-transparent md:hidden"
          />
        </div>

        {/* ===============================================================
            1. OVERVIEW
            =============================================================== */}
        <TabsContent value="overview" className="space-y-5">
          {/* 4 Primary KPI Cards with subtle decorative SVG backgrounds */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <PerformanceMetricCard
              title="Entry bundle · gzip"
              value={BUNDLE_MANIFEST.entryChunk ? (entryGzBytes / 1024).toFixed(2) : '—'}
              unit="kB"
              icon="package"
              variant="bundle"
              badgeLabel="Current build"
              badgeTone="info"
              footer="Bootstrap only · 2026-12-28 was 92.41 kB"
            />
            <PerformanceMetricCard
              title="SQLite · 2k inserts"
              value="4.39"
              unit="ms"
              icon="database"
              variant="database"
              badgeLabel="↗ 3.27× faster"
              badgeTone="success"
              footer="Baseline: 14.35 ms · Node tx"
            />
            <PerformanceMetricCard
              title="App shell · gzip"
              value={BUNDLE_MANIFEST.shellChunk ? (shellGzBytes / 1024).toFixed(2) : '—'}
              unit="kB"
              icon="layers"
              variant="shell"
              badgeLabel={`${BUNDLE_MANIFEST.assetCount} assets`}
              badgeTone="neutral"
              footer={`Total dist: ${formatKb(BUNDLE_MANIFEST.totalGzBytes)} gzip`}
            />
            <PerformanceMetricCard
              title="Indexed · 500 reads"
              value="16.76"
              unit="ms"
              icon="conflict"
              variant="index"
              badgeLabel="↗ 1.28× faster"
              badgeTone="success"
              footer="Baseline: 21.41 ms · Index scan"
            />
          </div>

          {/* D3-scaled Connected-Dot Performance Comparison Plot */}
          <PerformanceDumbbellPlot />

          {/* Budgets + Coverage + Environment */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <Card className="flex min-w-0 flex-col overflow-hidden p-0">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
                <h2 className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                  <Icon
                    name="shield"
                    size={15}
                    className="shrink-0 text-[var(--success-foreground)]"
                  />
                  <span className="truncate">Performance budgets</span>
                </h2>
                <Badge size="compact" tone="neutral" className="shrink-0 whitespace-nowrap">
                  3 tracked
                </Badge>
              </CardHeader>
              <CardContent className="relative z-10 flex flex-1 flex-col justify-between gap-5 p-4 sm:p-5">
                <BudgetMeter
                  label="Initial entry JS (gzip)"
                  usedDisplay={formatKb(entryGzBytes)}
                  limitDisplay="220 kB"
                  remainingDisplay={`${formatKb(entryBudgetRemaining)} remaining`}
                  ratio={entryBudgetRatio}
                  tone={entryGzBytes <= budgetGzBytes ? 'success' : 'danger'}
                  badgeText={entryGzBytes <= budgetGzBytes ? 'Within budget' : 'Exceeded'}
                />
                <BudgetMeter
                  label="SQLite 2k inserts (tx)"
                  usedDisplay="4.39 ms"
                  limitDisplay="50 ms"
                  remainingDisplay="45.61 ms remaining"
                  ratio={4.39 / 50}
                  tone="success"
                  badgeText="Within budget"
                />
                <BudgetMeter
                  label="Browser session LCP"
                  usedDisplay={lcpInfo.text}
                  limitDisplay="2.50 s"
                  remainingDisplay={
                    sessionVitals.lcpMs !== null
                      ? sessionVitals.lcpMs <= 2500
                        ? `${Math.round(2500 - sessionVitals.lcpMs)} ms headroom`
                        : 'Over target'
                      : 'Awaiting reading'
                  }
                  ratio={sessionVitals.lcpMs !== null ? sessionVitals.lcpMs / 2500 : 0}
                  tone={lcpInfo.tone}
                  badgeText={lcpInfo.status}
                />
              </CardContent>
            </Card>

            <Card className="flex min-w-0 flex-col overflow-hidden p-0">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
                <h2 className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                  <Icon
                    name="analytics"
                    size={15}
                    className="shrink-0 text-[var(--interactive-foreground)]"
                  />
                  <span className="truncate">Measurement coverage</span>
                </h2>
                <Badge size="compact" tone="neutral" className="shrink-0 whitespace-nowrap">
                  2 lab · 1 session
                </Badge>
              </CardHeader>
              <ul className="relative z-10 flex-1 divide-y divide-[var(--border)] px-4 py-1 sm:px-5">
                {MEASUREMENT_COVERAGE_ITEMS.map((item) => {
                  const dotColor =
                    item.status === 'measured'
                      ? 'bg-[var(--success-foreground)]'
                      : item.status === 'session'
                        ? 'bg-[var(--interactive-outline)]'
                        : 'bg-[var(--border-strong)]';
                  return (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className={cn('mt-1.5 size-2 shrink-0 rounded-full', dotColor)}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-[var(--foreground)]">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-[var(--foreground-muted)]">{item.scope}</p>
                        </div>
                      </div>
                      <Badge
                        size="compact"
                        tone={
                          item.status === 'measured'
                            ? 'success'
                            : item.status === 'session'
                              ? 'info'
                              : 'neutral'
                        }
                        className="shrink-0 whitespace-nowrap"
                      >
                        {item.status === 'measured'
                          ? 'Measured'
                          : item.status === 'session'
                            ? 'Session'
                            : 'Unavailable'}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            </Card>

            <Card className="flex min-w-0 flex-col overflow-hidden p-0">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
                <h2 className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                  <Icon
                    name="settings"
                    size={15}
                    className="shrink-0 text-[var(--conflict-foreground)]"
                  />
                  <span className="truncate">Measurement environment</span>
                </h2>
                <Badge size="compact" tone="neutral" className="shrink-0 whitespace-nowrap">
                  Local
                </Badge>
              </CardHeader>
              <dl className="relative z-10 flex-1 divide-y divide-[var(--border)] px-4 py-1 text-xs sm:px-5">
                {[
                  ['Runtime', RECORDED_ENVIRONMENT.runtime],
                  ['Build', 'Vite 6'],
                  ['Processor', 'Intel Core i5-1235U'],
                  ['Memory', RECORDED_ENVIRONMENT.memory],
                  ['Baseline', RECORDED_ENVIRONMENT.commitBaseline],
                  ['Source', 'Local benchmark'],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="shrink-0 text-[var(--foreground-muted)]">{label}</dt>
                    <dd className="min-w-0 truncate font-mono font-medium text-[var(--foreground)] tabular-nums">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </TabsContent>

        {/* ===============================================================
            2. BENCHMARKS
            =============================================================== */}
        <TabsContent value="benchmarks" className="space-y-5">
          {benchError ? (
            <Card className="border-[var(--danger-border)] bg-[var(--danger-bg)] p-3.5 text-xs text-[var(--danger-foreground)]">
              {benchError}
            </Card>
          ) : null}

          <Card className="overflow-hidden p-0">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                Baseline vs candidate comparisons
              </h2>
              <Badge size="compact" tone="neutral" className="shrink-0 whitespace-nowrap">
                {RECORDED_ENVIRONMENT.runDate}
              </Badge>
            </CardHeader>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Metric</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead>Baseline</TableHead>
                    <TableHead>Candidate</TableHead>
                    <TableHead>Delta</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {VERIFIED_BENCHMARK_COMPARISONS.map((row) => {
                    const evalRes = evaluateBaselineMetric(row);
                    const speedup = computeSpeedupLabel(
                      row.baselineValue,
                      row.candidateValue,
                      row.lowerIsBetter,
                    );
                    return (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="font-medium text-[var(--foreground)]">{row.label}</div>
                          <div className="text-[11px] text-[var(--foreground-muted)]">
                            {row.notes}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge size="compact" tone="neutral" className="whitespace-nowrap">
                            {scopeLabel(row.scope)}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {row.baselineDisplay}
                        </TableCell>
                        <TableCell className="font-mono text-xs font-semibold tabular-nums">
                          {row.candidateDisplay}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {speedup && row.unit === 'ms'
                            ? speedup
                            : evalRes
                              ? formatPercentChange(evalRes.relativeDeltaPercent)
                              : '—'}
                        </TableCell>
                        <TableCell className="text-xs text-[var(--foreground-muted)]">
                          {sourceLabel(row.source)}
                        </TableCell>
                        <TableCell>
                          <Badge size="compact" tone={statusBadgeTone(row.status)}>
                            {statusDisplayLabel(row.status)}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-[var(--border)] md:hidden">
              {VERIFIED_BENCHMARK_COMPARISONS.map((row) => {
                const evalRes = evaluateBaselineMetric(row);
                const speedup = computeSpeedupLabel(
                  row.baselineValue,
                  row.candidateValue,
                  row.lowerIsBetter,
                );
                return (
                  <li key={row.id} className="space-y-2 px-4 py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 text-xs font-semibold text-[var(--foreground)]">
                        {row.label}
                      </span>
                      <Badge
                        size="compact"
                        tone={statusBadgeTone(row.status)}
                        className="shrink-0 whitespace-nowrap"
                      >
                        {statusDisplayLabel(row.status)}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="block text-[11px] text-[var(--foreground-muted)]">
                          Baseline
                        </span>
                        <span className="font-mono tabular-nums">{row.baselineDisplay}</span>
                      </div>
                      <div>
                        <span className="block text-[11px] text-[var(--foreground-muted)]">
                          Candidate
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {row.candidateDisplay}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--foreground-muted)]">
                      <span>
                        {scopeLabel(row.scope)} · {sourceLabel(row.source)}
                      </span>
                      <span className="font-mono font-medium text-[var(--foreground)] tabular-nums">
                        {speedup && row.unit === 'ms'
                          ? speedup
                          : evalRes
                            ? formatPercentChange(evalRes.relativeDeltaPercent)
                            : '—'}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          {/* Browser Benchmark Suite Runner (shared localStorage history with /benchmarks) */}
          <Card className="overflow-hidden p-0">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                In-browser suite runners
              </h2>
              <Badge size="compact" tone="info" className="shrink-0 whitespace-nowrap">
                Isolated memory
              </Badge>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
              {runnableSuites.map((def) => (
                <div
                  key={def.id}
                  className="flex min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3.5"
                >
                  <div className="space-y-1">
                    <p className="text-sm leading-snug font-semibold text-[var(--foreground)]">
                      {def.name}
                    </p>
                    <p className="text-xs text-[var(--foreground-muted)]">
                      {def.workload.operationCount.toLocaleString()} ops ·{' '}
                      {def.workload.deviceCount}{' '}
                      {def.workload.deviceCount === 1 ? 'device' : 'devices'}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={runningSuiteId === def.id}
                    loadingText="Running…"
                    disabled={runningSuiteId !== null && runningSuiteId !== def.id}
                    className="w-full justify-center"
                    onClick={() => void handleRunSuite(def.id)}
                  >
                    Run suite
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>

          {suiteHistory.length > 0 ? (
            <Card className="overflow-hidden p-0">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
                <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                  Recent suite runs
                </h2>
                <Badge size="compact" tone="neutral">
                  {suiteHistory.length}
                </Badge>
              </CardHeader>
              <ul className="divide-y divide-[var(--border)]">
                {suiteHistory.slice(0, 8).map((run) => (
                  <li
                    key={run.runId}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs sm:px-6"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate font-mono font-medium text-[var(--foreground)]">
                        {run.suiteId}
                      </p>
                      <p className="truncate text-[11px] text-[var(--foreground-muted)]">
                        {run.runnerLabel} · {run.operationsProcessed.toLocaleString()} ops
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2.5">
                      <span className="font-mono font-semibold text-[var(--foreground)] whitespace-nowrap tabular-nums">
                        {run.durationMs.toFixed(1)} ms
                      </span>
                      <Badge
                        size="compact"
                        tone={run.correctnessPassed ? 'success' : 'danger'}
                        className="whitespace-nowrap"
                      >
                        {run.correctnessPassed ? 'Verified' : 'Failed'}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </TabsContent>

        {/* ===============================================================
            3. BUNDLE ANALYSIS
            =============================================================== */}
        <TabsContent value="bundles" className="space-y-5">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="p-4 sm:p-5">
              <span className="text-xs font-medium text-[var(--foreground-muted)]">
                Initial entry (raw / gz)
              </span>
              <p className="mt-2 font-mono text-xl font-bold tabular-nums">
                {BUNDLE_MANIFEST.entryChunk ? formatKb(BUNDLE_MANIFEST.entryChunk.gz) : '—'}
              </p>
              <p className="mt-1 font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                {BUNDLE_MANIFEST.entryChunk ? formatKb(BUNDLE_MANIFEST.entryChunk.raw) : '—'} raw
              </p>
            </Card>
            <Card className="p-4 sm:p-5">
              <span className="text-xs font-medium text-[var(--foreground-muted)]">
                Application shell (gz)
              </span>
              <p className="mt-2 font-mono text-xl font-bold tabular-nums">
                {BUNDLE_MANIFEST.shellChunk ? formatKb(BUNDLE_MANIFEST.shellChunk.gz) : '—'}
              </p>
              <p className="mt-1 font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                {BUNDLE_MANIFEST.shellChunk ? formatKb(BUNDLE_MANIFEST.shellChunk.raw) : '—'} raw
              </p>
            </Card>
            <Card className="p-4 sm:p-5">
              <span className="text-xs font-medium text-[var(--foreground-muted)]">
                Total distribution (gz)
              </span>
              <p className="mt-2 font-mono text-xl font-bold tabular-nums">
                {formatKb(BUNDLE_MANIFEST.totalGzBytes)}
              </p>
              <p className="mt-1 font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                {formatKb(BUNDLE_MANIFEST.totalRawBytes)} raw
              </p>
            </Card>
            <Card className="p-4 sm:p-5">
              <span className="text-xs font-medium text-[var(--foreground-muted)]">
                Production assets
              </span>
              <p className="mt-2 font-mono text-xl font-bold tabular-nums">
                {BUNDLE_MANIFEST.assetCount}
              </p>
              <p className="mt-1 text-xs text-[var(--foreground-muted)]">
                Includes lazy workers &amp; WASM
              </p>
            </Card>
          </div>

          <BundleTreemapCard />

          <BundleCumulativeChart />

          <Card className="overflow-hidden p-0">
            <CardHeader className="flex flex-col gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">Chunk inspector</h2>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  aria-label="Search bundle chunks"
                  placeholder="Filter by filename…"
                  value={bundleSearch}
                  onChange={(e) => setBundleSearch(e.target.value)}
                  className="w-full sm:w-52"
                />
                <Select
                  aria-label="Filter bundle category"
                  value={bundleCategory}
                  onValueChange={setBundleCategory}
                  options={BUNDLE_CATEGORIES}
                  className="w-full sm:w-36"
                />
              </div>
            </CardHeader>

            {filteredAssets.length === 0 ? (
              <EmptyState
                icon="search"
                title="No matching chunks"
                description="Try clearing the search query or selecting another category."
                className="m-4 sm:m-6"
              />
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Asset</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Raw</TableHead>
                        <TableHead>Gzip</TableHead>
                        <TableHead>Ratio</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredAssets.slice(0, 35).map((asset) => {
                        const ratio = asset.raw > 0 ? (asset.gz / asset.raw) * 100 : 0;
                        return (
                          <TableRow key={asset.file}>
                            <TableCell className="font-mono text-xs">{asset.file}</TableCell>
                            <TableCell>
                              <Badge size="compact" tone="neutral">
                                {categoryLabel(asset.category)}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-mono text-xs tabular-nums">
                              {formatKb(asset.raw)}
                            </TableCell>
                            <TableCell className="font-mono text-xs font-semibold tabular-nums">
                              {formatKb(asset.gz)}
                            </TableCell>
                            <TableCell className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                              {ratio.toFixed(1)}%
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                <ul className="divide-y divide-[var(--border)] md:hidden">
                  {filteredAssets.slice(0, 25).map((asset) => (
                    <li key={asset.file} className="space-y-1.5 px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate font-mono text-xs font-medium text-[var(--foreground)]">
                          {asset.file}
                        </span>
                        <Badge size="compact" tone="neutral" className="shrink-0">
                          {categoryLabel(asset.category)}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-[var(--foreground-muted)] tabular-nums">
                        <span>Raw {formatKb(asset.raw)}</span>
                        <span className="font-semibold text-[var(--foreground)]">
                          Gzip {formatKb(asset.gz)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </TabsContent>

        {/* ===============================================================
            4. ADAPTIVE BATCHING
            =============================================================== */}
        <TabsContent value="batching" className="space-y-5">
          <AdaptiveControllerChart
            history={adaptiveHistory}
            targetLatencyMs={DEFAULT_ADAPTIVE_BATCH_POLICY.targetLatencyMs}
          />

          <Card className="overflow-hidden p-0">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
              <h2 className="min-w-0 truncate text-sm font-semibold tracking-[-0.02em] text-[var(--foreground)] sm:text-base">
                <span className="sm:hidden">Adaptive simulator</span>
                <span className="hidden sm:inline">AdaptiveBatchController simulator</span>
              </h2>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 whitespace-nowrap"
                onClick={resetAdaptiveSim}
              >
                Reset
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] p-3">
                  <p className="text-[11px] text-[var(--foreground-muted)]">Current batch</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                    {adaptiveSnap.currentBatchSize} ops
                  </p>
                </div>
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] p-3">
                  <p className="text-[11px] text-[var(--foreground-muted)]">EWMA latency</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                    {adaptiveSnap.ewmaLatencyMs !== null
                      ? `${adaptiveSnap.ewmaLatencyMs.toFixed(0)} ms`
                      : '—'}
                  </p>
                </div>
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] p-3">
                  <p className="text-[11px] text-[var(--foreground-muted)]">Congestion cuts</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                    {adaptiveSnap.congestionEvents}
                  </p>
                </div>
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] p-3">
                  <p className="text-[11px] text-[var(--foreground-muted)]">Ignored auth/val</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                    {adaptiveSnap.ignoredNonCongestionErrors}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <Button
                  size="sm"
                  variant="outline"
                  className="justify-center whitespace-nowrap"
                  onClick={() => recordAdaptiveEvent('success', 110, 'Fast 110ms')}
                >
                  <span className="sm:hidden">Fast · 110ms</span>
                  <span className="hidden sm:inline">Fast success (110ms)</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="justify-center whitespace-nowrap"
                  onClick={() => recordAdaptiveEvent('success', 560, 'Slow 560ms')}
                >
                  <span className="sm:hidden">Slow · 560ms</span>
                  <span className="hidden sm:inline">Slow success (560ms)</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="justify-center whitespace-nowrap"
                  onClick={() => recordAdaptiveEvent('retryable_congestion', 480, 'Congestion')}
                >
                  Congestion
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="justify-center whitespace-nowrap"
                  onClick={() => recordAdaptiveEvent('timeout', 2000, 'Timeout')}
                >
                  Timeout
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="justify-center whitespace-nowrap"
                  aria-label="Auth error (ignored)"
                  onClick={() => recordAdaptiveEvent('authorization_error', 85, 'Auth error')}
                >
                  <span className="sm:hidden">Auth error</span>
                  <span className="hidden sm:inline">Auth error (ignored)</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="justify-center whitespace-nowrap"
                  aria-label="Validation (ignored)"
                  onClick={() => recordAdaptiveEvent('validation_error', 65, 'Validation')}
                >
                  <span className="sm:hidden">Validation</span>
                  <span className="hidden sm:inline">Validation (ignored)</span>
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="overflow-hidden p-0">
            <CardHeader className="border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                Sequential batching model
              </h2>
            </CardHeader>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Pending operations</span>
                  <Input
                    type="number"
                    min={0}
                    max={100000}
                    value={pendingOps}
                    onChange={(e) => setPendingOps(Number(e.target.value) || 0)}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Operations per batch</span>
                  <Input
                    type="number"
                    min={1}
                    max={1000}
                    value={batchSize}
                    onChange={(e) => setBatchSize(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Fixed overhead (ms)</span>
                  <Input
                    type="number"
                    min={0}
                    max={10000}
                    value={overheadMs}
                    onChange={(e) => setOverheadMs(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Processing / op (ms)</span>
                  <Input
                    type="number"
                    min={0}
                    max={1000}
                    value={perOpMs}
                    onChange={(e) => setPerOpMs(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Individual</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {(batchModel.individualTotalMs / 1000).toFixed(2)} s
                  </div>
                </div>
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Batched</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {(batchModel.batchedTotalMs / 1000).toFixed(2)} s
                  </div>
                </div>
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Speedup</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {batchModel.speedupFactor.toFixed(1)}×
                  </div>
                </div>
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Time saved</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {batchModel.timeReductionPercent.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Requests avoided</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {batchModel.requestsAvoided}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ===============================================================
            5. STORAGE & CACHE
            =============================================================== */}
        <TabsContent value="storage" className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card className="overflow-hidden p-0">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
                <h2 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
                  <span className="sm:hidden">Origin storage</span>
                  <span className="hidden sm:inline">Browser origin storage (OPFS)</span>
                </h2>
                <Badge
                  size="compact"
                  tone={storageObs?.opfsSupported ? 'success' : 'neutral'}
                  className="shrink-0 whitespace-nowrap"
                >
                  {storageObs?.opfsSupported ? 'OPFS ready' : 'Unavailable'}
                </Badge>
              </CardHeader>
              <dl className="divide-y divide-[var(--border)] px-4 py-1 text-xs sm:px-5">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-[var(--foreground-muted)]">Estimated used</dt>
                  <dd className="shrink-0 font-mono whitespace-nowrap tabular-nums">
                    {storageObs?.usedBytes !== null && storageObs?.usedBytes !== undefined
                      ? formatByteSize(storageObs.usedBytes)
                      : 'Not reported'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-[var(--foreground-muted)]">Estimated quota</dt>
                  <dd className="shrink-0 font-mono whitespace-nowrap tabular-nums">
                    {storageObs?.quotaBytes !== null && storageObs?.quotaBytes !== undefined
                      ? formatByteSize(storageObs.quotaBytes)
                      : 'Not reported'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-[var(--foreground-muted)]">SQLite worker support</dt>
                  <dd className="shrink-0 font-mono whitespace-nowrap">
                    {storageObs?.sqliteWorkerSupported ? 'Supported' : 'Unsupported'}
                  </dd>
                </div>
              </dl>
            </Card>

            <Card className="overflow-hidden p-0">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
                <h2 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
                  <span className="sm:hidden">Telemetry collector</span>
                  <span className="hidden sm:inline">Client telemetry collector</span>
                </h2>
                <Button
                  size="sm"
                  variant="ghost"
                  className="shrink-0 whitespace-nowrap"
                  onClick={() => setCollectorSnap(clientMetricCollector.snapshot())}
                >
                  Refresh
                </Button>
              </CardHeader>
              <dl className="divide-y divide-[var(--border)] px-4 py-1 text-xs sm:px-5">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-[var(--foreground-muted)]">Active metric series</dt>
                  <dd className="shrink-0 font-mono whitespace-nowrap tabular-nums">
                    {collectorSnap.seriesCount} / {collectorSnap.maxSeries}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-[var(--foreground-muted)]">Rejected dimensions</dt>
                  <dd className="shrink-0 font-mono whitespace-nowrap tabular-nums">
                    {collectorSnap.rejectedDimensions}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-[var(--foreground-muted)]">Node SQLite stmt hit rate</dt>
                  <dd className="font-mono tabular-nums">99.86% (lab)</dd>
                </div>
              </dl>
            </Card>
          </div>

          <Card className="overflow-hidden p-0">
            <CardHeader className="border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                Bounded cache policy registry
              </h2>
            </CardHeader>
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Policy ID</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead>Max entries</TableHead>
                    <TableHead>Source of truth</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {CACHE_POLICY_REGISTRY.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs">{p.id}</TableCell>
                      <TableCell className="text-xs">{p.scope}</TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {p.maxEntries}
                      </TableCell>
                      <TableCell className="text-xs">{p.durableSourceOfTruth}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="divide-y divide-[var(--border)] md:hidden">
              {CACHE_POLICY_REGISTRY.map((p) => (
                <li key={p.id} className="space-y-1.5 px-4 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-mono text-xs font-semibold">
                      {p.id}
                    </span>
                    <Badge size="compact" tone="neutral" className="shrink-0 font-mono">
                      max {p.maxEntries}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-[var(--foreground-muted)]">{p.scope}</p>
                </li>
              ))}
            </ul>
          </Card>
        </TabsContent>

        {/* ===============================================================
            6. ALGORITHMS
            =============================================================== */}
        <TabsContent value="algorithms" className="space-y-5">
          <Card className="overflow-hidden p-0">
            <CardHeader className="flex flex-col gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                Browser microbenchmark runner
              </h2>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Select
                  aria-label="Select algorithm"
                  value={selectedAlgo}
                  onValueChange={(v) => setSelectedAlgo(v as ArenaAlgorithmId)}
                  options={ALGORITHM_ARENA_CATALOG.map((a) => ({ value: a.id, label: a.name }))}
                  className="w-full sm:w-56"
                />
                <Input
                  type="number"
                  min={10}
                  max={5000}
                  aria-label="Input size"
                  value={algoInputSize}
                  onChange={(e) => setAlgoInputSize(Number(e.target.value) || 10)}
                  className="w-full sm:w-28"
                />
                <Button
                  size="sm"
                  variant="primary"
                  loading={isRunningAlgo}
                  loadingText="Running…"
                  onClick={() => void handleRunAlgo()}
                >
                  Run
                </Button>
              </div>
            </CardHeader>
            {benchError ? (
              <div className="px-4 py-2 text-xs text-[var(--danger-foreground)] sm:px-6">
                {benchError}
              </div>
            ) : null}
          </Card>

          <AlgorithmScalingChart runs={arenaHistory} />

          <Card className="overflow-hidden p-0">
            <CardHeader className="border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                Implementation complexity registry
              </h2>
            </CardHeader>
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Algorithm / structure</TableHead>
                    <TableHead>Application</TableHead>
                    <TableHead>Complexity</TableHead>
                    <TableHead>Package</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {PHASE_37_ALGORITHM_COMPLEXITY_TABLE.map((entry) => (
                    <TableRow key={entry.algorithm}>
                      <TableCell className="text-xs font-medium">{entry.algorithm}</TableCell>
                      <TableCell className="text-xs">{entry.application}</TableCell>
                      <TableCell className="font-mono text-xs">{entry.actualComplexity}</TableCell>
                      <TableCell className="font-mono text-xs">{entry.packageRef}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="divide-y divide-[var(--border)] md:hidden">
              {PHASE_37_ALGORITHM_COMPLEXITY_TABLE.map((entry) => (
                <li key={entry.algorithm} className="space-y-1.5 px-4 py-3.5">
                  <p className="break-words text-xs leading-snug font-semibold text-[var(--foreground)]">
                    {entry.algorithm}
                  </p>
                  <p className="text-[11px] text-[var(--foreground-muted)]">{entry.application}</p>
                  <div className="flex flex-col items-start gap-1.5 pt-0.5">
                    <code className="break-words font-mono text-[11px] text-[var(--foreground)]">
                      {entry.actualComplexity}
                    </code>
                    <Badge
                      size="compact"
                      tone="neutral"
                      className="max-w-full truncate font-mono whitespace-nowrap"
                    >
                      {entry.packageRef}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </TabsContent>

        {/* ===============================================================
            7. WEB VITALS
            =============================================================== */}
        <TabsContent value="vitals" className="space-y-5">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { label: 'LCP', target: '<= 2.5 s', info: lcpInfo },
              { label: 'FCP', target: '<= 1.8 s', info: fcpInfo },
              { label: 'CLS', target: '<= 0.1', info: clsInfo },
              { label: 'TTFB', target: '<= 800 ms', info: ttfbInfo },
              {
                label: 'INP',
                target: '<= 200 ms',
                info: { text: 'Not measured', tone: 'neutral' as const, status: 'Not available' },
              },
            ].map((item) => (
              <Card key={item.label} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--foreground-muted)]">
                    {item.label}
                  </span>
                  <Badge size="compact" tone={item.info.tone} className="whitespace-nowrap">
                    {item.info.status}
                  </Badge>
                </div>
                <p className="mt-2 font-mono text-xl font-bold tabular-nums">{item.info.text}</p>
                <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                  Target {item.target} · Session
                </p>
              </Card>
            ))}
          </div>

          <LatencyTrendCard
            apiSeries={statusSnapshot?.apiLatencySeries ?? []}
            dbSeries={statusSnapshot?.dbLatencySeries ?? []}
            range="24h"
            loading={statusLoading}
            windowLabel="Last 24 hours"
          />
        </TabsContent>

        {/* ===============================================================
            8. REGRESSIONS
            =============================================================== */}
        <TabsContent value="regressions" className="space-y-5">
          <RegressionHeatmapCard />

          <Card className="overflow-hidden p-0">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                Baseline regression comparator
              </h2>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setLowerIsBetter((v) => !v)}
              >
                {lowerIsBetter ? 'Lower is better' : 'Higher is better'}
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Baseline value</span>
                  <Input
                    type="number"
                    min={0}
                    value={baselineVal}
                    onChange={(e) => setBaselineVal(Number(e.target.value) || 0)}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Candidate value</span>
                  <Input
                    type="number"
                    min={0}
                    value={candidateVal}
                    onChange={(e) => setCandidateVal(Number(e.target.value) || 0)}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Warning (%)</span>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={warnThreshold}
                    onChange={(e) => setWarnThreshold(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Fail (%)</span>
                  <Input
                    type="number"
                    min={1}
                    max={500}
                    value={failThreshold}
                    onChange={(e) => setFailThreshold(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
              </div>
              <div
                className={cn(
                  'flex flex-wrap items-center gap-2.5 rounded-[var(--radius-panel)] border p-3.5 text-xs',
                  comparison.status === 'pass'
                    ? 'border-[var(--success-border)] bg-[var(--success-bg)]/40'
                    : comparison.status === 'fail'
                      ? 'border-[var(--danger-border)] bg-[var(--danger-bg)]/40'
                      : 'border-[var(--warning-border)] bg-[var(--warning-bg)]/40',
                )}
              >
                <Badge tone={statusBadgeTone(comparison.status)}>
                  {statusDisplayLabel(comparison.status)}
                </Badge>
                <span className="font-mono text-[var(--foreground)]">{comparison.reason}</span>
              </div>
            </CardContent>
          </Card>

          <Card className="overflow-hidden p-0">
            <CardHeader className="border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                Configured performance budgets
              </h2>
            </CardHeader>
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Budget</TableHead>
                    <TableHead>Target</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead>Notes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {PHASE_37_PERFORMANCE_BUDGETS.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="text-xs font-medium">{b.metric}</TableCell>
                      <TableCell className="font-mono text-xs">{b.target}</TableCell>
                      <TableCell>
                        <Badge size="compact" tone="neutral">
                          {b.kind}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-[var(--foreground-secondary)]">
                        {b.notes}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="divide-y divide-[var(--border)] md:hidden">
              {PHASE_37_PERFORMANCE_BUDGETS.map((b) => (
                <li key={b.id} className="space-y-1.5 px-4 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--foreground)]">
                      {b.metric}
                    </span>
                    <Badge size="compact" tone="neutral" className="shrink-0">
                      {b.kind}
                    </Badge>
                  </div>
                  <p className="font-mono text-xs text-[var(--foreground)]">{b.target}</p>
                  <p className="text-[11px] text-[var(--foreground-muted)]">{b.notes}</p>
                </li>
              ))}
            </ul>
          </Card>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
