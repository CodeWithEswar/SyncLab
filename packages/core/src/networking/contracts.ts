export const NETWORK_POLICY_VERSION = 1 as const;

export const NETWORK_SAFETY_LIMITS = {
  maxLatencyMs: 30_000,
  maxJitterMs: 10_000,
  maxAdditionalCopies: 5,
  maxReorderWindowMs: 10_000,
  minBandwidthKbps: 8,
  maxBandwidthKbps: 1_000_000,
  maxTimeoutMs: 60_000,
  maxAbsClockOffsetMs: 86_400_000, // +/- 24 hours
  maxDecisionHistory: 200,
} as const;

export interface DirectionalConditions {
  readonly baseLatencyMs: number;
  readonly jitterMs: number;
  readonly lossProbability: number;
  readonly duplicateProbability: number;
  readonly maxAdditionalCopies: number;
  readonly reorderProbability: number;
  readonly reorderWindowMs: number;
  readonly bandwidthKbps: number | null;
}

export interface NetworkConditionPolicy {
  readonly policyId: string;
  readonly version: typeof NETWORK_POLICY_VERSION;
  readonly revision: number;
  readonly deviceId: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly seed: string;
  readonly outbound: DirectionalConditions;
  readonly inbound: DirectionalConditions;
  readonly blackout: boolean;
  readonly timeoutMs: number | null;
  readonly clockOffsetMs: number;
}

export interface NetworkPresetV1 {
  readonly presetId: string;
  readonly version: typeof NETWORK_POLICY_VERSION;
  readonly name: string;
  readonly description: string;
  readonly illustrativeOnly: true;
  readonly blackout: boolean;
  readonly outbound: DirectionalConditions;
  readonly inbound: DirectionalConditions;
  readonly timeoutMs: number | null;
  readonly clockOffsetMs: number;
}

export type FaultDecisionOutcome =
  | 'blackout'
  | 'request_dropped'
  | 'request_dispatched'
  | 'duplicate_dispatched'
  | 'request_delayed'
  | 'response_suppressed'
  | 'response_delayed'
  | 'timeout_before_dispatch'
  | 'timeout_after_dispatch'
  | 'bandwidth_wait'
  | 'cancelled';

export interface FaultDecisionRecord {
  readonly decisionId: string;
  readonly executionId: string;
  readonly deviceId: string;
  readonly correlationId: string;
  readonly policyVersion: number;
  readonly direction: 'outbound' | 'inbound';
  readonly outcome: FaultDecisionOutcome;
  readonly injectedDelayMs: number;
  readonly copyIndex: number;
  readonly seed: string;
  readonly reason: string;
  readonly observedAt: string;
}

export type InterceptedTransportResult<T> =
  | {
      readonly ok: true;
      readonly value: T;
      readonly dispatchCount: number;
      readonly injectedDelayMs: number;
      readonly decisions: readonly FaultDecisionRecord[];
    }
  | {
      readonly ok: false;
      readonly reason:
        | 'blackout'
        | 'request_dropped'
        | 'response_suppressed'
        | 'timeout_before_dispatch'
        | 'timeout_after_dispatch'
        | 'cancelled'
        | 'transport_error';
      readonly possiblyDispatched: boolean;
      readonly dispatchCount: number;
      readonly message: string;
      readonly decisions: readonly FaultDecisionRecord[];
    };

function validateDirectional(d: DirectionalConditions, label: string): void {
  if (
    !Number.isFinite(d.baseLatencyMs) ||
    d.baseLatencyMs < 0 ||
    d.baseLatencyMs > NETWORK_SAFETY_LIMITS.maxLatencyMs
  ) {
    throw new Error(
      `${label}.baseLatencyMs out of bounds (0..${NETWORK_SAFETY_LIMITS.maxLatencyMs}).`,
    );
  }
  if (
    !Number.isFinite(d.jitterMs) ||
    d.jitterMs < 0 ||
    d.jitterMs > NETWORK_SAFETY_LIMITS.maxJitterMs
  ) {
    throw new Error(`${label}.jitterMs out of bounds (0..${NETWORK_SAFETY_LIMITS.maxJitterMs}).`);
  }
  if (!Number.isFinite(d.lossProbability) || d.lossProbability < 0 || d.lossProbability > 1) {
    throw new Error(`${label}.lossProbability must be in [0, 1].`);
  }
  if (
    !Number.isFinite(d.duplicateProbability) ||
    d.duplicateProbability < 0 ||
    d.duplicateProbability > 1
  ) {
    throw new Error(`${label}.duplicateProbability must be in [0, 1].`);
  }
  if (
    !Number.isInteger(d.maxAdditionalCopies) ||
    d.maxAdditionalCopies < 0 ||
    d.maxAdditionalCopies > NETWORK_SAFETY_LIMITS.maxAdditionalCopies
  ) {
    throw new Error(
      `${label}.maxAdditionalCopies must be integer 0..${NETWORK_SAFETY_LIMITS.maxAdditionalCopies}.`,
    );
  }
  if (
    !Number.isFinite(d.reorderProbability) ||
    d.reorderProbability < 0 ||
    d.reorderProbability > 1
  ) {
    throw new Error(`${label}.reorderProbability must be in [0, 1].`);
  }
  if (
    !Number.isFinite(d.reorderWindowMs) ||
    d.reorderWindowMs < 0 ||
    d.reorderWindowMs > NETWORK_SAFETY_LIMITS.maxReorderWindowMs
  ) {
    throw new Error(`${label}.reorderWindowMs out of bounds.`);
  }
  if (
    d.bandwidthKbps !== null &&
    (!Number.isFinite(d.bandwidthKbps) ||
      d.bandwidthKbps < NETWORK_SAFETY_LIMITS.minBandwidthKbps ||
      d.bandwidthKbps > NETWORK_SAFETY_LIMITS.maxBandwidthKbps)
  ) {
    throw new Error(`${label}.bandwidthKbps out of bounds.`);
  }
}

