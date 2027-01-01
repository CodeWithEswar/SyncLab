import {
  DEFAULT_LATENCY_BUCKETS_MS,
  FixedHistogram,
  G_COUNTER_V1,
  OR_SET_V1,
  PN_COUNTER_V1,
  TokenBucketBudget,
  WelfordAccumulator,
  buildMerkleTree,
  computeLineDiff,
  computeRecordFingerprint,
  computeStructuralDiff,
  createSeededRng,
  estimateHistogramPercentile,
  mergeHistograms,
  sha256HexUtf8,
  type FixedHistogramSnapshot,
} from '@synclab/algorithms';
import { neutralizeCsvCell } from '../datasets/import-export.js';

export const BENCHMARK_SCHEMA_VERSION = 1 as const;

export type BenchmarkMode =
  | 'algorithm_microbenchmark'
  | 'local_sqlite'
  | 'api_integration'
  | 'end_to_end_sync'
  | 'multi_device_concurrency'
  | 'network_resilience'
  | 'deterministic_simulation';

export type BenchmarkLifecycleState =
  | 'draft'
  | 'validated'
  | 'queued'
  | 'preparing'
  | 'warming_up'
  | 'running'
  | 'verifying'
  | 'analyzing'
  | 'completed'
  | 'cancel_requested'
  | 'cancelled'
  | 'interrupted'
  | 'failed'
  | 'blocked';

export const BENCHMARK_LIFECYCLE_TRANSITIONS: Readonly<
  Record<BenchmarkLifecycleState, readonly BenchmarkLifecycleState[]>
> = {
  draft: ['validated', 'blocked'],
  validated: ['queued', 'draft', 'blocked'],
  queued: ['preparing', 'cancel_requested', 'cancelled', 'blocked'],
  preparing: ['warming_up', 'running', 'cancel_requested', 'failed', 'interrupted'],
  warming_up: ['running', 'cancel_requested', 'failed', 'interrupted'],
  running: ['verifying', 'cancel_requested', 'failed', 'interrupted'],
  verifying: ['analyzing', 'cancel_requested', 'failed', 'interrupted'],
  analyzing: ['completed', 'failed', 'interrupted'],
  cancel_requested: ['cancelled', 'interrupted', 'failed'],
  completed: [],
  cancelled: [],
  interrupted: [],
  failed: [],
  blocked: ['draft'],
};

export function canTransitionBenchmarkLifecycle(
  from: BenchmarkLifecycleState,
  to: BenchmarkLifecycleState,
): boolean {
  return BENCHMARK_LIFECYCLE_TRANSITIONS[from].includes(to);
}

export type WorkloadDistribution = 'uniform' | 'sequential' | 'hotspot' | 'zipf';
export type WorkloadProfile =
  | 'constant'
  | 'ramp_up'
  | 'step'
  | 'burst'
  | 'spike'
  | 'sustained'
  | 'hotspot'
  | 'offline_reconnect';
export type ExecutionModel = 'closed_loop' | 'open_loop';
export type CacheCondition = 'cold' | 'warm' | 'fresh_db' | 'existing_dataset';
export type WorkloadOpType = 'create' | 'update' | 'delete' | 'read';

export interface BenchmarkSafetyBudget {
  readonly maxOperations: number;
  readonly maxPayloadBytes: number;
  readonly maxDevices: number;
  readonly maxConcurrency: number;
  readonly maxTrials: number;
  readonly maxWarmupIterations: number;
  readonly maxDurationMs: number;
  readonly maxQueueDepth: number;
}

export const DEFAULT_BENCHMARK_SAFETY_BUDGET: BenchmarkSafetyBudget = {
  maxOperations: 50_000,
  maxPayloadBytes: 65_536,
  maxDevices: 10,
  maxConcurrency: 32,
  maxTrials: 20,
  maxWarmupIterations: 10_000,
  maxDurationMs: 300_000,
  maxQueueDepth: 5_000,
};

export interface OperationMix {
  readonly create: number;
  readonly update: number;
  readonly delete: number;
  readonly read: number;
}

export interface BenchmarkWorkloadConfig {
  readonly seed: number;
  readonly operationCount: number;
  readonly keySpaceSize: number;
  readonly payloadBytes: number;
  readonly deviceCount: number;
  readonly distribution: WorkloadDistribution;
  readonly profile: WorkloadProfile;
  readonly opMix: OperationMix;
  readonly targetArrivalRateOpsPerSec: number | null;
}

export interface BenchmarkExecutionConfig {
  readonly model: ExecutionModel;
  readonly concurrency: number;
  readonly warmupIterations: number;
  readonly trials: number;
  readonly cacheCondition: CacheCondition;
  readonly networkPresetId: string | null;
}

export interface BenchmarkDefinitionV1 {
  readonly id: string;
  readonly revision: number;
  readonly name: string;
  readonly description: string;
  readonly schemaVersion: typeof BENCHMARK_SCHEMA_VERSION;
  readonly mode: BenchmarkMode;
  readonly measurementBoundary: string;
  readonly workload: BenchmarkWorkloadConfig;
  readonly execution: BenchmarkExecutionConfig;
  readonly safety: BenchmarkSafetyBudget;
}

export interface EnvironmentFingerprint {
  readonly runtimeKind: 'node' | 'browser' | 'worker';
  readonly runtimeVersion: string;
  readonly mode: BenchmarkMode;
  readonly executionModel: ExecutionModel;
  readonly cacheCondition: CacheCondition;
  readonly protocolVersion: string;
  readonly datasetFingerprint: string;
  readonly deviceCount: number;
  readonly gitCommit: string | null;
}

export interface EnvironmentCompatibilityResult {
  readonly compatible: boolean;
  readonly reasons: readonly string[];
}

/**
 * Checks whether two benchmark run environments are comparable (`BENCH-012`).
 */
export function checkEnvironmentCompatibility(
  baseline: EnvironmentFingerprint,
  candidate: EnvironmentFingerprint,
): EnvironmentCompatibilityResult {
  const reasons: string[] = [];
  if (baseline.mode !== candidate.mode) {
    reasons.push(`Execution mode mismatch: ${baseline.mode} vs ${candidate.mode}.`);
  }
  if (baseline.runtimeKind !== candidate.runtimeKind) {
    reasons.push(`Runtime mismatch: ${baseline.runtimeKind} vs ${candidate.runtimeKind}.`);
  }
  if (baseline.executionModel !== candidate.executionModel) {
    reasons.push(
      `Workload model mismatch: ${baseline.executionModel} vs ${candidate.executionModel}.`,
    );
  }
  if (baseline.cacheCondition !== candidate.cacheCondition) {
    reasons.push(
      `Cache condition mismatch: ${baseline.cacheCondition} vs ${candidate.cacheCondition}.`,
    );
  }
  if (baseline.protocolVersion !== candidate.protocolVersion) {
    reasons.push(
      `Protocol version mismatch: ${baseline.protocolVersion} vs ${candidate.protocolVersion}.`,
    );
  }
  if (baseline.datasetFingerprint !== candidate.datasetFingerprint) {
    reasons.push('Dataset fingerprint mismatch.');
  }
  if (baseline.deviceCount !== candidate.deviceCount) {
    reasons.push(`Device count mismatch: ${baseline.deviceCount} vs ${candidate.deviceCount}.`);
  }
  return { compatible: reasons.length === 0, reasons };
}

export interface BenchmarkValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly estimatedTotalOperations: number;
  readonly estimatedPayloadBytes: number;
}

const FORBIDDEN_DEFINITION_FIELDS = new Set([
  'code',
  'script',
  'eval',
  'fn',
  'function',
  'targetUrl',
  'endpointUrl',
  'externalUrl',
]);

function hasForbiddenField(input: unknown, depth = 0): string | null {
  if (depth > 8 || typeof input !== 'object' || input === null) return null;
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_DEFINITION_FIELDS.has(key)) return key;
    const val = (input as Record<string, unknown>)[key];
    if (val && typeof val === 'object') {
      const nested = hasForbiddenField(val, depth + 1);
      if (nested) return nested;
    }
  }
  return null;
}

/**
 * Validates versioned benchmark definitions, resource budgets, and forbids arbitrary
 * code or external target URLs (`BENCH-005`, `BENCH-014`, `BENCH-016`, `BENCH-022`, `BENCH-029`).
 */
