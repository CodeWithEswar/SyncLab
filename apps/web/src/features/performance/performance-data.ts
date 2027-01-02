import { useEffect, useState } from 'react';
import { comparePerformanceBaselines } from '@synclab/core';
import type { PersistedArenaRun } from '../benchmarks/AlgorithmArenaPanel';
import type { SuiteExecutionResult } from '../benchmarks/suite-runners';
import bundleManifestJson from './bundle-manifest.json';

export type PerformanceSectionId =
  | 'overview'
  | 'benchmarks'
  | 'bundles'
  | 'batching'
  | 'storage'
  | 'algorithms'
  | 'vitals'
  | 'regressions';

export type MeasurementSource =
  | 'lab_measured'
  | 'build_manifest'
  | 'session_observed'
  | 'live_probe'
  | 'unavailable';

export type MeasurementScope = 'platform' | 'local_device' | 'infrastructure';
export type EvaluationStatus = 'pass' | 'warning' | 'fail' | 'blocked' | 'unavailable';

export interface BundleAssetRecord {
  readonly file: string;
  readonly raw: number;
  readonly gz: number;
  readonly ext: string;
  readonly category: 'entry' | 'shell' | 'worker' | 'wasm' | 'css' | 'vendor' | 'route';
}

export interface BundleManifestSnapshot {
  readonly generatedAt: string;
  readonly assetCount: number;
  readonly totalRawBytes: number;
  readonly totalGzBytes: number;
  readonly entryBudgetGzBytes: number;
  readonly entryChunk: BundleAssetRecord | null;
  readonly shellChunk: BundleAssetRecord | null;
  readonly assets: readonly BundleAssetRecord[];
}

export const BUNDLE_MANIFEST = bundleManifestJson as BundleManifestSnapshot;

export interface PerformanceSectionMeta {
  readonly id: PerformanceSectionId;
  readonly label: string;
  readonly shortLabel: string;
}

export const PERFORMANCE_SECTIONS: readonly PerformanceSectionMeta[] = [
  { id: 'overview', label: 'Overview', shortLabel: 'Overview' },
  { id: 'benchmarks', label: 'Benchmarks', shortLabel: 'Benchmarks' },
  { id: 'bundles', label: 'Bundle Analysis', shortLabel: 'Bundles' },
  { id: 'batching', label: 'Adaptive Batching', shortLabel: 'Batching' },
  { id: 'storage', label: 'Storage & Cache', shortLabel: 'Storage' },
  { id: 'algorithms', label: 'Algorithms', shortLabel: 'Algorithms' },
  { id: 'vitals', label: 'Web Vitals', shortLabel: 'Vitals' },
  { id: 'regressions', label: 'Regressions', shortLabel: 'Regressions' },
];

export interface BenchmarkEnvironmentMeta {
  readonly runtime: string;
  readonly buildSystem: string;
  readonly processor: string;
  readonly memory: string;
  readonly os: string;
  readonly commitBaseline: string;
  readonly runDate: string;
  readonly source: string;
}

export const RECORDED_ENVIRONMENT: BenchmarkEnvironmentMeta = {
  runtime: 'Node.js v24.18.0',
  buildSystem: 'Vite 6 production build',
  processor: '12th Gen Intel Core i5-1235U (12 cores)',
  memory: '15.68 GB RAM',
  os: 'Windows 11 x64 (10.0.26300)',
  commitBaseline: '658961d',
  runDate: '2026-12-28',
  source: 'Local reproducible benchmark',
};

export interface BaselineMetricRecord {
  readonly id: string;
  readonly label: string;
  readonly unit: 'kB' | 'ms' | 'score';
  readonly scope: MeasurementScope;
  readonly source: MeasurementSource;
  readonly baselineValue: number | null;
  readonly candidateValue: number | null;
  readonly baselineDisplay: string;
  readonly candidateDisplay: string;
  readonly lowerIsBetter: boolean;
  readonly budgetLimit: number | null;
  readonly budgetLabel: string | null;
  readonly status: EvaluationStatus;
  readonly notes: string;
}

