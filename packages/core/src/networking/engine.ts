import {
  BandwidthThrottleBucket,
  createIsolatedRandomStream,
  measureApplicationPayloadBytes,
  sampleBernoulli,
  sampleUniformJitteredDelayMs,
} from '@synclab/algorithms';
import {
  NETWORK_SAFETY_LIMITS,
  validateNetworkPolicy,
  type FaultDecisionRecord,
  type InterceptedTransportResult,
  type NetworkConditionPolicy,
} from './contracts.js';

export interface InterceptExecutionOptions {
  readonly deviceId: string;
  readonly correlationId: string;
  readonly payload: unknown;
  readonly signal?: AbortSignal;
  /** Optional injectable sleep (defaults to real timer capped safely for live lab use). */
  readonly waitMs?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Trusted real-time clock provider (NEVER mutates global Date.now). */
  readonly nowMs?: () => number;
}

async function defaultWait(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Aborted while waiting for simulated network delay.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Composable application-level network failure injection engine (`NET-001`–`035`).
 *
 * - Strictly device-scoped: policies on Device B never touch Devices A or C (`NET-003`, `NET-025`).
 * - Outbound pipeline: Blackout → Request loss → Bounded duplicate expansion → Latency/jitter → Bandwidth → Dispatch.
 * - Inbound pipeline: Response loss → Response latency/jitter → Deliver outcome.
 * - Never fabricates `200 OK` responses, never modifies payloads, and introduces zero hidden retries!
 */
export class NetworkFailureEngine {
  private readonly policies = new Map<string, NetworkConditionPolicy>();
  private readonly buckets = new Map<string, BandwidthThrottleBucket>();
  private readonly decisions: FaultDecisionRecord[] = [];
  private readonly counters = {
    evaluated: 0,
    dispatched: 0,
    requestDropped: 0,
    responseSuppressed: 0,
    duplicateCopies: 0,
    delayed: 0,
    blackoutBlocked: 0,
  };

  public setPolicy(policy: NetworkConditionPolicy): void {
    const valid = validateNetworkPolicy(policy);
    this.policies.set(valid.deviceId, valid);
    this.buckets.delete(`${valid.deviceId}:outbound`);
    this.buckets.delete(`${valid.deviceId}:inbound`);
  }

  public getPolicy(deviceId: string): NetworkConditionPolicy | null {
    return this.policies.get(deviceId) ?? null;
  }

  public disablePolicy(deviceId: string): boolean {
    const existing = this.policies.get(deviceId);
    if (!existing) return false;
    this.policies.set(deviceId, { ...existing, enabled: false, blackout: false });
    return true;
  }

  /**
   * Emergency stop for all active fault policies within this manager scope (`NET-027`).
   * Never clears outboxes or resets databases.
   */
  public disableAllPolicies(): number {
    let count = 0;
    for (const [id, policy] of this.policies.entries()) {
      if (policy.enabled || policy.blackout) {
        this.policies.set(id, { ...policy, enabled: false, blackout: false });
        count += 1;
      }
    }
    return count;
  }

  public listPolicies(): readonly NetworkConditionPolicy[] {
    return Array.from(this.policies.values());
  }

  public listDecisions(limit = 50): readonly FaultDecisionRecord[] {
    return this.decisions.slice(0, limit);
  }

  public getCounters() {
    return { ...this.counters };
  }

  /**
   * Computes device-adjusted wall time strictly separate from trusted auth/server clocks (`NET-015`, `016`).
   */
  public getSimulatedDeviceWallTimeMs(deviceId: string, trustedWallTimeMs: number): number {
    const policy = this.policies.get(deviceId);
    if (!policy || !policy.enabled) return trustedWallTimeMs;
    return trustedWallTimeMs + policy.clockOffsetMs;
  }

  public async execute<T>(
    options: InterceptExecutionOptions,
    dispatchFn: (attemptIndex: number) => Promise<T>,
  ): Promise<InterceptedTransportResult<T>> {
    this.counters.evaluated += 1;
    const executionId = `nf-${globalThis.crypto.randomUUID().slice(0, 8)}`;
    const nowFn = options.nowMs ?? (() => Date.now());
    const wait = options.waitMs ?? defaultWait;
    const policy = this.policies.get(options.deviceId);
    const localDecisions: FaultDecisionRecord[] = [];

    const record = (
      direction: FaultDecisionRecord['direction'],
      outcome: FaultDecisionRecord['outcome'],
      injectedDelayMs: number,
      copyIndex: number,
      reason: string,
    ) => {
      const entry: FaultDecisionRecord = {
        decisionId: `dec-${globalThis.crypto.randomUUID().slice(0, 8)}`,
        executionId,
        deviceId: options.deviceId,
        correlationId: options.correlationId,
        policyVersion: policy?.version ?? 1,
        direction,
        outcome,
        injectedDelayMs,
        copyIndex,
        seed: policy?.seed ?? 'none',
        reason,
        observedAt: new Date(nowFn()).toISOString(),
      };
      localDecisions.push(entry);
      this.decisions.unshift(entry);
      if (this.decisions.length > NETWORK_SAFETY_LIMITS.maxDecisionHistory) {
        this.decisions.length = NETWORK_SAFETY_LIMITS.maxDecisionHistory;
      }
    };

    // No active policy -> straight pass-through to existing transport.
    if (!policy || !policy.enabled) {
      try {
        const value = await dispatchFn(0);
        this.counters.dispatched += 1;
        return {
          ok: true,
          value,
          dispatchCount: 1,
          injectedDelayMs: 0,
          decisions: localDecisions,
        };
      } catch (err) {
        return {
          ok: false,
          reason: 'transport_error',
          possiblyDispatched: true,
          dispatchCount: 1,
          message: err instanceof Error ? err.message : 'Transport failed.',
          decisions: localDecisions,
        };
      }
    }

    // Step 1: Cancellation check before dispatch
    if (options.signal?.aborted) {
      record('outbound', 'cancelled', 0, 0, 'Cancelled prior to outbound evaluation.');
      return {
        ok: false,
        reason: 'cancelled',
        possiblyDispatched: false,
        dispatchCount: 0,
        message: 'Operation cancelled before dispatch.',
        decisions: localDecisions,
      };
    }

    // Step 2: Blackout check (`NET-003`, `NET-025`)
    if (policy.blackout) {
      this.counters.blackoutBlocked += 1;
      record('outbound', 'blackout', 0, 0, 'Device transport blackout active.');
      return {
        ok: false,
        reason: 'blackout',
        possiblyDispatched: false,
        dispatchCount: 0,
        message: `Network blackout active on device "${options.deviceId}".`,
        decisions: localDecisions,
      };
    }

    // Isolated deterministic streams per `(seed, deviceId, direction, category)` (`NET-013`).
    const outLossRng = createIsolatedRandomStream(
      policy.seed,
      options.deviceId,
      'outbound',
      'loss',
    );
    const outDupRng = createIsolatedRandomStream(policy.seed, options.deviceId, 'outbound', 'dup');
    const outJitterRng = createIsolatedRandomStream(
      policy.seed,
      options.deviceId,
      'outbound',
      'jitter',
    );
    const inLossRng = createIsolatedRandomStream(policy.seed, options.deviceId, 'inbound', 'loss');
    const inJitterRng = createIsolatedRandomStream(
      policy.seed,
      options.deviceId,
      'inbound',
      'jitter',
    );

    // Step 3: Request loss BEFORE dispatch (`NET-004`)
    if (sampleBernoulli(policy.outbound.lossProbability, outLossRng)) {
      this.counters.requestDropped += 1;
      record(
        'outbound',
        'request_dropped',
        0,
        0,
        `Dropped before dispatch (p=${policy.outbound.lossProbability}).`,
      );
      return {
        ok: false,
        reason: 'request_dropped',
        possiblyDispatched: false,
        dispatchCount: 0,
        message: 'Simulated outbound request loss before dispatch.',
        decisions: localDecisions,
      };
    }

    // Step 4: Bounded latency & jitter + bandwidth wait
    let totalDelayMs = sampleUniformJitteredDelayMs(
      policy.outbound.baseLatencyMs,
      policy.outbound.jitterMs,
      outJitterRng,
    );
    if (policy.outbound.bandwidthKbps !== null) {
      const key = `${options.deviceId}:outbound`;
      let bucket = this.buckets.get(key);
      if (!bucket) {
        bucket = new BandwidthThrottleBucket(policy.outbound.bandwidthKbps, nowFn());
        this.buckets.set(key, bucket);
      }
      const bytes = measureApplicationPayloadBytes(options.payload);
      const adm = bucket.tryAdmit(bytes, nowFn());
      if (!adm.admitted) {
        totalDelayMs += adm.waitMs;
        record('outbound', 'bandwidth_wait', adm.waitMs, 0, `Throttled ${bytes} B payload.`);
      }
    }

    if (policy.timeoutMs !== null && totalDelayMs > policy.timeoutMs) {
      record(
        'outbound',
        'timeout_before_dispatch',
        totalDelayMs,
        0,
        `Scheduled delay ${totalDelayMs}ms exceeded timeout ${policy.timeoutMs}ms.`,
      );
      return {
        ok: false,
        reason: 'timeout_before_dispatch',
        possiblyDispatched: false,
        dispatchCount: 0,
        message: 'Simulated timeout before dispatch.',
        decisions: localDecisions,
      };
    }

    if (totalDelayMs > 0) {
      this.counters.delayed += 1;
      record('outbound', 'request_delayed', totalDelayMs, 0, 'Applied outbound latency/jitter.');
      try {
        await wait(totalDelayMs, options.signal);
      } catch {
        record('outbound', 'cancelled', totalDelayMs, 0, 'Aborted during outbound delay.');
        return {
          ok: false,
          reason: 'cancelled',
          possiblyDispatched: false,
          dispatchCount: 0,
          message: 'Aborted during outbound delay.',
          decisions: localDecisions,
        };
      }
    }

    // Step 5: Bounded duplicate expansion (`NET-007`: SAME operation identity!)
    let copies = 1;
    if (
      policy.outbound.maxAdditionalCopies > 0 &&
      sampleBernoulli(policy.outbound.duplicateProbability, outDupRng)
    ) {
      copies = 1 + policy.outbound.maxAdditionalCopies;
      this.counters.duplicateCopies += policy.outbound.maxAdditionalCopies;
    }

    let firstValue!: T;
    let hasValue = false;
    let dispatchCount = 0;

    try {
      for (let i = 0; i < copies; i++) {
        dispatchCount += 1;
        this.counters.dispatched += 1;
        const val = await dispatchFn(i);
        if (i === 0) {
          firstValue = val;
          hasValue = true;
          record('outbound', 'request_dispatched', 0, i, 'Dispatched original operation.');
        } else {
          record(
            'outbound',
            'duplicate_dispatched',
            0,
            i,
            `Dispatched duplicate copy #${i} preserving original operation identity (NET-007).`,
          );
        }
      }
    } catch (err) {
      return {
        ok: false,
        reason: 'transport_error',
        possiblyDispatched: dispatchCount > 0,
        dispatchCount,
        message: err instanceof Error ? err.message : 'Transport dispatch failed.',
        decisions: localDecisions,
      };
    }

    // Step 6: Inbound response loss AFTER dispatch (`NET-004`, `NET-005` — server may have committed!)
    if (sampleBernoulli(policy.inbound.lossProbability, inLossRng)) {
      this.counters.responseSuppressed += 1;
      record(
        'inbound',
        'response_suppressed',
        0,
        0,
        'Server processed request, but response was suppressed; outcome is unknown (NET-005, NET-021).',
      );
      return {
        ok: false,
        reason: 'response_suppressed',
        possiblyDispatched: true,
        dispatchCount,
        message:
          'Response suppressed after dispatch; remote commit may have succeeded. Reconcile via receipt lookup.',
        decisions: localDecisions,
      };
    }

    // Step 7: Inbound latency & jitter
    const inboundDelayMs = sampleUniformJitteredDelayMs(
      policy.inbound.baseLatencyMs,
      policy.inbound.jitterMs,
      inJitterRng,
    );
    if (policy.timeoutMs !== null && totalDelayMs + inboundDelayMs > policy.timeoutMs) {
      record(
        'inbound',
        'timeout_after_dispatch',
        inboundDelayMs,
        0,
        'Inbound delay exceeded timeout AFTER server dispatch.',
      );
      return {
        ok: false,
        reason: 'timeout_after_dispatch',
        possiblyDispatched: true,
        dispatchCount,
        message: 'Timeout after dispatch; remote commit status is uncertain.',
        decisions: localDecisions,
      };
    }

    if (inboundDelayMs > 0) {
      record('inbound', 'response_delayed', inboundDelayMs, 0, 'Applied inbound latency/jitter.');
      await wait(inboundDelayMs, options.signal);
    }

    if (!hasValue) {
      return {
        ok: false,
        reason: 'transport_error',
        possiblyDispatched: dispatchCount > 0,
        dispatchCount,
        message: 'No response value captured.',
        decisions: localDecisions,
      };
    }

    return {
      ok: true,
      value: firstValue,
      dispatchCount,
      injectedDelayMs: totalDelayMs + inboundDelayMs,
      decisions: localDecisions,
    };
  }
}