export function validateBenchmarkDefinition(
  def: BenchmarkDefinitionV1,
  limitOverride?: Partial<BenchmarkSafetyBudget>,
): BenchmarkValidationResult {
  const errors: string[] = [];
  const forbidden = hasForbiddenField(def);
  if (forbidden) {
    errors.push(`Forbidden executable or target field "${forbidden}" rejected.`);
  }
  if (def.schemaVersion !== BENCHMARK_SCHEMA_VERSION) {
    errors.push(`Unsupported benchmark schemaVersion ${String(def.schemaVersion)}.`);
  }
  if (!def.id.trim() || !/^[a-z0-9][a-z0-9_-]{1,63}$/.test(def.id)) {
    errors.push('Benchmark id must match ^[a-z0-9][a-z0-9_-]{1,63}$.');
  }
  if (!Number.isInteger(def.revision) || def.revision < 1) {
    errors.push('Benchmark revision must be a positive integer.');
  }
  if (!def.measurementBoundary.trim()) {
    errors.push('Measurement boundary must be explicitly declared (BENCH-002).');
  }

  const budget: BenchmarkSafetyBudget = { ...DEFAULT_BENCHMARK_SAFETY_BUDGET, ...limitOverride };
  const effectiveMaxOps = Math.min(def.safety.maxOperations, budget.maxOperations);
  const effectiveMaxPayload = Math.min(def.safety.maxPayloadBytes, budget.maxPayloadBytes);
  const effectiveMaxDevices = Math.min(def.safety.maxDevices, budget.maxDevices);
  const effectiveMaxConcurrency = Math.min(def.safety.maxConcurrency, budget.maxConcurrency);
  const effectiveMaxTrials = Math.min(def.safety.maxTrials, budget.maxTrials);
  const effectiveMaxWarmup = Math.min(def.safety.maxWarmupIterations, budget.maxWarmupIterations);

  if (!Number.isInteger(def.workload.operationCount) || def.workload.operationCount < 1) {
    errors.push('operationCount must be a positive integer.');
  } else if (def.workload.operationCount > effectiveMaxOps) {
    errors.push(
      `operationCount (${def.workload.operationCount}) exceeds safety budget (${effectiveMaxOps}).`,
    );
  }
  if (def.workload.keySpaceSize < 1 || !Number.isInteger(def.workload.keySpaceSize)) {
    errors.push('keySpaceSize must be a positive integer.');
  }
  if (def.workload.payloadBytes < 0 || def.workload.payloadBytes > effectiveMaxPayload) {
    errors.push(
      `payloadBytes (${def.workload.payloadBytes}) exceeds safety budget (${effectiveMaxPayload}).`,
    );
  }
  if (
    !Number.isInteger(def.workload.deviceCount) ||
    def.workload.deviceCount < 1 ||
    def.workload.deviceCount > effectiveMaxDevices
  ) {
    errors.push(
      `deviceCount (${def.workload.deviceCount}) must be between 1 and ${effectiveMaxDevices}.`,
    );
  }
  const mixSum =
    def.workload.opMix.create +
    def.workload.opMix.update +
    def.workload.opMix.delete +
    def.workload.opMix.read;
  if (!Number.isFinite(mixSum) || mixSum <= 0) {
    errors.push('opMix weights must sum to a positive finite number.');
  }
  if (
    def.workload.opMix.create < 0 ||
    def.workload.opMix.update < 0 ||
    def.workload.opMix.delete < 0 ||
    def.workload.opMix.read < 0
  ) {
    errors.push('opMix weights must be non-negative.');
  }
  if (
    def.execution.model === 'open_loop' &&
    (def.workload.targetArrivalRateOpsPerSec === null ||
      def.workload.targetArrivalRateOpsPerSec <= 0)
  ) {
    errors.push('open_loop model requires a positive targetArrivalRateOpsPerSec.');
  }
  if (
    !Number.isInteger(def.execution.concurrency) ||
    def.execution.concurrency < 1 ||
    def.execution.concurrency > effectiveMaxConcurrency
  ) {
    errors.push(
      `concurrency (${def.execution.concurrency}) must be between 1 and ${effectiveMaxConcurrency}.`,
    );
  }
  if (
    !Number.isInteger(def.execution.warmupIterations) ||
    def.execution.warmupIterations < 0 ||
    def.execution.warmupIterations > effectiveMaxWarmup
  ) {
    errors.push(
      `warmupIterations (${def.execution.warmupIterations}) must be between 0 and ${effectiveMaxWarmup}.`,
    );
  }
  if (
    !Number.isInteger(def.execution.trials) ||
    def.execution.trials < 1 ||
    def.execution.trials > effectiveMaxTrials
  ) {
    errors.push(`trials (${def.execution.trials}) must be between 1 and ${effectiveMaxTrials}.`);
  }

  const totalOps =
    Math.max(0, def.workload.operationCount) * Math.max(1, def.execution.trials) +
    Math.max(0, def.execution.warmupIterations);
  const totalBytes = totalOps * Math.max(0, def.workload.payloadBytes);

  return {
    ok: errors.length === 0,
    errors,
    estimatedTotalOperations: totalOps,
    estimatedPayloadBytes: totalBytes,
  };
}

export interface OperationAccounting {
  readonly generated: number;
  readonly admitted: number;
  readonly rejectedBeforeAdmission: number;
  readonly locallyCommitted: number;
  readonly dispatched: number;
  readonly authoritativelyCommitted: number;
  readonly acknowledged: number;
  readonly conflicted: number;
  readonly terminallyRejected: number;
  readonly pending: number;
  readonly unknown: number;
  readonly cancelled: number;
}

export interface GeneratedWorkloadOp {
  readonly index: number;
  readonly key: string;
  readonly opType: WorkloadOpType;
  readonly payloadBytes: number;
  readonly scheduledArrivalMs: number;
  readonly deviceIndex: number;
}

const OP_TYPE_ORDER: readonly WorkloadOpType[] = ['create', 'update', 'delete', 'read'];

function buildWeightedPrefixSums(mix: OperationMix): {
  readonly prefix: readonly number[];
  readonly total: number;
} {
  const weights = [
    Math.max(0, mix.create),
    Math.max(0, mix.update),
    Math.max(0, mix.delete),
    Math.max(0, mix.read),
  ];
  const prefix: number[] = [];
  let sum = 0;
  for (const w of weights) {
    sum += w;
    prefix.push(sum);
  }
  return { prefix, total: sum };
}

function sampleWeightedOp(
  rng: () => number,
  prefix: readonly number[],
  total: number,
): WorkloadOpType {
  if (total <= 0) return 'read';
  const target = rng() * total;
  let lo = 0;
  let hi = prefix.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((prefix[mid] ?? 0) >= target) hi = mid;
    else lo = mid + 1;
  }
  return OP_TYPE_ORDER[lo] ?? 'read';
}

function selectKeyIndex(
  index: number,
  keySpaceSize: number,
  distribution: WorkloadDistribution,
  rng: () => number,
): number {
  const space = Math.max(1, keySpaceSize);
  if (distribution === 'sequential') return index % space;
  if (distribution === 'hotspot') {
    const hotSize = Math.max(1, Math.floor(space * 0.2));
    if (rng() < 0.8) return Math.floor(rng() * hotSize);
    return hotSize + Math.floor(rng() * Math.max(1, space - hotSize));
  }
  if (distribution === 'zipf') {
    // Bounded harmonic power-law approximation (skew s = 1.07).
    const u = Math.max(1e-9, rng());
    const skewed = Math.floor(space * Math.pow(u, 2.5));
    return Math.min(space - 1, Math.max(0, skewed));
  }
  return Math.floor(rng() * space);
}

/**
 * Deterministic seeded workload generator reusing `@synclab/algorithms` Mulberry32 PRNG.
 * Prefix-sum binary search samples operations in `O(log k)`.
 */
export function generateSeededWorkload(
  config: BenchmarkWorkloadConfig,
  maxOperations = DEFAULT_BENCHMARK_SAFETY_BUDGET.maxOperations,
): readonly GeneratedWorkloadOp[] {
  if (!Number.isInteger(config.operationCount) || config.operationCount < 0) {
    throw new Error('operationCount must be a non-negative integer.');
  }
  if (config.operationCount > maxOperations) {
    throw new Error(
      `Requested operationCount (${config.operationCount}) exceeds maxOperations (${maxOperations}).`,
    );
  }
  const rng = createSeededRng(config.seed);
  const { prefix, total } = buildWeightedPrefixSums(config.opMix);
  const arrivalRate = config.targetArrivalRateOpsPerSec ?? 0;
  const intervalMs = arrivalRate > 0 ? 1000 / arrivalRate : 0;
  const devices = Math.max(1, config.deviceCount);

  const ops: GeneratedWorkloadOp[] = [];
  for (let i = 0; i < config.operationCount; i += 1) {
    const keyIdx = selectKeyIndex(i, config.keySpaceSize, config.distribution, rng);
    const opType = sampleWeightedOp(rng, prefix, total);
    const deviceIndex = Math.floor(rng() * devices);
    ops.push({
      index: i,
      key: `rec_${String(keyIdx).padStart(6, '0')}`,
      opType,
      payloadBytes: config.payloadBytes,
      scheduledArrivalMs: Math.round(i * intervalMs * 1000) / 1000,
      deviceIndex,
    });
  }
  return ops;
}

export interface CapacitySimulationInput {
  readonly incomingOpsPerSec: number;
  readonly workers: number;
  readonly workerCapacityPerSec: number;
  readonly durationSec: number;
}

export interface CapacitySimulationResult {
  readonly totalCapacityPerSec: number;
  readonly achievedThroughputPerSec: number;
  readonly netQueueGrowthPerSec: number;
  readonly accumulatedBacklog: number;
  readonly drainTimeSec: number | null;
  readonly capacityExceeded: boolean;
}

