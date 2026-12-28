/**
 * Performance budgets, safe baseline comparison, and honest algorithm complexity registry.
 * Never fabricates performance scores or divides by zero denominators (PERF-003, PERF-025).
 */

export type PerformanceBudgetStatus = 'pass' | 'warning' | 'fail' | 'blocked' | 'unavailable';

export interface PerformanceBudgetDefinition {
  readonly id: string;
  readonly metric: string;
  readonly target: string;
  readonly unit: string;
  readonly kind: 'field' | 'lab' | 'invariant';
  readonly notes: string;
}

export const PHASE_37_PERFORMANCE_BUDGETS: readonly PerformanceBudgetDefinition[] = [
  {
    id: 'web-lcp',
    metric: 'Largest Contentful Paint (LCP)',
    target: '<= 2.5 s',
    unit: 'ms',
    kind: 'field',
    notes: 'Requires real-user/field telemetry or Lighthouse browser runner (BLOCKED locally).',
  },
  {
    id: 'web-inp',
    metric: 'Interaction to Next Paint (INP)',
    target: '<= 200 ms',
    unit: 'ms',
    kind: 'field',
    notes: 'Requires interactive browser field data (BLOCKED locally).',
  },
  {
    id: 'web-cls',
    metric: 'Cumulative Layout Shift (CLS)',
    target: '<= 0.1',
    unit: 'score',
    kind: 'field',
    notes: 'Requires browser layout shift instrumentation (BLOCKED locally).',
  },
  {
    id: 'sqlite-mutation-p95',
    metric: 'Local SQLite mutation batch (2,000 inserts in tx)',
    target: '<= 50 ms',
    unit: 'ms',
    kind: 'lab',
    notes: 'Measured in Node v24 node:sqlite with bounded prepared-statement reuse.',
  },
  {
    id: 'api-read-p95',
    metric: 'Common API read p95',
    target: '<= 200 ms',
    unit: 'ms',
    kind: 'lab',
    notes: 'Requires live Fastify + PostgreSQL deployment for authoritative measurement.',
  },
  {
    id: 'entry-bundle-gz',
    metric: 'Initial entry JS chunk (gzipped)',
    target: '<= 220 kB',
    unit: 'bytes',
    kind: 'lab',
    notes: 'Verified automatically by scripts/check-performance.mjs (pnpm check:perf).',
  },
  {
    id: 'dup-effects',
    metric: 'Duplicate authoritative effects (within retention)',
    target: '0',
    unit: 'count',
    kind: 'invariant',
    notes: 'Preserved by transactional idempotency keys & receipts.',
  },
  {
    id: 'dup-coordinators',
    metric: 'Duplicate sync coordinators per scope',
    target: '0',
    unit: 'count',
    kind: 'invariant',
    notes: 'Preserved by single-owner provider & lease fencing.',
  },
] as const;

export interface BaselineComparisonInput {
  readonly metricName: string;
  readonly baselineValue: number;
  readonly candidateValue: number;
  readonly lowerIsBetter: boolean;
  readonly warningRegressionPercent?: number | undefined;
  readonly failRegressionPercent?: number | undefined;
}

export interface BaselineComparisonResult {
  readonly metricName: string;
  readonly status: PerformanceBudgetStatus;
  readonly absoluteDelta: number;
  readonly relativeDeltaPercent: number | null;
  readonly reason: string;
}

/**
 * Compares compatible baseline and candidate measurements safely.
 * Zero or non-finite baselines return `unavailable` rather than dividing by zero.
 */
export function comparePerformanceBaselines(
  input: BaselineComparisonInput,
): BaselineComparisonResult {
  if (
    !Number.isFinite(input.baselineValue) ||
    !Number.isFinite(input.candidateValue) ||
    input.baselineValue <= 0
  ) {
    return {
      metricName: input.metricName,
      status: 'unavailable',
      absoluteDelta: 0,
      relativeDeltaPercent: null,
      reason: 'Baseline must be a finite value greater than zero.',
    };
  }

  const warnPct = input.warningRegressionPercent ?? 5;
  const failPct = input.failRegressionPercent ?? 15;
  const absoluteDelta = Math.round((input.candidateValue - input.baselineValue) * 100) / 100;
  const rawPct = ((input.candidateValue - input.baselineValue) / input.baselineValue) * 100;
  const relativeDeltaPercent = Math.round(rawPct * 100) / 100;

  // Positive regressionPct always means "worse".
  const regressionPct = input.lowerIsBetter ? relativeDeltaPercent : -relativeDeltaPercent;

  if (regressionPct >= failPct) {
    return {
      metricName: input.metricName,
      status: 'fail',
      absoluteDelta,
      relativeDeltaPercent,
      reason: `Regression ${regressionPct.toFixed(2)}% exceeds critical threshold (${failPct}%).`,
    };
  }
  if (regressionPct >= warnPct) {
    return {
      metricName: input.metricName,
      status: 'warning',
      absoluteDelta,
      relativeDeltaPercent,
      reason: `Regression ${regressionPct.toFixed(2)}% exceeds warning threshold (${warnPct}%).`,
    };
  }
  return {
    metricName: input.metricName,
    status: 'pass',
    absoluteDelta,
    relativeDeltaPercent,
    reason:
      regressionPct < 0
        ? `Improved by ${Math.abs(regressionPct).toFixed(2)}%.`
        : 'Within configured regression tolerance.',
  };
}

export interface AlgorithmComplexityEntry {
  readonly algorithm: string;
  readonly application: string;
  readonly actualComplexity: string;
  readonly packageRef: string;
}

export const PHASE_37_ALGORITHM_COMPLEXITY_TABLE: readonly AlgorithmComplexityEntry[] = [
  {
    algorithm: 'BoundedLruCache (Map insertion order)',
    application: 'Derived-data LRU + TTL caching',
    actualComplexity: 'O(1) get/set/evict; O(n) scope invalidation',
    packageRef: '@synclab/core',
  },
  {
    algorithm: 'BoundedStatementCache (Map LRU)',
    application: 'Per-handle SQLite prepared statements',
    actualComplexity: 'O(1) lookup/evict; bounded at 64 entries',
    packageRef: '@synclab/sqlite-adapter',
  },
  {
    algorithm: 'AdaptiveBatchController (EWMA)',
    application: 'Sync batch sizing under congestion',
    actualComplexity: 'O(1) time & space per observation',
    packageRef: '@synclab/core',
  },
  {
    algorithm: 'Binary min-heap / priority queue',
    application: 'Delayed retry scheduling',
    actualComplexity: 'O(log n) push/pop; O(1) peek',
    packageRef: '@synclab/algorithms',
  },
  {
    algorithm: 'BoundedDiagnosticRingBuffer',
    application: 'Recent operation trace retention',
    actualComplexity: 'O(1) push; bounded memory',
    packageRef: '@synclab/core',
  },
  {
    algorithm: 'findNearestSnapshotIndex (Binary Search)',
    application: 'Time Machine replay seek',
    actualComplexity: 'O(log n) lookup over sorted snapshots',
    packageRef: '@synclab/core',
  },
  {
    algorithm: 'Topological sort (Kahn)',
    application: 'Operation dependency scheduling',
    actualComplexity: 'O(V + E)',
    packageRef: '@synclab/algorithms',
  },
  {
    algorithm: 'Merkle tree verification',
    application: 'Replica divergence detection',
    actualComplexity: 'O(n) build; O(log n) single-path diff',
    packageRef: '@synclab/algorithms',
  },
] as const;
