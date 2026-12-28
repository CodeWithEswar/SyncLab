/**
 * Bounded adaptive synchronization batch controller and sequential batching model.
 * Uses EWMA latency smoothing, hysteresis, additive increase, and multiplicative decrease.
 * Never treats authorization or domain validation errors as network congestion.
 */

export type BatchOutcomeKind =
  'success' | 'retryable_congestion' | 'timeout' | 'authorization_error' | 'validation_error';

export interface AdaptiveBatchPolicy {
  readonly minBatchSize: number;
  readonly maxBatchSize: number;
  readonly initialBatchSize: number;
  readonly maxPayloadBytes: number;
  readonly targetLatencyMs: number;
  readonly ewmaAlpha: number;
  /** Consecutive fast successes required before additive increase (hysteresis). */
  readonly increaseStreakRequired: number;
  readonly additiveStep: number;
  readonly backoffFactor: number;
}

export const DEFAULT_ADAPTIVE_BATCH_POLICY: AdaptiveBatchPolicy = {
  minBatchSize: 1,
  maxBatchSize: 100,
  initialBatchSize: 25,
  maxPayloadBytes: 256 * 1024,
  targetLatencyMs: 250,
  ewmaAlpha: 0.3,
  increaseStreakRequired: 3,
  additiveStep: 5,
  backoffFactor: 0.5,
};

export interface BatchObservation {
  readonly outcome: BatchOutcomeKind;
  readonly latencyMs: number;
  readonly batchSize: number;
  readonly payloadBytes: number;
}

export interface AdaptiveBatchSnapshot {
  readonly currentBatchSize: number;
  readonly ewmaLatencyMs: number | null;
  readonly fastSuccessStreak: number;
  readonly congestionEvents: number;
  readonly ignoredNonCongestionErrors: number;
  readonly maxPayloadBytes: number;
}

export class AdaptiveBatchController {
  private readonly policy: AdaptiveBatchPolicy;
  private currentBatchSize: number;
  private ewmaLatencyMs: number | null = null;
  private fastSuccessStreak = 0;
  private congestionEvents = 0;
  private ignoredNonCongestionErrors = 0;

  constructor(policy: AdaptiveBatchPolicy = DEFAULT_ADAPTIVE_BATCH_POLICY) {
    if (policy.minBatchSize < 1 || policy.maxBatchSize < policy.minBatchSize) {
      throw new RangeError('Invalid batch size bounds.');
    }
    if (policy.ewmaAlpha <= 0 || policy.ewmaAlpha > 1) {
      throw new RangeError('ewmaAlpha must be in (0, 1].');
    }
    if (policy.backoffFactor <= 0 || policy.backoffFactor >= 1) {
      throw new RangeError('backoffFactor must be in (0, 1).');
    }
    this.policy = policy;
    this.currentBatchSize = Math.min(
      policy.maxBatchSize,
      Math.max(policy.minBatchSize, policy.initialBatchSize),
    );
  }

  public record(obs: BatchObservation): AdaptiveBatchSnapshot {
    if (obs.outcome === 'authorization_error' || obs.outcome === 'validation_error') {
      // Never shrink batch size due to auth/validation rejections (not network congestion).
      this.ignoredNonCongestionErrors += 1;
      return this.getSnapshot();
    }

    if (obs.outcome === 'retryable_congestion' || obs.outcome === 'timeout') {
      this.congestionEvents += 1;
      this.fastSuccessStreak = 0;
      const decreased = Math.floor(this.currentBatchSize * this.policy.backoffFactor);
      this.currentBatchSize = Math.max(this.policy.minBatchSize, decreased);
      return this.getSnapshot();
    }

    const safeLatency = Math.max(0, obs.latencyMs);
    this.ewmaLatencyMs =
      this.ewmaLatencyMs === null
        ? safeLatency
        : this.policy.ewmaAlpha * safeLatency + (1 - this.policy.ewmaAlpha) * this.ewmaLatencyMs;