/**
 * Pure mathematical queue capacity demonstration (Phase 30 Section 5).
 * Default: 800 ops/s incoming, 4 workers * 150 ops/s = 600 cap, 30s => 6,000 backlog, 10.0s drain.
 * Zero-denominator safe; never claims to represent an executed SyncLab benchmark.
 */
export function simulateWorkloadCapacity(input: CapacitySimulationInput): CapacitySimulationResult {
  const incoming = Math.max(
    0,
    Number.isFinite(input.incomingOpsPerSec) ? input.incomingOpsPerSec : 0,
  );
  const workers = Math.max(0, Number.isFinite(input.workers) ? Math.floor(input.workers) : 0);
  const perWorker = Math.max(
    0,
    Number.isFinite(input.workerCapacityPerSec) ? input.workerCapacityPerSec : 0,
  );
  const duration = Math.max(0, Number.isFinite(input.durationSec) ? input.durationSec : 0);

  const totalCapacityPerSec = workers * perWorker;
  const achievedThroughputPerSec = Math.min(incoming, totalCapacityPerSec);
  const netQueueGrowthPerSec = incoming - totalCapacityPerSec;
  const accumulatedBacklog = Math.max(0, Math.round(netQueueGrowthPerSec * duration));
  const drainTimeSec =
    accumulatedBacklog === 0
      ? 0
      : totalCapacityPerSec > 0
        ? Math.round((accumulatedBacklog / totalCapacityPerSec) * 10) / 10
        : null;

  return {
    totalCapacityPerSec,
    achievedThroughputPerSec,
    netQueueGrowthPerSec,
    accumulatedBacklog,
    drainTimeSec,
    capacityExceeded: netQueueGrowthPerSec > 0,
  };
}

export interface OpenLoopSimulationResult {
  readonly scheduledCount: number;
  readonly admittedCount: number;
  readonly droppedCount: number;
  readonly maxQueueDepth: number;
  readonly schedulingDelaysMs: readonly number[];
  readonly serviceTimesMs: readonly number[];
  readonly endToEndHistogram: FixedHistogramSnapshot;
  readonly serviceHistogram: FixedHistogramSnapshot;
}

/**
 * Bounded open-loop arrival simulator reusing `TokenBucketBudget` & `FixedHistogram`.
 * Explicitly separates scheduling delay (coordinated omission) from service time (`BENCH-026`).
 */
export function simulateBoundedOpenLoop(input: {
  readonly seed: number;
  readonly totalArrivals: number;
  readonly arrivalRateOpsPerSec: number;
  readonly serviceTimeMs: number;
  readonly concurrency: number;
  readonly maxQueueDepth: number;
}): OpenLoopSimulationResult {
  const count = Math.max(0, Math.min(10_000, Math.floor(input.totalArrivals)));
  const rate = Math.max(1, input.arrivalRateOpsPerSec);
  const service = Math.max(0.01, input.serviceTimeMs);
  const concurrency = Math.max(1, Math.floor(input.concurrency));
  const maxQueue = Math.max(1, Math.floor(input.maxQueueDepth));
  const bucket = new TokenBucketBudget(Math.max(1, Math.ceil(rate)), rate, 0);
  const workerFreeAt = new Array<number>(concurrency).fill(0);

  const endToEndHist = new FixedHistogram(DEFAULT_LATENCY_BUCKETS_MS);
  const serviceHist = new FixedHistogram(DEFAULT_LATENCY_BUCKETS_MS);
  const schedulingDelaysMs: number[] = [];
  const serviceTimesMs: number[] = [];
  const rng = createSeededRng(input.seed);

  const intervalMs = 1000 / rate;
  let admittedCount = 0;
  let droppedCount = 0;
  let maxQueueDepthObserved = 0;

  for (let i = 0; i < count; i += 1) {
    const arrivalMs = i * intervalMs;
    if (!bucket.tryConsume(arrivalMs, 1)) {
      droppedCount += 1;
      continue;
    }

    // Count items still waiting behind earliest worker slot.
    let earliestIdx = 0;
    let earliestFree = workerFreeAt[0] ?? 0;
    let busyCount = 0;
    for (let w = 0; w < concurrency; w += 1) {
      const t = workerFreeAt[w] ?? 0;
      if (t > arrivalMs) busyCount += 1;
      if (t < earliestFree) {
        earliestFree = t;
        earliestIdx = w;
      }
    }

    const queueDepthAtArrival = Math.max(
      0,
      busyCount - concurrency + (earliestFree > arrivalMs ? 1 : 0),
    );
    if (earliestFree - arrivalMs > maxQueue * service) {
      droppedCount += 1;
      continue;
    }
    if (queueDepthAtArrival > maxQueueDepthObserved) {
      maxQueueDepthObserved = queueDepthAtArrival;
    }

    const startMs = Math.max(arrivalMs, earliestFree);
    const delayMs = Math.max(0, startMs - arrivalMs);
    const jitterFactor = 0.8 + rng() * 0.4;
    const actualServiceMs = service * jitterFactor;
    workerFreeAt[earliestIdx] = startMs + actualServiceMs;

    admittedCount += 1;
    schedulingDelaysMs.push(delayMs);
    serviceTimesMs.push(actualServiceMs);
    serviceHist.observe(actualServiceMs);
    endToEndHist.observe(delayMs + actualServiceMs);
  }

  return {
    scheduledCount: count,
    admittedCount,
    droppedCount,
    maxQueueDepth: maxQueueDepthObserved,
    schedulingDelaysMs,
    serviceTimesMs,
    endToEndHistogram: endToEndHist.snapshot(),
    serviceHistogram: serviceHist.snapshot(),
  };
}

export interface DistributionSummary {
  readonly sampleCount: number;
  readonly min: number | null;
  readonly max: number | null;
  readonly mean: number | null;
  readonly variance: number | null;
  readonly stdDev: number | null;
  readonly median: number | null;
  readonly iqr: number | null;
  readonly mad: number | null;
  readonly cv: number | null;
}

function sortedQuantile(sorted: readonly number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const idx = (sorted.length - 1) * Math.max(0, Math.min(1, q));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const lv = sorted[lo] ?? 0;
  const hv = sorted[hi] ?? lv;
  return lv + (hv - lv) * (idx - lo);
}

/**
 * Computes robust summary statistics using `WelfordAccumulator` plus sorted quantiles (`BENCH-011`, `BENCH-017`, `BENCH-019`).
 * Returns `null` fields when sampleCount === 0 (missing data never becomes zero).
 */
export function computeDistributionSummary(values: readonly number[]): DistributionSummary {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) {
    return {
      sampleCount: 0,
      min: null,
      max: null,
      mean: null,
      variance: null,
      stdDev: null,
      median: null,
      iqr: null,
      mad: null,
      cv: null,
    };
  }
  const welford = new WelfordAccumulator();
  for (const v of finite) welford.push(v);
  const snap = welford.snapshot();
  const sorted = [...finite].sort((a, b) => a - b);
  const q1 = sortedQuantile(sorted, 0.25);
  const median = sortedQuantile(sorted, 0.5);
  const q3 = sortedQuantile(sorted, 0.75);
  const stdDev = snap.variance !== null ? Math.sqrt(Math.max(0, snap.variance)) : null;
  const absDevs =
    median !== null ? sorted.map((v) => Math.abs(v - median)).sort((a, b) => a - b) : [];
  const mad = sortedQuantile(absDevs, 0.5);
  const cv =
    stdDev !== null && snap.mean !== null && Math.abs(snap.mean) > 1e-12
      ? stdDev / Math.abs(snap.mean)
      : null;

  return {
    sampleCount: snap.count,
    min: snap.min,
    max: snap.max,
    mean: snap.mean,
    variance: snap.variance,
    stdDev,
    median,
    iqr: q1 !== null && q3 !== null ? q3 - q1 : null,
    mad,
    cv,
  };
}

export interface HistogramQuantileSummary {
  readonly sampleCount: number;
  readonly meanMs: number | null;
  readonly p50Ms: number | null;
  readonly p90Ms: number | null;
  readonly p95Ms: number | null;
  readonly p99Ms: number | null;
  readonly tailStable: boolean;
}

export function buildTrialHistogramSummary(
  histSnap: FixedHistogramSnapshot,
): HistogramQuantileSummary {
  return {
    sampleCount: histSnap.totalCount,
    meanMs: histSnap.totalCount > 0 ? histSnap.sum / histSnap.totalCount : null,
    p50Ms: estimateHistogramPercentile(histSnap, 0.5),
    p90Ms: estimateHistogramPercentile(histSnap, 0.9),
    p95Ms: estimateHistogramPercentile(histSnap, 0.95),
    p99Ms: estimateHistogramPercentile(histSnap, 0.99),
    tailStable: histSnap.totalCount >= 100,
  };
}

export interface ScalabilityMetrics {
  readonly speedup: number | null;
  readonly parallelEfficiency: number | null;
  readonly throughputChangeRatio: number | null;
}

/**
 * Computes speedup, parallel efficiency, and relative throughput change (`zero`-denominator safe).
 */
