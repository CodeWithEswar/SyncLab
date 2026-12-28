import { FixedHistogram, type FixedHistogramSnapshot } from '@synclab/algorithms';

export type MetricInstrumentType = 'counter' | 'gauge' | 'histogram';

export interface MetricDefinition {
  readonly name: string;
  readonly description: string;
  readonly type: MetricInstrumentType;
  readonly unit: string;
  readonly owner: string;
  readonly approvedAttributes: readonly string[];
  readonly measurementBoundary: string;
}

export const APPROVED_METRIC_ATTRIBUTES = new Set([
  'component',
  'operation_type',
  'result_category',
  'error_category',
  'transport_direction',
  'execution_mode',
  'route_template',
]);

export const METRIC_REGISTRY: readonly MetricDefinition[] = [
  {
    name: 'synclab.operations.created',
    description: 'Cumulative count of logical local operations created.',
    type: 'counter',
    unit: 'operations',
    owner: 'mutation-engine',
    approvedAttributes: ['component', 'operation_type', 'execution_mode'],
    measurementBoundary: 'local_mutation_commit',
  },
  {
    name: 'synclab.sync.push.attempts',
    description: 'Transport push batch attempts (distinct from logical operations).',
    type: 'counter',
    unit: 'attempts',
    owner: 'push-engine',
    approvedAttributes: ['component', 'result_category', 'execution_mode'],
    measurementBoundary: 'transport_dispatch',
  },
  {
    name: 'synclab.sync.push.duration',
    description: 'Elapsed real duration of push batch synchronization.',
    type: 'histogram',
    unit: 'ms',
    owner: 'push-engine',
    approvedAttributes: ['component', 'result_category'],
    measurementBoundary: 'request_start_to_reconcile',
  },
  {
    name: 'synclab.queue.pending',
    description: 'Current count of pending outbox operations.',
    type: 'gauge',
    unit: 'operations',
    owner: 'queue-engine',
    approvedAttributes: ['component', 'execution_mode'],
    measurementBoundary: 'sqlite_outbox_snapshot',
  },
  {
    name: 'synclab.idempotency.duplicates',
    description: 'Duplicate delivery attempts deduplicated by authoritative receipt.',
    type: 'counter',
    unit: 'attempts',
    owner: 'idempotency-engine',
    approvedAttributes: ['component', 'operation_type'],
    measurementBoundary: 'server_receipt_lookup',
  },
  {
    name: 'synclab.conflicts.detected',
    description: 'Logical conflicts detected across concurrent operations.',
    type: 'counter',
    unit: 'conflicts',
    owner: 'conflict-engine',
    approvedAttributes: ['component', 'result_category'],
    measurementBoundary: 'conflict_detector',
  },
];

/**
 * Bounded cardinality-guarded in-memory metric collector (`OBS-001`, `OBS-010`–`OBS-012`).
 * High-cardinality labels (`operation_id`, `record_id`, `trace_id`, `email`, `raw_url`) are rejected.
 */
export class BoundedMetricCollector {
  private readonly counters = new Map<string, number>();
  private readonly gauges = new Map<string, number>();
  private readonly histograms = new Map<string, FixedHistogram>();
  private rejectedDimensions = 0;

  private buildKey(name: string, attributes?: Readonly<Record<string, string>>): string {
    if (!attributes) return name;
    const kept: string[] = [];
    for (const key of Object.keys(attributes).sort()) {
      if (!APPROVED_METRIC_ATTRIBUTES.has(key)) {
        this.rejectedDimensions += 1;
        continue;
      }
      kept.push(`${key}=${attributes[key] ?? ''}`);
    }
    return kept.length > 0 ? `${name}{${kept.join(',')}}` : name;
  }

  public increment(name: string, value = 1, attributes?: Readonly<Record<string, string>>): void {
    if (!Number.isFinite(value) || value < 0) return;
    const key = this.buildKey(name, attributes);
    this.counters.set(key, (this.counters.get(key) ?? 0) + value);
  }

  public setGauge(
    name: string,
    value: number,
    attributes?: Readonly<Record<string, string>>,
  ): void {
    if (!Number.isFinite(value)) return;
    const key = this.buildKey(name, attributes);
    this.gauges.set(key, value);
  }

  public observe(name: string, value: number, attributes?: Readonly<Record<string, string>>): void {
    if (!Number.isFinite(value) || value < 0) return;
    const key = this.buildKey(name, attributes);
    let hist = this.histograms.get(key);
    if (!hist) {
      hist = new FixedHistogram();
      this.histograms.set(key, hist);
    }
    hist.observe(value);
  }

  public getCounter(name: string, attributes?: Readonly<Record<string, string>>): number | null {
    return this.counters.get(this.buildKey(name, attributes)) ?? null;
  }

  public getGauge(name: string, attributes?: Readonly<Record<string, string>>): number | null {
    return this.gauges.get(this.buildKey(name, attributes)) ?? null;
  }