export const VERIFIED_BENCHMARK_COMPARISONS: readonly BaselineMetricRecord[] = [
  {
    id: 'entry-raw',
    label: 'Initial entry JS (raw)',
    unit: 'kB',
    scope: 'platform',
    source: 'lab_measured',
    baselineValue: 862.45,
    candidateValue: 307.44,
    baselineDisplay: '862.45 kB',
    candidateDisplay: '307.44 kB',
    lowerIsBetter: true,
    budgetLimit: null,
    budgetLabel: null,
    status: 'pass',
    notes: 'Exact-path vendor splitting reduced bootstrap chunk size in the recorded baseline run.',
  },
  {
    id: 'entry-gz',
    label: 'Initial entry JS (gzip)',
    unit: 'kB',
    scope: 'platform',
    source: 'lab_measured',
    baselineValue: 251.66,
    candidateValue: 92.41,
    baselineDisplay: '251.66 kB',
    candidateDisplay: '92.41 kB',
    lowerIsBetter: true,
    budgetLimit: 220,
    budgetLabel: '220 kB limit',
    status: 'pass',
    notes: 'Enforced automatically by scripts/check-performance.mjs (pnpm check:perf).',
  },
  {
    id: 'dist-total-raw',
    label: 'Total dist assets (baseline build, raw)',
    unit: 'kB',
    scope: 'platform',
    source: 'lab_measured',
    baselineValue: 2184.73,
    candidateValue: 2205.48,
    baselineDisplay: '2,184.73 kB',
    candidateDisplay: '2,205.48 kB',
    lowerIsBetter: true,
    budgetLimit: null,
    budgetLabel: null,
    status: 'pass',
    notes: 'Baseline comparison from 2026-12-28 before Monaco workers and SQLite WASM were added.',
  },
  {
    id: 'sqlite-tx-inserts',
    label: 'SQLite 2,000 inserts (tx)',
    unit: 'ms',
    scope: 'local_device',
    source: 'lab_measured',
    baselineValue: 14.35,
    candidateValue: 4.39,
    baselineDisplay: '14.35 ms',
    candidateDisplay: '4.39 ms',
    lowerIsBetter: true,
    budgetLimit: 50,
    budgetLabel: '50 ms limit',
    status: 'pass',
    notes: 'Node v24 node:sqlite microbenchmark with bounded prepared-statement reuse (not browser WASM).',
  },
  {
    id: 'sqlite-indexed-reads',
    label: 'SQLite 500 indexed selects',
    unit: 'ms',
    scope: 'local_device',
    source: 'lab_measured',
    baselineValue: 21.41,
    candidateValue: 16.76,
    baselineDisplay: '21.41 ms',
    candidateDisplay: '16.76 ms',
    lowerIsBetter: true,
    budgetLimit: null,
    budgetLabel: null,
    status: 'pass',
    notes: 'Hits partial index idx_bench_col_upd via EXPLAIN QUERY PLAN.',
  },
  {
    id: 'adapter-validated-inserts',
    label: 'NodeSqliteAdapter 2,000 validated inserts',
    unit: 'ms',
    scope: 'local_device',
    source: 'lab_measured',
    baselineValue: null,
    candidateValue: 64.41,
    baselineDisplay: 'Not captured',
    candidateDisplay: '64.41 ms',
    lowerIsBetter: true,
    budgetLimit: null,
    budgetLabel: null,
    status: 'pass',
    notes: 'Median of 5 trials. 2,198 statement hits / 3 misses (99.86%). Zod validation dominates cost.',
  },
  {
    id: 'adapter-list-records',
    label: 'NodeSqliteAdapter 200 listRecords(50)',
    unit: 'ms',
    scope: 'local_device',
    source: 'lab_measured',
    baselineValue: null,
    candidateValue: 90.69,
    baselineDisplay: 'Not captured',
    candidateDisplay: '90.69 ms',
    lowerIsBetter: true,
    budgetLimit: null,
    budgetLabel: null,
    status: 'pass',
    notes: 'Median of 5 trials (~0.453 ms per page).',
  },
  {
    id: 'pg-explain-analyze',
    label: 'Live PostgreSQL EXPLAIN ANALYZE',
    unit: 'ms',
    scope: 'infrastructure',
    source: 'unavailable',
    baselineValue: null,
    candidateValue: null,
    baselineDisplay: 'Unavailable',
    candidateDisplay: 'Unavailable',
    lowerIsBetter: true,
    budgetLimit: null,
    budgetLabel: null,
    status: 'blocked',
    notes: 'No unrestricted SQL profiling exposed in production; requires authorized isolated runner.',
  },
  {
    id: 'field-rum-vitals',
    label: 'Field Web Vitals (p75 RUM)',
    unit: 'ms',
    scope: 'platform',
    source: 'unavailable',
    baselineValue: null,
    candidateValue: null,
    baselineDisplay: 'Unavailable',
    candidateDisplay: 'Unavailable',
    lowerIsBetter: true,
    budgetLimit: null,
    budgetLabel: null,
    status: 'blocked',
    notes: 'External RUM collector not configured; only single-session browser readings are observed.',
  },
];