export function computeScalabilityMetrics(input: {
  readonly baselineDurationMs: number;
  readonly candidateDurationMs: number;
  readonly baselineThroughputOpsPerSec: number;
  readonly candidateThroughputOpsPerSec: number;
  readonly concurrencyRatio: number;
}): ScalabilityMetrics {
  const speedup =
    input.candidateDurationMs > 0 && input.baselineDurationMs > 0
      ? input.baselineDurationMs / input.candidateDurationMs
      : null;
  const parallelEfficiency =
    speedup !== null && input.concurrencyRatio > 0 ? speedup / input.concurrencyRatio : null;
  const throughputChangeRatio =
    input.baselineThroughputOpsPerSec > 0
      ? (input.candidateThroughputOpsPerSec - input.baselineThroughputOpsPerSec) /
        input.baselineThroughputOpsPerSec
      : null;
  return { speedup, parallelEfficiency, throughputChangeRatio };
}

export interface TrialMeasurement {
  readonly trialIndex: number;
  readonly operationsCompleted: number;
  readonly operationsFailed: number;
  readonly durationMs: number;
  readonly achievedOpsPerSec: number | null;
  readonly harnessOverheadMs: number;
  readonly histogram: FixedHistogramSnapshot;
}

export interface BenchmarkRunResultV1 {
  readonly runId: string;
  readonly definitionId: string;
  readonly definitionRevision: number;
  readonly lifecycleState: BenchmarkLifecycleState;
  readonly correctnessPassed: boolean;
  readonly correctnessDetail: string;
  readonly acceptanceStatus: 'accepted' | 'failed_correctness' | 'cancelled' | 'failed';
  readonly environment: EnvironmentFingerprint;
  readonly seed: number;
  readonly warmupIterationsCompleted: number;
  readonly warmupDurationMs: number;
  readonly offeredOpsPerSec: number | null;
  readonly achievedOpsPerSec: number | null;
  readonly peakHeapBytes: number | null;
  readonly trials: readonly TrialMeasurement[];
  readonly mergedHistogram: FixedHistogramSnapshot;
  readonly latencySummary: HistogramQuantileSummary;
  readonly trialThroughputStats: DistributionSummary;
  readonly harnessOverheadMsTotal: number;
  readonly accounting: OperationAccounting;
}