export function validateNetworkPolicy(policy: NetworkConditionPolicy): NetworkConditionPolicy {
  if (policy.version !== NETWORK_POLICY_VERSION) {
    throw new Error(`Unsupported network policy version (${String(policy.version)}).`);
  }
  if (!policy.deviceId || policy.deviceId.trim().length === 0) {
    throw new Error('Network policy must target a valid deviceId (NET-003).');
  }
  if (!policy.seed || policy.seed.length > 128) {
    throw new Error('Network policy seed must be 1..128 characters.');
  }
  validateDirectional(policy.outbound, 'outbound');
  validateDirectional(policy.inbound, 'inbound');
  if (
    policy.timeoutMs !== null &&
    (!Number.isFinite(policy.timeoutMs) ||
      policy.timeoutMs < 1 ||
      policy.timeoutMs > NETWORK_SAFETY_LIMITS.maxTimeoutMs)
  ) {
    throw new Error(`timeoutMs out of bounds (1..${NETWORK_SAFETY_LIMITS.maxTimeoutMs}).`);
  }
  if (
    !Number.isFinite(policy.clockOffsetMs) ||
    Math.abs(policy.clockOffsetMs) > NETWORK_SAFETY_LIMITS.maxAbsClockOffsetMs
  ) {
    throw new Error('clockOffsetMs out of bounds (+/- 24h).');
  }
  return policy;
}

const ZERO_DIR: DirectionalConditions = {
  baseLatencyMs: 0,
  jitterMs: 0,
  lossProbability: 0,
  duplicateProbability: 0,
  maxAdditionalCopies: 0,
  reorderProbability: 0,
  reorderWindowMs: 0,
  bandwidthKbps: null,
};

export const NETWORK_PRESETS_V1: readonly NetworkPresetV1[] = [
  {
    presetId: 'ideal',
    version: 1,
    name: 'Ideal Network',
    description: 'Illustrative low-latency lab profile with zero packet loss.',
    illustrativeOnly: true,
    blackout: false,
    outbound: { ...ZERO_DIR, baseLatencyMs: 20 },
    inbound: { ...ZERO_DIR, baseLatencyMs: 20 },
    timeoutMs: 10_000,
    clockOffsetMs: 0,
  },
  {
    presetId: 'unstable',
    version: 1,
    name: 'Unstable Connection',
    description: 'Illustrative jitter, 10% outbound loss, and 5% response loss.',
    illustrativeOnly: true,
    blackout: false,
    outbound: {
      ...ZERO_DIR,
      baseLatencyMs: 250,
      jitterMs: 150,
      lossProbability: 0.1,
      duplicateProbability: 0.1,
      maxAdditionalCopies: 1,
    },
    inbound: { ...ZERO_DIR, baseLatencyMs: 250, jitterMs: 80, lossProbability: 0.05 },
    timeoutMs: 5_000,
    clockOffsetMs: 0,
  },
  {
    presetId: 'slow',
    version: 1,
    name: 'Slow Connection',
    description: 'Illustrative 900 ms delay with 128 kbps token-bucket cap.',
    illustrativeOnly: true,
    blackout: false,
    outbound: { ...ZERO_DIR, baseLatencyMs: 900, jitterMs: 250, bandwidthKbps: 128 },
    inbound: { ...ZERO_DIR, baseLatencyMs: 900, jitterMs: 250, bandwidthKbps: 128 },
    timeoutMs: 15_000,
    clockOffsetMs: 0,
  },
  {
    presetId: 'severe',
    version: 1,
    name: 'Severe Conditions',
    description: 'Illustrative heavy loss, duplication, and reordering.',
    illustrativeOnly: true,
    blackout: false,
    outbound: {
      baseLatencyMs: 1_500,
      jitterMs: 500,
      lossProbability: 0.3,
      duplicateProbability: 0.35,
      maxAdditionalCopies: 2,
      reorderProbability: 0.25,
      reorderWindowMs: 1_000,
      bandwidthKbps: 64,
    },
    inbound: { ...ZERO_DIR, baseLatencyMs: 1_000, jitterMs: 300, lossProbability: 0.25 },
    timeoutMs: 8_000,
    clockOffsetMs: 0,
  },
  {
    presetId: 'blackout',
    version: 1,
    name: 'Complete Blackout',
    description: 'Blocks all new outbound dispatches without touching sibling devices.',
    illustrativeOnly: true,
    blackout: true,
    outbound: ZERO_DIR,
    inbound: ZERO_DIR,
    timeoutMs: null,
    clockOffsetMs: 0,
  },
];

export function estimateFirstAttemptResponseRate(
  outboundLoss: number,
  inboundLoss: number,
): { readonly successRate: number; readonly lossRate: number } {
  const outL = Math.max(0, Math.min(1, outboundLoss));
  const inL = Math.max(0, Math.min(1, inboundLoss));
  const successRate = (1 - outL) * (1 - inL);
  return {
    successRate,
    lossRate: 1 - successRate,
  };
}