export interface MeasurementCoverageItem {
  readonly id: string;
  readonly label: string;
  readonly scope: string;
  readonly status: 'measured' | 'session' | 'unavailable';
  readonly detail: string;
}

export const MEASUREMENT_COVERAGE_ITEMS: readonly MeasurementCoverageItem[] = [
  {
    id: 'bundle-manifest',
    label: 'Production build manifest',
    scope: 'Platform',
    status: 'measured',
    detail: `${BUNDLE_MANIFEST.assetCount} real dist assets measured (${formatKb(BUNDLE_MANIFEST.totalGzBytes)} gz total).`,
  },
  {
    id: 'sqlite-micro',
    label: 'SQLite microbenchmarks',
    scope: 'Local runtime',
    status: 'measured',
    detail: 'Node v24 node:sqlite reproducible baseline vs candidate run (2026-12-28).',
  },
  {
    id: 'browser-vitals',
    label: 'Browser session Web Vitals',
    scope: 'This tab',
    status: 'session',
    detail: 'LCP, FCP, CLS, and TTFB collected via native PerformanceObserver when supported.',
  },
  {
    id: 'rum-vitals',
    label: 'Real-user Web Vitals (p75)',
    scope: 'Field telemetry',
    status: 'unavailable',
    detail: 'No external RUM ingestion pipeline is configured.',
  },
  {
    id: 'pg-profiling',
    label: 'Live PostgreSQL profiling',
    scope: 'Infrastructure',
    status: 'unavailable',
    detail: 'Controlled EXPLAIN ANALYZE runner is not exposed in the web app.',
  },
];

export function formatKb(bytes: number): string {
  const kb = bytes / 1024;
  if (kb >= 1024) {
    return `${(kb / 1024).toFixed(2)} MB`;
  }
  return `${kb.toFixed(2)} kB`;
}

export function formatPercentChange(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return '—';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

export function computeSpeedupLabel(
  baseline: number | null,
  candidate: number | null,
  lowerIsBetter: boolean,
): string | null {
  if (
    baseline === null ||
    candidate === null ||
    !Number.isFinite(baseline) ||
    !Number.isFinite(candidate) ||
    baseline <= 0 ||
    candidate <= 0
  ) {
    return null;
  }
  const factor = lowerIsBetter ? baseline / candidate : candidate / baseline;
  if (!Number.isFinite(factor) || factor <= 0) return null;
  return factor >= 1 ? `${factor.toFixed(2)}× faster` : `${(1 / factor).toFixed(2)}× slower`;
}

export function evaluateBaselineMetric(record: BaselineMetricRecord) {
  if (record.baselineValue === null || record.candidateValue === null) {
    return null;
  }
  return comparePerformanceBaselines({
    metricName: record.label,
    baselineValue: record.baselineValue,
    candidateValue: record.candidateValue,
    lowerIsBetter: record.lowerIsBetter,
  });
}

export function sourceLabel(source: MeasurementSource): string {
  switch (source) {
    case 'lab_measured':
      return 'Lab measured';
    case 'build_manifest':
      return 'Build manifest';
    case 'session_observed':
      return 'Session observed';
    case 'live_probe':
      return 'Live probe';
    default:
      return 'Unavailable';
  }
}

export function scopeLabel(scope: MeasurementScope): string {
  switch (scope) {
    case 'platform':
      return 'Platform';
    case 'local_device':
      return 'Local runtime';
    default:
      return 'Infrastructure';
  }
}

/* =========================================================================
   Shared browser-session benchmark history (written by BenchmarksPage)
   ========================================================================= */
const ARENA_HISTORY_KEY = 'synclab.benchmarks.arena-history.v1';
const SUITE_HISTORY_KEY = 'synclab.benchmarks.suite-history.v1';

export function readSharedArenaHistory(): readonly PersistedArenaRun[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ARENA_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed.slice(0, 30) as PersistedArenaRun[]) : [];
  } catch {
    return [];
  }
}