function readHeapUsedBytes(): number | null {
  if (typeof process !== 'undefined' && typeof process.memoryUsage === 'function') {
    return process.memoryUsage().heapUsed;
  }
  const perf = (globalThis as { performance?: { memory?: { usedJSHeapSize?: number } } })
    .performance;
  return typeof perf?.memory?.usedJSHeapSize === 'number' ? perf.memory.usedJSHeapSize : null;
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/**
 * Executes a bounded synchronous/async microbenchmark with strict warm-up separation,
 * independent measured trials, histogram merging, cooperative cancellation, and
 * correctness-first acceptance (`BENCH-001`–`004`, `BENCH-010`, `BENCH-015`, `BENCH-024`, `BENCH-027`).
 */
export async function runMicrobenchmark(options: {
  readonly runId: string;
  readonly definitionId: string;
  readonly definitionRevision: number;
  readonly seed: number;
  readonly warmupIterations: number;
  readonly trials: number;
  readonly iterationsPerTrial: number;
  readonly environment: EnvironmentFingerprint;
  readonly executeIteration: (iterationIndex: number, isWarmup: boolean) => void | Promise<void>;
  readonly verifyCorrectness: () => { readonly passed: boolean; readonly detail: string };
  readonly shouldCancel?: () => boolean;
}): Promise<BenchmarkRunResultV1> {
  const warmupStart = nowMs();
  let warmupCompleted = 0;
  for (let w = 0; w < options.warmupIterations; w += 1) {
    if (options.shouldCancel?.()) break;
    await options.executeIteration(w, true);
    warmupCompleted += 1;
  }
  const warmupDurationMs = Math.max(0, nowMs() - warmupStart);

  const trials: TrialMeasurement[] = [];
  let mergedHist = new FixedHistogram(DEFAULT_LATENCY_BUCKETS_MS).snapshot();
  let totalCompleted = 0;
  let totalFailed = 0;
  let totalCancelled = 0;
  let totalHarnessOverheadMs = 0;
  let peakHeapBytes = readHeapUsedBytes();
  let cancelled = options.shouldCancel?.() ?? false;

  const trialThroughputs: number[] = [];

  for (let t = 0; t < options.trials; t += 1) {
    if (cancelled || options.shouldCancel?.()) {
      cancelled = true;
      totalCancelled += (options.trials - t) * options.iterationsPerTrial;
      break;
    }

    const hist = new FixedHistogram(DEFAULT_LATENCY_BUCKETS_MS);
    let completed = 0;
    let failed = 0;
    let overheadMs = 0;
    const trialStart = nowMs();

    for (let i = 0; i < options.iterationsPerTrial; i += 1) {
      if (options.shouldCancel?.()) {
        cancelled = true;
        totalCancelled += options.iterationsPerTrial - i;
        break;
      }
      const iterStart = nowMs();
      try {
        await options.executeIteration(i, false);
        completed += 1;
      } catch {
        failed += 1;
      }
      const iterEnd = nowMs();
      const recordStart = nowMs();
      hist.observe(Math.max(0, iterEnd - iterStart));
      overheadMs += Math.max(0, nowMs() - recordStart);
    }

    const durationMs = Math.max(0.001, nowMs() - trialStart);
    const throughput = completed > 0 ? (completed / durationMs) * 1000 : null;
    if (throughput !== null) trialThroughputs.push(throughput);

    const histSnap = hist.snapshot();
    mergedHist = mergeHistograms(mergedHist, histSnap);
    totalCompleted += completed;
    totalFailed += failed;
    totalHarnessOverheadMs += overheadMs;

    const currentHeap = readHeapUsedBytes();
    if (currentHeap !== null) {
      peakHeapBytes = peakHeapBytes === null ? currentHeap : Math.max(peakHeapBytes, currentHeap);
    }

    trials.push({
      trialIndex: t,
      operationsCompleted: completed,
      operationsFailed: failed,
      durationMs,
      achievedOpsPerSec: throughput,
      harnessOverheadMs: overheadMs,
      histogram: histSnap,
    });
  }

  const correctness = options.verifyCorrectness();
  const totalGenerated = options.trials * options.iterationsPerTrial;
  const trialThroughputStats = computeDistributionSummary(trialThroughputs);
  const lifecycleState: BenchmarkLifecycleState = cancelled ? 'cancelled' : 'completed';
  const acceptanceStatus: BenchmarkRunResultV1['acceptanceStatus'] = cancelled
    ? 'cancelled'
    : !correctness.passed
      ? 'failed_correctness'
      : 'accepted';

  return {
    runId: options.runId,
    definitionId: options.definitionId,
    definitionRevision: options.definitionRevision,
    lifecycleState,
    correctnessPassed: correctness.passed,
    correctnessDetail: correctness.detail,
    acceptanceStatus,
    environment: options.environment,
    seed: options.seed,
    warmupIterationsCompleted: warmupCompleted,
    warmupDurationMs,
    offeredOpsPerSec: null, // closed-loop benchmark has no independent arrival rate
    achievedOpsPerSec: trialThroughputStats.mean,
    peakHeapBytes,
    trials,
    mergedHistogram: mergedHist,
    latencySummary: buildTrialHistogramSummary(mergedHist),
    trialThroughputStats,
    harnessOverheadMsTotal: totalHarnessOverheadMs,
    accounting: {
      generated: totalGenerated,
      admitted: totalCompleted + totalFailed,
      rejectedBeforeAdmission: 0,
      locallyCommitted: totalCompleted,
      dispatched: totalCompleted + totalFailed,
      authoritativelyCommitted: totalCompleted,
      acknowledged: totalCompleted,
      conflicted: 0,
      terminallyRejected: totalFailed,
      pending: 0,
      unknown: 0,
      cancelled: totalCancelled,
    },
  };
}

export interface RegressionPolicy {
  readonly maxThroughputDropRatio: number; // 0.10 => -10%
  readonly maxP95IncreaseRatio: number; // 0.15 => +15%
  readonly maxMemoryIncreaseRatio: number; // 0.20 => +20%
  readonly failOnCorrectnessViolation: boolean;
  readonly minTrialsForSignificance: number;
}

export const DEFAULT_REGRESSION_POLICY: RegressionPolicy = {
  maxThroughputDropRatio: 0.1,
  maxP95IncreaseRatio: 0.15,
  maxMemoryIncreaseRatio: 0.2,
  failOnCorrectnessViolation: true,
  minTrialsForSignificance: 3,
};

export type RegressionVerdict =
  | 'improved'
  | 'within_tolerance'
  | 'potential_regression'
  | 'confirmed_policy_violation'
  | 'incompatible'
  | 'insufficient_evidence';

export interface MetricDelta {
  readonly baseline: number | null;
  readonly candidate: number | null;
  readonly absoluteDelta: number | null;
  readonly ratioDelta: number | null;
}

export interface BenchmarkComparisonReport {
  readonly verdict: RegressionVerdict;
  readonly compatibility: EnvironmentCompatibilityResult;
  readonly throughputDelta: MetricDelta;
  readonly p95LatencyDelta: MetricDelta;
  readonly memoryDelta: MetricDelta;
  readonly findings: readonly string[];
}

function calcDelta(baseline: number | null, candidate: number | null): MetricDelta {
  if (baseline === null || candidate === null) {
    return { baseline, candidate, absoluteDelta: null, ratioDelta: null };
  }
  const absoluteDelta = candidate - baseline;
  const ratioDelta = baseline > 0 ? absoluteDelta / baseline : null;
  return { baseline, candidate, absoluteDelta, ratioDelta };
}

/**
 * Compares compatible baseline and candidate benchmark runs (`BENCH-012`, `BENCH-020`, `BENCH-027`).
 * Correctness failure IMMEDIATELY triggers `confirmed_policy_violation`.
 */
export function compareBenchmarkRuns(
  baseline: BenchmarkRunResultV1,
  candidate: BenchmarkRunResultV1,
  policy: RegressionPolicy = DEFAULT_REGRESSION_POLICY,
): BenchmarkComparisonReport {
  const compatibility = checkEnvironmentCompatibility(baseline.environment, candidate.environment);
  const throughputDelta = calcDelta(baseline.achievedOpsPerSec, candidate.achievedOpsPerSec);
  const p95LatencyDelta = calcDelta(baseline.latencySummary.p95Ms, candidate.latencySummary.p95Ms);
  const memoryDelta = calcDelta(baseline.peakHeapBytes, candidate.peakHeapBytes);
  const findings: string[] = [];

  if (!compatibility.compatible) {
    return {
      verdict: 'incompatible',
      compatibility,
      throughputDelta,
      p95LatencyDelta,
      memoryDelta,
      findings: compatibility.reasons,
    };
  }

  if (policy.failOnCorrectnessViolation && !candidate.correctnessPassed) {
    findings.push(`Correctness failure invalidates acceptance: ${candidate.correctnessDetail}`);
    return {
      verdict: 'confirmed_policy_violation',
      compatibility,
      throughputDelta,
      p95LatencyDelta,
      memoryDelta,
      findings,
    };
  }

  if (
    baseline.trials.length < policy.minTrialsForSignificance ||
    candidate.trials.length < policy.minTrialsForSignificance ||
    throughputDelta.baseline === null ||
    throughputDelta.candidate === null
  ) {
    findings.push(
      `Insufficient trial evidence (baseline=${baseline.trials.length}, candidate=${candidate.trials.length}, required=${policy.minTrialsForSignificance}).`,
    );
    return {
      verdict: 'insufficient_evidence',
      compatibility,
      throughputDelta,
      p95LatencyDelta,
      memoryDelta,
      findings,
    };
  }

  let violation = false;
  let improved = false;

  if (
    throughputDelta.ratioDelta !== null &&
    throughputDelta.ratioDelta < -policy.maxThroughputDropRatio
  ) {
    violation = true;
    findings.push(
      `Throughput dropped ${(Math.abs(throughputDelta.ratioDelta) * 100).toFixed(1)}% (limit ${(policy.maxThroughputDropRatio * 100).toFixed(1)}%).`,
    );
  } else if (throughputDelta.ratioDelta !== null && throughputDelta.ratioDelta > 0.05) {
    improved = true;
    findings.push(`Throughput improved +${(throughputDelta.ratioDelta * 100).toFixed(1)}%.`);
  }

  if (
    p95LatencyDelta.ratioDelta !== null &&
    p95LatencyDelta.ratioDelta > policy.maxP95IncreaseRatio
  ) {
    violation = true;
    findings.push(
      `P95 latency increased +${(p95LatencyDelta.ratioDelta * 100).toFixed(1)}% (limit +${(policy.maxP95IncreaseRatio * 100).toFixed(1)}%).`,
    );
  }

  if (memoryDelta.ratioDelta !== null && memoryDelta.ratioDelta > policy.maxMemoryIncreaseRatio) {
    violation = true;
    findings.push(
      `Peak heap increased +${(memoryDelta.ratioDelta * 100).toFixed(1)}% (limit +${(policy.maxMemoryIncreaseRatio * 100).toFixed(1)}%).`,
    );
  }

  return {
    verdict: violation ? 'confirmed_policy_violation' : improved ? 'improved' : 'within_tolerance',
    compatibility,
    throughputDelta,
    p95LatencyDelta,
    memoryDelta,
    findings,
  };
}

export type ArenaAlgorithmId =
  | 'g_counter_merge'
  | 'pn_counter_merge'
  | 'or_set_merge'
  | 'structural_diff'
  | 'myers_line_diff'
  | 'merkle_tree_build';

export type ArenaThroughputUnit = 'merges/s' | 'diffs/s' | 'builds/s';

export type ArenaVerificationStatus = 'passed' | 'failed' | 'inconclusive';

export interface ArenaAssertion {
  readonly id: string;
  readonly label: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface ArenaExecutionOptions {
  /** Number of algorithm invocations measured inside a single monotonic timer bracket (1–500). */
  readonly executionsPerBatch?: number;
}

export interface ArenaAlgorithmMeta {
  readonly id: ArenaAlgorithmId;
  readonly name: string;
  readonly version: string;
  readonly complexity: string;
  readonly complexityDetail: string;
  readonly throughputUnit: ArenaThroughputUnit;
  readonly sourcePath: string;
  readonly description: string;
  readonly maxSafeInputSize: number;
}

export const ALGORITHM_ARENA_CATALOG: readonly ArenaAlgorithmMeta[] = [
  {
    id: 'g_counter_merge',
    name: 'G-Counter State Merge',
    version: 'g-counter@1',
    complexity: 'O(R)',
    complexityDetail: 'Linear replica-wise BigInt max over R replicas.',
    throughputUnit: 'merges/s',
    sourcePath: 'packages/algorithms/src/crdt/g-counter.ts',
    description: 'Replica-wise max merge over BigInt decimal counters.',
    maxSafeInputSize: 128,
  },
  {
    id: 'pn_counter_merge',
    name: 'PN-Counter State Merge',
    version: 'pn-counter@1',
    complexity: 'O(R)',
    complexityDetail: 'Dual positive and negative G-Counter max over R replicas.',
    throughputUnit: 'merges/s',
    sourcePath: 'packages/algorithms/src/crdt/pn-counter.ts',
    description: 'Dual positive/negative G-Counter semilattice merge.',
    maxSafeInputSize: 128,
  },
  {
    id: 'or_set_merge',
    name: 'OR-Set Observed-Remove Merge',
    version: 'or-set@1',
    complexity: 'O(N log N)',
    complexityDetail: 'Dot-tagged union with observed tombstone subtraction and canonical sorting.',
    throughputUnit: 'merges/s',
    sourcePath: 'packages/algorithms/src/crdt/or-set.ts',
    description: 'Add-wins dot-tagged set union with observed tombstone subtraction.',
    maxSafeInputSize: 400,
  },
  {
    id: 'structural_diff',
    name: 'Structural JSON Diff',
    version: 'struct-diff@1',
    complexity: 'O(K)',
    complexityDetail: 'Iterative pointer-based traversal across K object keys.',
    throughputUnit: 'diffs/s',
    sourcePath: 'packages/algorithms/src/diff/structural-diff.ts',
    description: 'Deterministic iterative pointer-based structural JSON comparison.',
    maxSafeInputSize: 2_000,
  },
  {
    id: 'myers_line_diff',
    name: 'Bounded Myers Line Diff',
    version: 'myers-line-diff@1',
    complexity: 'O((N+M)·D)',
    complexityDetail: 'Shortest-edit-script diff bounded by max edit distance D over N+M lines.',
    throughputUnit: 'diffs/s',
    sourcePath: 'packages/algorithms/src/diff/text-diff.ts',
    description: 'Shortest-edit-script line diff with explicit truncation bounds.',
    maxSafeInputSize: 1_000,
  },
  {
    id: 'merkle_tree_build',
    name: 'Merkle Radix Tree Build',
    version: 'merkle-radix@1',
    complexity: 'O(N·D + N log N)',
    complexityDetail:
      'O(N·D) SHA-256 prefix bucket routing + O(N log(N/B^D)) leaf sort + O(M) internal SHA-256 node hashes (excludes pre-timed record fingerprinting).',
    throughputUnit: 'builds/s',
    sourcePath: 'packages/algorithms/src/merkle/tree-builder.ts',
    description: 'SHA-256 domain-separated deterministic radix tree construction.',
    maxSafeInputSize: 500,
  },
];

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;

export interface ArenaExecutionResult {
  readonly algorithmId: ArenaAlgorithmId;
  readonly algorithmVersion: string;
  readonly inputSize: number;
  readonly seed: number;
  /** Effective duration per single algorithm invocation (`batchDurationMs / executionsPerBatch`). */
  readonly durationMs: number;
  /** Total raw monotonic duration of the timed batch bracket. */
  readonly batchDurationMs: number;
  readonly executionsPerBatch: number;
  readonly measurementMethod: 'single_invocation' | 'batched_invocation';
  readonly belowTimerResolution: boolean;
  readonly throughputUnit: ArenaThroughputUnit;
  readonly inputFingerprint: string;
  readonly rootDigest: string | null;
  readonly assertions: readonly ArenaAssertion[];
  readonly verificationStatus: ArenaVerificationStatus;
  readonly correctnessPassed: boolean;
  readonly verificationSummary: string;
  readonly outputSummary: string;
}

/**
 * Runs a curated, isolated algorithm microbenchmark using real `@synclab/algorithms` code.
 *
 * Integrity guarantees:
 * - Deterministic seeded input generation runs strictly outside the timed interval.
 * - Exactly `executionsPerBatch` algorithm invocations run inside the monotonic clock bracket.
 * - Correctness assertions (commutativity, idempotence, order invariance, mutation sensitivity,
 *   known edit counts) always execute strictly outside the timed interval.
 * - Zero fabricated timings, zero arbitrary JS / `eval`, zero external network calls (`BENCH-016`, `BENCH-022`).
 */
export async function executeArenaAlgorithm(
  algorithmId: ArenaAlgorithmId,
  rawInputSize: number,
  seed: number,
  options?: ArenaExecutionOptions,
): Promise<ArenaExecutionResult> {
  const meta = ALGORITHM_ARENA_CATALOG.find((a) => a.id === algorithmId);
  if (!meta) throw new Error(`Unknown algorithm "${algorithmId}".`);
  const inputSize = Math.max(10, Math.min(meta.maxSafeInputSize, Math.floor(rawInputSize)));
  const executionsPerBatch = Math.max(
    1,
    Math.min(500, Math.floor(options?.executionsPerBatch ?? 1)),
  );
  const measurementMethod: 'single_invocation' | 'batched_invocation' =
    executionsPerBatch > 1 ? 'batched_invocation' : 'single_invocation';
  const rng = createSeededRng(seed);
  const inputFingerprint = await sha256HexUtf8(
    `${algorithmId}|${meta.version}|n=${inputSize}|seed=${seed}`,
  );

  if (algorithmId === 'g_counter_merge') {
    const leftCounts: Record<string, string> = {};
    const rightCounts: Record<string, string> = {};
    for (let i = 0; i < inputSize; i += 1) {
      const id = `dev_${String(i).padStart(4, '0')}`;
      leftCounts[id] = String(Math.floor(rng() * 1000) + 1);
      rightCounts[id] = String(Math.floor(rng() * 1000) + 1);
    }
    const leftState = { counts: leftCounts };
    const rightState = { counts: rightCounts };

    let mergedAB = G_COUNTER_V1.merge(leftState, rightState);
    const start = nowMs();
    for (let i = 0; i < executionsPerBatch; i += 1) {
      mergedAB = G_COUNTER_V1.merge(leftState, rightState);
    }
    const batchDurationMs = Math.max(0, nowMs() - start);
    const durationMs = batchDurationMs / executionsPerBatch;
    const belowTimerResolution = batchDurationMs === 0;

    // Verification strictly outside timed bracket.
    const mergedBA = G_COUNTER_V1.merge(rightState, leftState);
    const mergedAA = G_COUNTER_V1.merge(leftState, leftState);
    const commutative = G_COUNTER_V1.equals(mergedAB, mergedBA);
    const idempotent = G_COUNTER_V1.equals(mergedAA, leftState);
    const total = G_COUNTER_V1.value(mergedAB);
    const nonNegative = total >= 0n;
    const assertions: ArenaAssertion[] = [
      {
        id: 'commutativity',
        label: 'Commutativity',
        passed: commutative,
        detail: commutative
          ? 'merge(A, B) equals merge(B, A).'
          : 'merge(A, B) diverged from merge(B, A).',
      },
      {
        id: 'idempotence',
        label: 'Idempotence',
        passed: idempotent,
        detail: idempotent ? 'merge(A, A) equals A.' : 'merge(A, A) altered replica state.',
      },
      {
        id: 'monotonic_total',
        label: 'Non-negative sum',
        passed: nonNegative,
        detail: `Merged BigInt sum = ${total.toString()}.`,
      },
    ];
    const correctnessPassed = assertions.every((a) => a.passed);
    const verificationStatus: ArenaVerificationStatus = !correctnessPassed
      ? 'failed'
      : belowTimerResolution
        ? 'inconclusive'
        : 'passed';

    return {
      algorithmId,
      algorithmVersion: meta.version,
      inputSize,
      seed,
      durationMs,
      batchDurationMs,
      executionsPerBatch,
      measurementMethod,
      belowTimerResolution,
      throughputUnit: meta.throughputUnit,
      inputFingerprint,
      rootDigest: null,
      assertions,
      verificationStatus,
      correctnessPassed,
      outputSummary: `sum=${total.toString()} across ${inputSize} replicas`,
      verificationSummary: correctnessPassed
        ? `Commutative & idempotent across ${inputSize} replicas (sum=${total.toString()}).`
        : 'G-Counter semilattice invariant failed.',
    };
  }

  if (algorithmId === 'pn_counter_merge') {
    const lp: Record<string, string> = {};
    const ln: Record<string, string> = {};
    const rp: Record<string, string> = {};
    const rn: Record<string, string> = {};
    for (let i = 0; i < inputSize; i += 1) {
      const id = `dev_${String(i).padStart(4, '0')}`;
      lp[id] = String(Math.floor(rng() * 500) + 1);
      ln[id] = String(Math.floor(rng() * 200) + 1);
      rp[id] = String(Math.floor(rng() * 500) + 1);
      rn[id] = String(Math.floor(rng() * 200) + 1);
    }
    const leftState = { positive: { counts: lp }, negative: { counts: ln } };
    const rightState = { positive: { counts: rp }, negative: { counts: rn } };

    let ab = PN_COUNTER_V1.merge(leftState, rightState);
    const start = nowMs();
    for (let i = 0; i < executionsPerBatch; i += 1) {
      ab = PN_COUNTER_V1.merge(leftState, rightState);
    }
    const batchDurationMs = Math.max(0, nowMs() - start);
    const durationMs = batchDurationMs / executionsPerBatch;
    const belowTimerResolution = batchDurationMs === 0;

    // Verification strictly outside timed bracket.
    const ba = PN_COUNTER_V1.merge(rightState, leftState);
    const aa = PN_COUNTER_V1.merge(leftState, leftState);
    const commutative = PN_COUNTER_V1.equals(ab, ba);
    const idempotent = PN_COUNTER_V1.equals(aa, leftState);
    const netValue = PN_COUNTER_V1.value(ab);
    const expectedNet = G_COUNTER_V1.value(ab.positive) - G_COUNTER_V1.value(ab.negative);
    const netMatches = netValue === expectedNet;
    const assertions: ArenaAssertion[] = [
      {
        id: 'commutativity',
        label: 'Commutativity',
        passed: commutative,
        detail: commutative
          ? 'merge(A, B) equals merge(B, A).'
          : 'merge(A, B) diverged from merge(B, A).',
      },
      {
        id: 'idempotence',
        label: 'Idempotence',
        passed: idempotent,
        detail: idempotent ? 'merge(A, A) equals A.' : 'merge(A, A) altered replica state.',
      },
      {
        id: 'net_balance',
        label: 'P - N balance',
        passed: netMatches,
        detail: `net=${netValue.toString()} (positive minus negative counters).`,
      },
    ];
    const correctnessPassed = assertions.every((a) => a.passed);
    const verificationStatus: ArenaVerificationStatus = !correctnessPassed
      ? 'failed'
      : belowTimerResolution
        ? 'inconclusive'
        : 'passed';

    return {
      algorithmId,
      algorithmVersion: meta.version,
      inputSize,
      seed,
      durationMs,
      batchDurationMs,
      executionsPerBatch,
      measurementMethod,
      belowTimerResolution,
      throughputUnit: meta.throughputUnit,
      inputFingerprint,
      rootDigest: null,
      assertions,
      verificationStatus,
      correctnessPassed,
      outputSummary: `net=${netValue.toString()} across ${inputSize} replicas`,
      verificationSummary: correctnessPassed
        ? `Commutative & idempotent PN-Counter (${inputSize} replicas, net=${netValue.toString()}).`
        : 'PN-Counter semilattice invariant failed.',
    };
  }

  if (algorithmId === 'or_set_merge') {
    const leftAdds: Record<string, readonly string[]> = {};
    const rightAdds: Record<string, readonly string[]> = {};
    const removed: string[] = [];
    for (let i = 0; i < inputSize; i += 1) {
      const tag = `tag_${String(i).padStart(4, '0')}`;
      leftAdds[tag] = [`dev_a:${i}`];
      rightAdds[tag] = [`dev_b:${i}`];
      if (i % 5 === 0) removed.push(`dev_a:${i}`);
    }
    const leftState = { adds: leftAdds, removedDots: removed };
    const rightState = { adds: rightAdds, removedDots: [] };

    let ab = OR_SET_V1.merge(leftState, rightState);
    const start = nowMs();
    for (let i = 0; i < executionsPerBatch; i += 1) {
      ab = OR_SET_V1.merge(leftState, rightState);
    }
    const batchDurationMs = Math.max(0, nowMs() - start);
    const durationMs = batchDurationMs / executionsPerBatch;
    const belowTimerResolution = batchDurationMs === 0;

    // Verification strictly outside timed bracket.
    const ba = OR_SET_V1.merge(rightState, leftState);
    const aa = OR_SET_V1.merge(leftState, leftState);
    const commutative = OR_SET_V1.equals(ab, ba);
    const idempotent = OR_SET_V1.equals(aa, leftState);
    const activeElements = OR_SET_V1.value(ab);
    const addWinsOk = activeElements.length === inputSize;
    const assertions: ArenaAssertion[] = [
      {
        id: 'commutativity',
        label: 'Commutativity',
        passed: commutative,
        detail: commutative
          ? 'merge(A, B) equals merge(B, A).'
          : 'merge(A, B) diverged from merge(B, A).',
      },
      {
        id: 'idempotence',
        label: 'Idempotence',
        passed: idempotent,
        detail: idempotent ? 'merge(A, A) equals A.' : 'merge(A, A) altered dot set.',
      },
      {
        id: 'add_wins',
        label: 'Add-wins cardinality',
        passed: addWinsOk,
        detail: `Observed ${activeElements.length}/${inputSize} active elements after tombstone subtraction.`,
      },
    ];
    const correctnessPassed = assertions.every((a) => a.passed);
    const verificationStatus: ArenaVerificationStatus = !correctnessPassed
      ? 'failed'
      : belowTimerResolution
        ? 'inconclusive'
        : 'passed';

    return {
      algorithmId,
      algorithmVersion: meta.version,
      inputSize,
      seed,
      durationMs,
      batchDurationMs,
      executionsPerBatch,
      measurementMethod,
      belowTimerResolution,
      throughputUnit: meta.throughputUnit,
      inputFingerprint,
      rootDigest: null,
      assertions,
      verificationStatus,
      correctnessPassed,
      outputSummary: `${activeElements.length} active elements`,
      verificationSummary: correctnessPassed
        ? `Add-wins OR-Set verified (${activeElements.length} active elements).`
        : 'OR-Set merge invariant failed.',
    };
  }

  if (algorithmId === 'structural_diff') {
    const left: Record<string, unknown> = {};
    const right: Record<string, unknown> = {};
    for (let i = 0; i < inputSize; i += 1) {
      const key = `k_${String(i).padStart(5, '0')}`;
      const val = Math.floor(rng() * 1000);
      left[key] = val;
      right[key] = i % 10 === 0 ? val + 1 : val;
    }
    const expectedChanges = Math.ceil(inputSize / 10);

    let diffs = computeStructuralDiff(left, right, { maxEntries: inputSize + 10 });
    const start = nowMs();
    for (let i = 0; i < executionsPerBatch; i += 1) {
      diffs = computeStructuralDiff(left, right, { maxEntries: inputSize + 10 });
    }
    const batchDurationMs = Math.max(0, nowMs() - start);
    const durationMs = batchDurationMs / executionsPerBatch;
    const belowTimerResolution = batchDurationMs === 0;

    // Verification strictly outside timed bracket.
    const countMatches = diffs.length === expectedChanges;
    const validPaths = diffs.every((d) => typeof d.path === 'string' && d.path.length > 0);
    const repeat = computeStructuralDiff(left, right, { maxEntries: inputSize + 10 });
    const deterministic =
      repeat.length === diffs.length && repeat.every((d, idx) => d.path === diffs[idx]?.path);
    const assertions: ArenaAssertion[] = [
      {
        id: 'exact_count',
        label: 'Exact diff count',
        passed: countMatches,
        detail: `Expected ${expectedChanges} changed keys, detected ${diffs.length}.`,
      },
      {
        id: 'valid_paths',
        label: 'Valid JSON paths',
        passed: validPaths,
        detail: validPaths
          ? 'Every diff entry contains a non-empty path.'
          : 'Empty diff path found.',
      },
      {
        id: 'determinism',
        label: 'Deterministic output',
        passed: deterministic,
        detail: deterministic
          ? 'Repeated comparison matched path-for-path.'
          : 'Output order diverged.',
      },
    ];
    const correctnessPassed = assertions.every((a) => a.passed);
    const verificationStatus: ArenaVerificationStatus = !correctnessPassed
      ? 'failed'
      : belowTimerResolution
        ? 'inconclusive'
        : 'passed';

    return {
      algorithmId,
      algorithmVersion: meta.version,
      inputSize,
      seed,
      durationMs,
      batchDurationMs,
      executionsPerBatch,
      measurementMethod,
      belowTimerResolution,
      throughputUnit: meta.throughputUnit,
      inputFingerprint,
      rootDigest: null,
      assertions,
      verificationStatus,
      correctnessPassed,
      outputSummary: `${diffs.length} changed keys of ${inputSize}`,
      verificationSummary: correctnessPassed
        ? `Detected exactly ${diffs.length} changed keys across ${inputSize} fields.`
        : `Expected ${expectedChanges} diffs, observed ${diffs.length}.`,
    };
  }

  if (algorithmId === 'myers_line_diff') {
    const leftLines: string[] = [];
    const rightLines: string[] = [];
    for (let i = 0; i < inputSize; i += 1) {
      const base = `line_${i}_v${Math.floor(rng() * 100)}`;
      leftLines.push(base);
      rightLines.push(i % 20 === 0 ? `${base}_edited` : base);
    }
    const leftText = leftLines.join('\n');
    const rightText = rightLines.join('\n');
    const expectedChanges = Math.ceil(inputSize / 20);

    let diff = computeLineDiff(leftText, rightText);
    const start = nowMs();
    for (let i = 0; i < executionsPerBatch; i += 1) {
      diff = computeLineDiff(leftText, rightText);
    }
    const batchDurationMs = Math.max(0, nowMs() - start);
    const durationMs = batchDurationMs / executionsPerBatch;
    const belowTimerResolution = batchDurationMs === 0;

    // Verification strictly outside timed bracket.
    const countsMatch =
      diff.addedCount === expectedChanges && diff.removedCount === expectedChanges;
    const repeat = computeLineDiff(leftText, rightText);
    const deterministic =
      repeat.addedCount === diff.addedCount &&
      repeat.removedCount === diff.removedCount &&
      repeat.truncated === diff.truncated;
    const assertions: ArenaAssertion[] = [
      {
        id: 'exact_edits',
        label: 'Exact edit counts',
        passed: diff.truncated ? diff.addedCount > 0 && diff.removedCount > 0 : countsMatch,
        detail: diff.truncated
          ? `Truncated output reported +${diff.addedCount}/-${diff.removedCount} edits.`
          : `Expected +${expectedChanges}/-${expectedChanges} edits, observed +${diff.addedCount}/-${diff.removedCount}.`,
      },
      {
        id: 'truncation_check',
        label: 'Truncation status',
        passed: !diff.truncated,
        detail: diff.truncated
          ? 'Edit script hit Myers truncation bound.'
          : 'Complete shortest edit script computed.',
      },
      {
        id: 'determinism',
        label: 'Deterministic output',
        passed: deterministic,
        detail: deterministic
          ? 'Repeated diff produced identical edit counts.'
          : 'Edit counts changed across runs.',
      },
    ];
    const correctnessPassed = assertions.every((a) => a.passed);
    const verificationStatus: ArenaVerificationStatus = !correctnessPassed
      ? 'failed'
      : belowTimerResolution
        ? 'inconclusive'
        : 'passed';

    return {
      algorithmId,
      algorithmVersion: meta.version,
      inputSize,
      seed,
      durationMs,
      batchDurationMs,
      executionsPerBatch,
      measurementMethod,
      belowTimerResolution,
      throughputUnit: meta.throughputUnit,
      inputFingerprint,
      rootDigest: null,
      assertions,
      verificationStatus,
      correctnessPassed,
      outputSummary: `+${diff.addedCount} / -${diff.removedCount} lines (truncated=${String(diff.truncated)})`,
      verificationSummary: `Myers diff: +${diff.addedCount} / -${diff.removedCount} lines (truncated=${String(diff.truncated)}).`,
    };
  }

  // merkle_tree_build — record fingerprinting happens strictly outside the timed tree-build bracket.
  const records = [];
  for (let i = 0; i < inputSize; i += 1) {
    records.push(
      await computeRecordFingerprint('authoritative-replica-state', {
        workspaceId: 'ws-bench',
        projectId: 'proj-bench',
        collectionId: 'items',
        recordId: `rec_${String(i).padStart(5, '0')}`,
        recordIncarnation: '1',
        schemaVersion: 1,
        stateKind: 'active',
        revision: '1',
        deletedAt: null,
        payload: { qty: Math.floor(rng() * 100) },
      }),
    );
  }
  const merkleInputFingerprint = await sha256HexUtf8(
    `${algorithmId}|${meta.version}|n=${inputSize}|seed=${seed}|${records.map((r) => r.digest).join(',')}`,
  );

  let tree = await buildMerkleTree({
    workspaceId: 'ws-bench',
    projectId: 'proj-bench',
    comparisonMode: 'authoritative-replica-state',
    comparisonBoundary: 'arena-v1',
    records,
  });
  const start = nowMs();
  for (let i = 0; i < executionsPerBatch; i += 1) {
    tree = await buildMerkleTree({
      workspaceId: 'ws-bench',
      projectId: 'proj-bench',
      comparisonMode: 'authoritative-replica-state',
      comparisonBoundary: 'arena-v1',
      records,
    });
  }
  const batchDurationMs = Math.max(0, nowMs() - start);
  const durationMs = batchDurationMs / executionsPerBatch;
  const belowTimerResolution = batchDurationMs === 0;

  // Correctness verification strictly outside the timed bracket.
  const validHexRoot = SHA256_HEX_PATTERN.test(tree.manifest.rootDigest);
  const manifestValid =
    tree.manifest.recordCount === inputSize &&
    tree.manifest.tombstoneCount === 0 &&
    tree.manifest.nodeCount >= 1;

  // Canonical order invariance: reversing input records must yield the exact same root digest.
  const reversedTree = await buildMerkleTree({
    workspaceId: 'ws-bench',
    projectId: 'proj-bench',
    comparisonMode: 'authoritative-replica-state',
    comparisonBoundary: 'arena-v1',
    records: [...records].reverse(),
  });
  const orderInvariant = reversedTree.manifest.rootDigest === tree.manifest.rootDigest;

  // Mutation sensitivity: modifying record 0 must produce a strictly different root digest.
  const mutatedRecords = [...records];
  const firstRec = mutatedRecords[0];
  let mutationSensitive = false;
  if (firstRec) {
    mutatedRecords[0] = await computeRecordFingerprint('authoritative-replica-state', {
      workspaceId: 'ws-bench',
      projectId: 'proj-bench',
      collectionId: 'items',
      recordId: firstRec.recordId,
      recordIncarnation: firstRec.recordIncarnation,
      schemaVersion: 1,
      stateKind: 'active',
      revision: '2',
      deletedAt: null,
      payload: { qty: -1 },
    });
    const mutatedTree = await buildMerkleTree({
      workspaceId: 'ws-bench',
      projectId: 'proj-bench',
      comparisonMode: 'authoritative-replica-state',
      comparisonBoundary: 'arena-v1',
      records: mutatedRecords,
    });
    mutationSensitive = mutatedTree.manifest.rootDigest !== tree.manifest.rootDigest;
  }

  const assertions: ArenaAssertion[] = [
    {
      id: 'sha256_format',
      label: 'Valid SHA-256 root',
      passed: validHexRoot,
      detail: validHexRoot
        ? `64-char lowercase hex (${tree.manifest.rootDigest.slice(0, 12)}…).`
        : 'Root digest is not valid lowercase hex SHA-256.',
    },
    {
      id: 'manifest_counts',
      label: 'Manifest integrity',
      passed: manifestValid,
      detail: `records=${tree.manifest.recordCount}, nodes=${tree.manifest.nodeCount}, tombstones=${tree.manifest.tombstoneCount}.`,
    },
    {
      id: 'order_invariance',
      label: 'Canonical order invariance',
      passed: orderInvariant,
      detail: orderInvariant
        ? 'Reversed record sequence produced identical root digest.'
        : 'Reordering records changed the root digest.',
    },
    {
      id: 'mutation_sensitivity',
      label: 'Mutation sensitivity',
      passed: mutationSensitive,
      detail: mutationSensitive
        ? 'Single-record modification produced a distinct root digest.'
        : 'Root digest did not change after record mutation.',
    },
  ];
  const correctnessPassed = assertions.every((a) => a.passed);
  const verificationStatus: ArenaVerificationStatus = !correctnessPassed
    ? 'failed'
    : belowTimerResolution
      ? 'inconclusive'
      : 'passed';

  return {
    algorithmId,
    algorithmVersion: meta.version,
    inputSize,
    seed,
    durationMs,
    batchDurationMs,
    executionsPerBatch,
    measurementMethod,
    belowTimerResolution,
    throughputUnit: meta.throughputUnit,
    inputFingerprint: merkleInputFingerprint,
    rootDigest: tree.manifest.rootDigest,
    assertions,
    verificationStatus,
    correctnessPassed,
    outputSummary: `${tree.manifest.nodeCount} nodes · root ${tree.manifest.rootDigest.slice(0, 12)}…`,
    verificationSummary: correctnessPassed
      ? `Merkle tree verified for ${inputSize} records (root=${tree.manifest.rootDigest.slice(0, 12)}…).`
      : 'Merkle tree integrity assertion failed.',
  };
}

export const BUILTIN_BENCHMARK_DEFINITIONS: readonly BenchmarkDefinitionV1[] = [
  {
    id: 'quick-micro-100',
    revision: 1,
    name: 'Quick Microbenchmark (100 ops)',
    description: 'Bounded smoke workload for CRDT and diff sanity checks.',
    schemaVersion: 1,
    mode: 'algorithm_microbenchmark',
    measurementBoundary: 'pure_algorithm_execution',
    workload: {
      seed: 20263001,
      operationCount: 100,
      keySpaceSize: 50,
      payloadBytes: 128,
      deviceCount: 1,
      distribution: 'uniform',
      profile: 'constant',
      opMix: { create: 0.4, update: 0.4, delete: 0.1, read: 0.1 },
      targetArrivalRateOpsPerSec: null,
    },
    execution: {
      model: 'closed_loop',
      concurrency: 1,
      warmupIterations: 20,
      trials: 5,
      cacheCondition: 'warm',
      networkPresetId: null,
    },
    safety: DEFAULT_BENCHMARK_SAFETY_BUDGET,
  },
  {
    id: 'standard-sqlite-1k',
    revision: 1,
    name: 'Standard Local SQLite (1,000 ops)',
    description: 'Single-device transactional mutation & outbox benchmark.',
    schemaVersion: 1,
    mode: 'local_sqlite',
    measurementBoundary: 'local_sqlite_commit',
    workload: {
      seed: 20263002,
      operationCount: 1_000,
      keySpaceSize: 200,
      payloadBytes: 1_024,
      deviceCount: 1,
      distribution: 'hotspot',
      profile: 'constant',
      opMix: { create: 0.3, update: 0.5, delete: 0.1, read: 0.1 },
      targetArrivalRateOpsPerSec: null,
    },
    execution: {
      model: 'closed_loop',
      concurrency: 1,
      warmupIterations: 100,
      trials: 5,
      cacheCondition: 'fresh_db',
      networkPresetId: null,
    },
    safety: DEFAULT_BENCHMARK_SAFETY_BUDGET,
  },
  {
    id: 'sync-concurrency-1k',
    revision: 1,
    name: 'Multi-Device Open-Loop Sync (1,000 ops)',
    description: 'Three independent devices with hotspot contention and bounded arrival rate.',
    schemaVersion: 1,
    mode: 'multi_device_concurrency',
    measurementBoundary: 'end_to_end_reconcile',
    workload: {
      seed: 20263003,
      operationCount: 1_000,
      keySpaceSize: 100,
      payloadBytes: 1_024,
      deviceCount: 3,
      distribution: 'zipf',
      profile: 'spike',
      opMix: { create: 0.25, update: 0.6, delete: 0.05, read: 0.1 },
      targetArrivalRateOpsPerSec: 200,
    },
    execution: {
      model: 'open_loop',
      concurrency: 3,
      warmupIterations: 50,
      trials: 5,
      cacheCondition: 'cold',
      networkPresetId: 'unstable',
    },
    safety: DEFAULT_BENCHMARK_SAFETY_BUDGET,
  },
  {
    id: 'crdt-convergence-10k',
    revision: 1,
    name: 'Extended CRDT Convergence (10,000 ops)',
    description: 'Large state-based CRDT merge & Merkle verification sweep.',
    schemaVersion: 1,
    mode: 'deterministic_simulation',
    measurementBoundary: 'crdt_merge_and_merkle_verify',
    workload: {
      seed: 20263004,
      operationCount: 10_000,
      keySpaceSize: 1_000,
      payloadBytes: 4_096,
      deviceCount: 5,
      distribution: 'uniform',
      profile: 'sustained',
      opMix: { create: 0.2, update: 0.7, delete: 0.1, read: 0 },
      targetArrivalRateOpsPerSec: null,
    },
    execution: {
      model: 'closed_loop',
      concurrency: 5,
      warmupIterations: 100,
      trials: 5,
      cacheCondition: 'warm',
      networkPresetId: null,
    },
    safety: DEFAULT_BENCHMARK_SAFETY_BUDGET,
  },
];

/**
 * Exports benchmark run summary safely to formula-injection-neutralized CSV (`BENCH-017`).
 */
export function exportBenchmarkResultToCsv(result: BenchmarkRunResultV1): string {
  const header = [
    'runId',
    'definitionId',
    'trialIndex',
    'operationsCompleted',
    'operationsFailed',
    'durationMs',
    'achievedOpsPerSec',
    'harnessOverheadMs',
    'correctnessPassed',
  ].join(',');
  const rows = result.trials.map((t) =>
    [
      neutralizeCsvCell(result.runId),
      neutralizeCsvCell(result.definitionId),
      String(t.trialIndex),
      String(t.operationsCompleted),
      String(t.operationsFailed),
      t.durationMs.toFixed(4),
      t.achievedOpsPerSec === null ? '' : t.achievedOpsPerSec.toFixed(2),
      t.harnessOverheadMs.toFixed(4),
      String(result.correctnessPassed),
    ].join(','),
  );
  return [header, ...rows].join('\n');
}
