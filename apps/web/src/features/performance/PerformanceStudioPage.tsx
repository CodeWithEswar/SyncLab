import { useMemo, useState } from 'react';
import {
  CACHE_POLICY_REGISTRY,
  PHASE_37_ALGORITHM_COMPLEXITY_TABLE,
  PHASE_37_PERFORMANCE_BUDGETS,
  calculateSequentialBatchModel,
  comparePerformanceBaselines,
} from '@synclab/core';
import {
  Alert,
  Badge,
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

const MEASURED_RESULTS = [
  {
    metric: 'Initial entry JS chunk (index-*.js, raw)',
    baseline: '862.45 kB',
    candidate: '307.44 kB',
    delta: '-64.4% (vendor split)',
    status: 'pass' as const,
  },
  {
    metric: 'Initial entry JS chunk (index-*.js, gzip)',
    baseline: '251.66 kB',
    candidate: '92.41 kB',
    delta: '-63.3% (<= 220 kB budget)',
    status: 'pass' as const,
  },
  {
    metric: 'Total dist assets (raw / gzip)',
    baseline: '2184.73 kB / 671.28 kB',
    candidate: '2205.47 kB / 677.09 kB',
    delta: '+0.95% (HTTP cache + /performance)',
    status: 'pass' as const,
  },
  {
    metric: 'node:sqlite 2,000 inserts (tx, microbenchmark)',
    baseline: '14.35 ms',
    candidate: '4.39 ms',
    delta: '3.27× faster',
    status: 'pass' as const,
  },
  {
    metric: 'node:sqlite 500 selects (indexed, microbenchmark)',
    baseline: '21.41 ms',
    candidate: '16.76 ms',
    delta: '1.28× faster',
    status: 'pass' as const,
  },
  {
    metric: 'NodeSqliteAdapter 2,000 validated inserts (median, 5 trials)',
    baseline: 'not captured',
    candidate: '64.41 ms (2,198 hits / 3 misses)',
    delta: '0.032 ms / op (Zod-dominated)',
    status: 'pass' as const,
  },
  {
    metric: 'Live PostgreSQL EXPLAIN ANALYZE / Field Web Vitals',
    baseline: 'unavailable',
    candidate: 'unavailable',
    delta: 'external infra required',
    status: 'blocked' as const,
  },
] as const;

export default function PerformanceStudioPage() {
  const [pendingOps, setPendingOps] = useState(1000);
  const [batchSize, setBatchSize] = useState(50);
  const [overheadMs, setOverheadMs] = useState(100);
  const [perOpMs, setPerOpMs] = useState(2);

  const [baselineVal, setBaselineVal] = useState(100);
  const [candidateVal, setCandidateVal] = useState(92);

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

  const comparison = useMemo(
    () =>
      comparePerformanceBaselines({
        metricName: 'Latency (lower is better)',
        baselineValue: baselineVal,
        candidateValue: candidateVal,
        lowerIsBetter: true,
      }),
    [baselineVal, candidateVal],
  );

  return (
    <PageLayout>
      <PageHeader
        title="Performance Intelligence Studio"
        description="Verified Phase 37 baseline vs candidate measurements, bundle budgets, bounded cache policies, adaptive batching model, and regression checks. No fabricated performance scores."
        status={<Badge tone="info">Lab verified</Badge>}
      />

      <Alert
        tone="warning"
        title="Lab measurements vs field telemetry"
        description="Displayed figures come from local Node v24.18.0 and Vite 6 production builds (Windows x64, i5-1235U, 15.68 GB RAM). Real-user Web Vitals (LCP, INP, CLS) and live PostgreSQL EXPLAIN ANALYZE remain blocked until external runners are available."
      />

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList aria-label="Performance Intelligence Studio sections">
          <TabsTrigger value="overview">Overview &amp; Baselines</TabsTrigger>
          <TabsTrigger value="batching">Adaptive Batching</TabsTrigger>
          <TabsTrigger value="caches">Caches &amp; Regression</TabsTrigger>
          <TabsTrigger value="algorithms">Algorithms</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Measured Before &amp; After (Phase 37)
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Metric</TableHead>
                    <TableHead>Baseline</TableHead>
                    <TableHead>Candidate</TableHead>
                    <TableHead>Delta</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {MEASURED_RESULTS.map((row) => (
                    <TableRow key={row.metric}>
                      <TableCell className="text-xs font-medium">{row.metric}</TableCell>
                      <TableCell className="font-mono text-xs">{row.baseline}</TableCell>
                      <TableCell className="font-mono text-xs">{row.candidate}</TableCell>
                      <TableCell className="font-mono text-xs">{row.delta}</TableCell>
                      <TableCell>
                        <Badge tone={row.status === 'pass' ? 'success' : 'warning'}>
                          {row.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Phase 37 Performance Budgets
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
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
                        <Badge tone="neutral">{b.kind}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-[var(--foreground-secondary)]">
                        {b.notes}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="batching" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Interactive Sequential Batching Model
              </h2>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <p className="text-xs text-[var(--foreground-secondary)]">
                Educational sequential-request model only. Excludes concurrency, contention,
                serialization, payload limits, retries, and database transaction overhead.
              </p>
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
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Individual</div>
                  <div className="mt-1 font-mono text-lg font-semibold">
                    {(batchModel.individualTotalMs / 1000).toFixed(2)} s
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Batched</div>
                  <div className="mt-1 font-mono text-lg font-semibold">
                    {(batchModel.batchedTotalMs / 1000).toFixed(2)} s
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Speedup</div>
                  <div className="mt-1 font-mono text-lg font-semibold">
                    {batchModel.speedupFactor.toFixed(1)}×
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Time saved</div>
                  <div className="mt-1 font-mono text-lg font-semibold">
                    {batchModel.timeReductionPercent.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Requests avoided</div>
                  <div className="mt-1 font-mono text-lg font-semibold">
                    {batchModel.requestsAvoided}
                  </div>
                </div>
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="caches" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Bounded Cache Policy Registry
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Policy ID</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead>Max Entries</TableHead>
                    <TableHead>Source of Truth</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {CACHE_POLICY_REGISTRY.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs">{p.id}</TableCell>
                      <TableCell className="text-xs">{p.scope}</TableCell>
                      <TableCell className="font-mono text-xs">{p.maxEntries}</TableCell>
                      <TableCell className="text-xs">{p.durableSourceOfTruth}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Baseline Regression Comparator
              </h2>
            </PanelHeader>
            <PanelBody className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Baseline latency (ms)</span>
                  <Input
                    type="number"
                    min={0}
                    value={baselineVal}
                    onChange={(e) => setBaselineVal(Number(e.target.value) || 0)}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Candidate latency (ms)</span>
                  <Input
                    type="number"
                    min={0}
                    value={candidateVal}
                    onChange={(e) => setCandidateVal(Number(e.target.value) || 0)}
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge
                  tone={
                    comparison.status === 'pass'
                      ? 'success'
                      : comparison.status === 'fail'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {comparison.status}
                </Badge>
                <span className="font-mono">{comparison.reason}</span>
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="algorithms" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Actual Implementation Complexity Table
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Algorithm / Structure</TableHead>
                    <TableHead>Application</TableHead>
                    <TableHead>Actual Complexity</TableHead>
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
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