export function saveSharedArenaHistory(items: readonly PersistedArenaRun[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ARENA_HISTORY_KEY, JSON.stringify(items.slice(0, 30)));
  } catch {
    // Ignore storage quota errors for optional browser history
  }
}

export function readSharedSuiteHistory(): readonly SuiteExecutionResult[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SUITE_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed.slice(0, 20) as SuiteExecutionResult[]) : [];
  } catch {
    return [];
  }
}

export function saveSharedSuiteHistory(items: readonly SuiteExecutionResult[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SUITE_HISTORY_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

/* =========================================================================
   Native browser PerformanceObserver Web Vitals (single session only)
   ========================================================================= */
export interface SessionWebVitals {
  readonly lcpMs: number | null;
  readonly fcpMs: number | null;
  readonly cls: number | null;
  readonly ttfbMs: number | null;
  readonly inpMs: number | null;
  readonly supported: boolean;
}

export function useSessionWebVitals(): SessionWebVitals {
  const [vitals, setVitals] = useState<SessionWebVitals>(() => {
    const supported =
      typeof window !== 'undefined' && typeof window.PerformanceObserver === 'function';
    let ttfbMs: number | null = null;
    let fcpMs: number | null = null;
    if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      const nav = performance.getEntriesByType('navigation')[0] as
        | PerformanceNavigationTiming
        | undefined;
      if (nav && Number.isFinite(nav.responseStart) && nav.responseStart > 0) {
        ttfbMs = Math.round(nav.responseStart);
      }
      const fcpEntry = performance
        .getEntriesByType('paint')
        .find((entry) => entry.name === 'first-contentful-paint');
      if (fcpEntry && Number.isFinite(fcpEntry.startTime)) {
        fcpMs = Math.round(fcpEntry.startTime);
      }
    }
    return {
      lcpMs: null,
      fcpMs,
      cls: null,
      ttfbMs,
      inpMs: null,
      supported,
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.PerformanceObserver !== 'function') {
      return;
    }

    const observers: PerformanceObserver[] = [];

    const observe = (type: string, onEntries: (entries: readonly PerformanceEntry[]) => void) => {
      try {
        const obs = new PerformanceObserver((list) => {
          onEntries(list.getEntries());
        });
        obs.observe({ type, buffered: true });
        observers.push(obs);
      } catch {
        // Unsupported entry type in this browser (e.g. JSDOM or older Safari)
      }
    };

    observe('largest-contentful-paint', (entries) => {
      const last = entries[entries.length - 1];
      if (last && Number.isFinite(last.startTime)) {
        const lcpMs = Math.round(last.startTime);
        setVitals((prev) => ({ ...prev, lcpMs }));
      }
    });

    observe('paint', (entries) => {
      const fcp = entries.find((e) => e.name === 'first-contentful-paint');
      if (fcp && Number.isFinite(fcp.startTime)) {
        const fcpMs = Math.round(fcp.startTime);
        setVitals((prev) => ({ ...prev, fcpMs }));
      }
    });

    let clsAccum = 0;
    observe('layout-shift', (entries) => {
      let changed = false;
      for (const entry of entries) {
        const shift = entry as PerformanceEntry & {
          readonly hadRecentInput?: boolean;
          readonly value?: number;
        };
        if (!shift.hadRecentInput && typeof shift.value === 'number' && Number.isFinite(shift.value)) {
          clsAccum += shift.value;
          changed = true;
        }
      }
      if (changed) {
        const rounded = Math.round(clsAccum * 1000) / 1000;
        setVitals((prev) => ({ ...prev, cls: rounded }));
      }
    });

    return () => {
      for (const obs of observers) obs.disconnect();
    };
  }, []);

  return vitals;
}
