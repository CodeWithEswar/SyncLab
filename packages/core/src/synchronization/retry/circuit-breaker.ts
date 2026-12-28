import { SYSTEM_SCHEDULER_CLOCK, type SchedulerClock } from './classifier.js';

export type CircuitState = 'closed' | 'open' | 'half_open';

export interface CircuitPolicy {
  readonly failureThreshold: number;
  readonly observationWindowMs: number;
  readonly openDurationMs: number;
  readonly halfOpenMaxConcurrent: number;
  readonly successThreshold: number;
}

export const DEFAULT_CIRCUIT_POLICY: CircuitPolicy = {
  failureThreshold: 5,
  observationWindowMs: 30_000,
  openDurationMs: 30_000,
  halfOpenMaxConcurrent: 1,
  successThreshold: 2,
};

export interface CircuitTransitionEvent {
  readonly circuitId: string;
  readonly from: CircuitState;
  readonly to: CircuitState;
  readonly reason: string;
  readonly atMs: number;
}

export interface CircuitSnapshot {
  readonly circuitId: string;
  readonly state: CircuitState;
  readonly recentFailures: number;
  readonly probeSuccesses: number;
  readonly activeProbes: number;
  readonly blockedCount: number;
  readonly openUntilMs: number | null;
  readonly transitions: readonly CircuitTransitionEvent[];
}

/**
 * Deterministic, bounded Circuit Breaker protecting unhealthy sync transports (`RET-015`–`RET-017`).
 * Only records service-availability failures (`recordsCircuitFailure === true`) — never
 * validation errors, conflicts, or auth denials.
 */
export class CircuitBreaker {
  private state: CircuitState = 'closed';
  private failureTimestamps: number[] = [];
  private probeSuccesses = 0;
  private activeProbes = 0;
  private blockedCount = 0;
  private openUntilMs: number | null = null;
  private transitions: CircuitTransitionEvent[] = [];

  constructor(
    public readonly circuitId: string,
    private readonly policy: CircuitPolicy = DEFAULT_CIRCUIT_POLICY,
    private readonly clock: SchedulerClock = SYSTEM_SCHEDULER_CLOCK,
  ) {}

  private transition(to: CircuitState, reason: string, nowMs: number): void {
    if (this.state === to) return;
    const event: CircuitTransitionEvent = {
      circuitId: this.circuitId,
      from: this.state,
      to,
      reason,
      atMs: nowMs,
    };
    this.state = to;
    this.transitions = [event, ...this.transitions].slice(0, 20);
  }

  private pruneFailures(nowMs: number): void {
    const cutoff = nowMs - this.policy.observationWindowMs;
    this.failureTimestamps = this.failureTimestamps.filter((ts) => ts >= cutoff);
  }

  public canExecute(): {
    readonly allowed: boolean;
    readonly isProbe: boolean;
    readonly retryAtMs?: number;
  } {
    const nowMs = this.clock.now();

    if (this.state === 'closed') {
      return { allowed: true, isProbe: false };
    }

    if (this.state === 'open') {
      if (this.openUntilMs !== null && nowMs >= this.openUntilMs) {
        this.transition(
          'half_open',
          'Open cooldown expired; allowing bounded recovery probe.',
          nowMs,
        );
        this.probeSuccesses = 0;
        this.activeProbes = 1;
        return { allowed: true, isProbe: true };
      }
      this.blockedCount += 1;
      return {
        allowed: false,
        isProbe: false,
        ...(this.openUntilMs !== null ? { retryAtMs: this.openUntilMs } : {}),
      };
    }

    // half_open: enforce strict bounded probe concurrency (`RET-016`)
    if (this.activeProbes < this.policy.halfOpenMaxConcurrent) {
      this.activeProbes += 1;
      return { allowed: true, isProbe: true };
    }
    this.blockedCount += 1;
    return { allowed: false, isProbe: false };
  }

  public recordSuccess(isProbe = false): void {
    const nowMs = this.clock.now();
    if (this.state === 'half_open') {
      this.activeProbes = Math.max(0, this.activeProbes - (isProbe ? 1 : 0));
      this.probeSuccesses += 1;
      if (this.probeSuccesses >= this.policy.successThreshold) {
        this.failureTimestamps = [];
        this.probeSuccesses = 0;
        this.openUntilMs = null;
        this.transition('closed', 'Recovery probes succeeded; circuit closed.', nowMs);
      }
      return;
    }

    if (this.state === 'closed') {
      this.pruneFailures(nowMs);
    }
  }

  public recordFailure(isProbe = false, reason = 'Relevant service failure'): void {
    const nowMs = this.clock.now();
    if (this.state === 'half_open') {
      this.activeProbes = Math.max(0, this.activeProbes - (isProbe ? 1 : 0));
      this.probeSuccesses = 0;
      this.openUntilMs = nowMs + this.policy.openDurationMs;
      this.transition('open', `Recovery probe failed: ${reason}`, nowMs);
      return;
    }

    if (this.state === 'closed') {
      this.pruneFailures(nowMs);
      this.failureTimestamps.push(nowMs);
      if (this.failureTimestamps.length >= this.policy.failureThreshold) {
        this.openUntilMs = nowMs + this.policy.openDurationMs;
        this.transition(
          'open',
          `Failure threshold reached (${this.failureTimestamps.length}/${this.policy.failureThreshold}).`,
          nowMs,
        );
      }
    }
  }

  public getSnapshot(): CircuitSnapshot {
    const nowMs = this.clock.now();
    this.pruneFailures(nowMs);
    return {
      circuitId: this.circuitId,
      state: this.state,
      recentFailures: this.failureTimestamps.length,
      probeSuccesses: this.probeSuccesses,
      activeProbes: this.activeProbes,
      blockedCount: this.blockedCount,
      openUntilMs: this.openUntilMs,
      transitions: this.transitions,
    };
  }
}