  public getHistogram(
    name: string,
    attributes?: Readonly<Record<string, string>>,
  ): FixedHistogramSnapshot | null {
    return this.histograms.get(this.buildKey(name, attributes))?.snapshot() ?? null;
  }

  public getRejectedDimensionCount(): number {
    return this.rejectedDimensions;
  }
}

export type ComponentHealthStatus =
  'healthy' | 'degraded' | 'unavailable' | 'initializing' | 'unknown' | 'stale' | 'not-configured';

export interface ComponentHealthCheck {
  readonly component: string;
  readonly rawStatus: ComponentHealthStatus;
  readonly observedAtMs: number | null;
  readonly freshnessTtlMs: number;
  readonly evidenceSource: string;
  readonly reason: string;
}

/**
 * Evaluates component health honoring freshness expiry (`OBS-018`, `OBS-025`).
 * Stale observations NEVER stay `healthy` indefinitely.
 */
export function evaluateComponentHealth(
  check: ComponentHealthCheck,
  nowMs: number,
): ComponentHealthStatus {
  if (check.rawStatus === 'not-configured') return 'not-configured';
  if (check.observedAtMs === null) return 'unknown';
  if (nowMs - check.observedAtMs > check.freshnessTtlMs) return 'stale';
  return check.rawStatus;
}

export interface EventBasedSloInput {
  readonly eligibleEvents: number;
  readonly badEvents: number;
  readonly targetRatio: number; // e.g. 0.995 for 99.5%
}

export interface EventBasedSloResult {
  readonly status: 'satisfied' | 'exhausted' | 'insufficient_data';
  readonly eligibleEvents: number;
  readonly badEvents: number;
  readonly targetRatio: number;
  readonly observedSuccessRate: number | null;
  readonly allowedBadEvents: number;
  readonly remainingBadEvents: number;
  readonly consumedBudgetRatio: number | null;
}

/**
 * Exact event-based SLO & Error Budget calculation (`OBS-002`, zero-denominator safe).
 * Never clamps away evidence of an exhausted error budget.
 */
export function evaluateEventBasedSlo(input: EventBasedSloInput): EventBasedSloResult {
  const eligible = Math.max(0, Math.floor(input.eligibleEvents));
  const bad = Math.max(0, Math.floor(input.badEvents));
  const target = Math.max(0, Math.min(1, input.targetRatio));
  if (eligible === 0) {
    return {
      status: 'insufficient_data',
      eligibleEvents: 0,
      badEvents: bad,
      targetRatio: target,
      observedSuccessRate: null,
      allowedBadEvents: 0,
      remainingBadEvents: 0,
      consumedBudgetRatio: null,
    };
  }
  const good = Math.max(0, eligible - bad);
  const observedSuccessRate = good / eligible;
  const round6 = (n: number): number => Math.round(n * 1_000_000) / 1_000_000;
  const allowedBadEvents = round6(eligible * (1 - target));
  const remainingBadEvents = round6(allowedBadEvents - bad);
  const consumedBudgetRatio =
    allowedBadEvents > 0 ? round6(bad / allowedBadEvents) : bad > 0 ? Infinity : 0;

  return {
    status: observedSuccessRate >= target ? 'satisfied' : 'exhausted',
    eligibleEvents: eligible,
    badEvents: bad,
    targetRatio: target,
    observedSuccessRate,
    allowedBadEvents,
    remainingBadEvents,
    consumedBudgetRatio,
  };
}

export type AlertState =
  'inactive' | 'pending' | 'firing' | 'acknowledged' | 'resolved' | 'no-data';

export interface DeclarativeAlertRule {
  readonly ruleId: string;
  readonly metricName: string;
  readonly op: 'gt' | 'gte' | 'lt';
  readonly threshold: number;
  readonly minSamples: number;
  readonly severity: 'info' | 'warning' | 'critical';
}

/**
 * Declarative alert evaluator supporting explicit missing/no-data semantics (`OBS-020`).
 * Never uses `eval` or `Function`.
 */
export function evaluateAlertRule(
  rule: DeclarativeAlertRule,
  sample: { readonly value: number | null; readonly sampleCount: number },
  options: { readonly previousState?: AlertState; readonly acknowledged?: boolean } = {},
): AlertState {
  if (sample.value === null || sample.sampleCount < rule.minSamples) {
    // Missing observation must NOT silently resolve a firing alert.
    return options.previousState === 'firing' || options.previousState === 'acknowledged'
      ? options.previousState
      : 'no-data';
  }
  const violated =
    rule.op === 'gt'
      ? sample.value > rule.threshold
      : rule.op === 'gte'
        ? sample.value >= rule.threshold
        : sample.value < rule.threshold;
  if (violated) {
    return options.acknowledged ? 'acknowledged' : 'firing';
  }
  return options.previousState === 'firing' || options.previousState === 'acknowledged'
    ? 'resolved'
    : 'inactive';
}
