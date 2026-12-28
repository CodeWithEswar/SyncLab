import {
  DEFAULT_RETRY_POLICY,
  computeJitteredDelay,
  parseRetryAfterHeader,
  type RetryPolicyConfig,
  type TokenBucketBudget,
} from '@synclab/algorithms';
import {
  SYSTEM_SCHEDULER_CLOCK,
  type FailureClassification,
  type SchedulerClock,
} from './classifier.js';
import type { CircuitBreaker } from './circuit-breaker.js';

export type RetryDecision =
  | {
      readonly type: 'schedule';
      readonly eligibleAtMs: number;
      readonly delayMs: number;
      readonly nextAttemptCount: number;
    }
  | { readonly type: 'wait_for_network' }
  | { readonly type: 'wait_for_authentication' }
  | { readonly type: 'wait_for_dependency' }
  | { readonly type: 'reconcile_unknown_outcome'; readonly eligibleAtMs: number }
  | { readonly type: 'wait_for_circuit'; readonly retryAtMs: number | null }
  | { readonly type: 'terminal'; readonly reason: string }
  | { readonly type: 'cancelled' };

export interface EvaluateRetryInput {
  readonly classification: FailureClassification;
  readonly currentAttemptCount: number;
  readonly firstAttemptAtMs: number | null;
  readonly previousBackoffDelayMs: number;
  readonly retryAfterHeader?: string | null;
  readonly isOnline: boolean;
}

export interface RetryDecisionEngineOptions {
  readonly policy?: RetryPolicyConfig;
  readonly circuitBreaker?: CircuitBreaker;
  readonly budget?: TokenBucketBudget;
  readonly clock?: SchedulerClock;
  readonly rng?: () => number;
}

/**
 * Computes effective scheduling priority with age-based fairness boost (`RET-012`).
 * Prevents indefinite starvation of low-priority operations under steady high-priority inflow.
 */
export function computeFairPriority(
  basePriority: number,
  queuedAgeMs: number,
  agingStepMs = 30_000,
): number {
  const boost = agingStepMs > 0 ? Math.floor(Math.max(0, queuedAgeMs) / agingStepMs) : 0;
  return Math.max(0, basePriority - boost);
}

/**
 * Framework-independent Retry Decision & Resilience Coordinator (`RET-001`–`RET-028`).
 * Evaluates failure classification, offline state, auth state, dependencies, circuit breaker,
 * retry budget, `Retry-After` floor, exponential backoff, and jitter cleanly.
 */
export class RetryDecisionEngine {
  private readonly policy: RetryPolicyConfig;
  private readonly circuitBreaker: CircuitBreaker | undefined;
  private readonly budget: TokenBucketBudget | undefined;
  private readonly clock: SchedulerClock;
  private readonly rng: () => number;

  constructor(options: RetryDecisionEngineOptions = {}) {
    this.policy = options.policy ?? DEFAULT_RETRY_POLICY;
    this.circuitBreaker = options.circuitBreaker;
    this.budget = options.budget;
    this.clock = options.clock ?? SYSTEM_SCHEDULER_CLOCK;
    this.rng = options.rng ?? Math.random;
  }

  public evaluate(input: EvaluateRetryInput): RetryDecision {
    const nowMs = this.clock.now();
    const { classification } = input;

    if (classification.code === 'cancelled') {
      return { type: 'cancelled' };
    }
    if (classification.code === 'authentication_required') {
      return { type: 'wait_for_authentication' };
    }
    if (classification.code === 'dependency_blocked') {
      return { type: 'wait_for_dependency' };
    }
    if (
      !input.isOnline ||
      classification.code === 'network_unavailable' ||
      classification.code === 'dns_failure'
    ) {
      // Offline waiting never consumes attempt budget (`RET-018`).
      return { type: 'wait_for_network' };
    }
    if (!classification.retryable) {
      return { type: 'terminal', reason: classification.safeMessage };
    }

    // Record service-availability failure only when classification permits (`RET-015`).
    if (classification.recordsCircuitFailure && this.circuitBreaker) {
      this.circuitBreaker.recordFailure(false, classification.code);
      const snap = this.circuitBreaker.getSnapshot();
      if (snap.state === 'open') {
        return { type: 'wait_for_circuit', retryAtMs: snap.openUntilMs };
      }
    }

    const nextAttemptCount =
      input.currentAttemptCount + (classification.consumesAttemptBudget ? 1 : 0);

    if (nextAttemptCount > this.policy.maxAttempts) {
      return {
        type: 'terminal',
        reason: `Retry attempt limit exhausted (${input.currentAttemptCount}/${this.policy.maxAttempts}).`,
      };
    }

    if (
      input.firstAttemptAtMs !== null &&
      nowMs - input.firstAttemptAtMs >= this.policy.maxElapsedMs
    ) {
      return {
        type: 'terminal',
        reason: `Maximum elapsed recovery window (${this.policy.maxElapsedMs} ms) exhausted.`,
      };
    }

    // Enforce shared token-bucket retry budget when configured (`RET-014`).
    if (this.budget && !this.budget.tryConsume(nowMs, 1)) {
      const { delayMs } = computeJitteredDelay(input.currentAttemptCount, this.policy, {
        rng: this.rng,
        previousDelayMs: input.previousBackoffDelayMs,
      });
      return {
        type: 'schedule',
        eligibleAtMs: nowMs + Math.max(this.policy.baseDelayMs, delayMs),
        delayMs: Math.max(this.policy.baseDelayMs, delayMs),
        nextAttemptCount,
      };
    }

    const { delayMs: jitterDelay } = computeJitteredDelay(input.currentAttemptCount, this.policy, {
      rng: this.rng,
      previousDelayMs: input.previousBackoffDelayMs,
    });

    // Respect valid server Retry-After header floor (`RET-019`).
    const retryAfter = parseRetryAfterHeader(
      input.retryAfterHeader,
      nowMs,
      this.policy.maxElapsedMs,
    );
    const delayMs = retryAfter ? Math.max(jitterDelay, retryAfter.delayMs) : jitterDelay;

    if (classification.uncertainOutcome) {
      return { type: 'reconcile_unknown_outcome', eligibleAtMs: nowMs + delayMs };
    }

    return {
      type: 'schedule',
      eligibleAtMs: nowMs + delayMs,
      delayMs,
      nextAttemptCount,
    };
  }
}