    if (this.ewmaLatencyMs <= this.policy.targetLatencyMs) {
      this.fastSuccessStreak += 1;
      if (this.fastSuccessStreak >= this.policy.increaseStreakRequired) {
        this.currentBatchSize = Math.min(
          this.policy.maxBatchSize,
          this.currentBatchSize + this.policy.additiveStep,
        );
        this.fastSuccessStreak = 0;
      }
    } else {
      // Smooth back-off when EWMA exceeds target latency without triggering full congestion cut.
      this.fastSuccessStreak = 0;
      if (this.ewmaLatencyMs > this.policy.targetLatencyMs * 2) {
        const decreased = Math.floor(this.currentBatchSize * this.policy.backoffFactor);
        this.currentBatchSize = Math.max(this.policy.minBatchSize, decreased);
      }
    }

    return this.getSnapshot();
  }

  /**
   * Computes the safe number of operations to include given pending count and estimated bytes/op.
   */
  public recommendBatchCount(pendingCount: number, estimatedBytesPerOp: number): number {
    if (pendingCount <= 0) return 0;
    const safeBytesPerOp = Math.max(1, estimatedBytesPerOp);
    const byteCapCount = Math.max(1, Math.floor(this.policy.maxPayloadBytes / safeBytesPerOp));
    return Math.min(pendingCount, this.currentBatchSize, byteCapCount);
  }

  public getSnapshot(): AdaptiveBatchSnapshot {
    return {
      currentBatchSize: this.currentBatchSize,
      ewmaLatencyMs:
        this.ewmaLatencyMs === null ? null : Math.round(this.ewmaLatencyMs * 100) / 100,
      fastSuccessStreak: this.fastSuccessStreak,
      congestionEvents: this.congestionEvents,
      ignoredNonCongestionErrors: this.ignoredNonCongestionErrors,
      maxPayloadBytes: this.policy.maxPayloadBytes,
    };
  }
}

export interface SequentialBatchModelInput {
  readonly pendingOperations: number;
  readonly operationsPerBatch: number;
  readonly fixedRequestOverheadMs: number;
  readonly processingPerOperationMs: number;
}

export interface SequentialBatchModelResult {
  readonly individualRequests: number;
  readonly batchedRequests: number;
  readonly individualTotalMs: number;
  readonly batchedTotalMs: number;
  readonly speedupFactor: number;
  readonly timeReductionPercent: number;
  readonly requestsAvoided: number;
}

/**
 * Educational sequential-request batching model (excludes concurrency, contention,
 * serialization, payload limits, retries, and database transaction overhead).
 */
export function calculateSequentialBatchModel(
  input: SequentialBatchModelInput,
): SequentialBatchModelResult {
  const ops = Math.max(0, Math.trunc(input.pendingOperations));
  const batchSize = Math.max(1, Math.trunc(input.operationsPerBatch));
  const overhead = Math.max(0, input.fixedRequestOverheadMs);
  const perOp = Math.max(0, input.processingPerOperationMs);

  const individualRequests = ops;
  const batchedRequests = ops === 0 ? 0 : Math.ceil(ops / batchSize);
  const individualTotalMs = ops * (overhead + perOp);
  const batchedTotalMs = batchedRequests * overhead + ops * perOp;
  const speedupFactor =
    batchedTotalMs > 0 ? Math.round((individualTotalMs / batchedTotalMs) * 10) / 10 : 1;
  const timeReductionPercent =
    individualTotalMs > 0
      ? Math.round(((individualTotalMs - batchedTotalMs) / individualTotalMs) * 1000) / 10
      : 0;
  const requestsAvoided = Math.max(0, individualRequests - batchedRequests);

  return {
    individualRequests,
    batchedRequests,
    individualTotalMs,
    batchedTotalMs,
    speedupFactor,
    timeReductionPercent,
    requestsAvoided,
  };
}
