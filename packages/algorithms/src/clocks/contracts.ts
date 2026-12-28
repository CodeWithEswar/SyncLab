export type ReplicaId = string;

export type CausalRelationship = 'before' | 'after' | 'equal' | 'concurrent';

export type DomainCausalRelationship = CausalRelationship | 'unknown' | 'incompatible';

export type VectorClock = ReadonlyMap<ReplicaId, bigint>;

export interface HybridTimestamp {
  readonly physical: bigint;
  readonly logical: bigint;
}

export interface SerializedHybridTimestamp {
  readonly physical: string;
  readonly logical: string;
}

export interface SerializedCausalClockV1 {
  readonly clockVersion: 1;
  readonly lamport: string;
  readonly vector: Readonly<Record<string, string>>;
  readonly hlc: SerializedHybridTimestamp;
}

export interface ClockBoundsPolicy {
  readonly maxCounter: bigint;
  readonly maxReplicas: number;
  readonly maxReplicaIdLength: number;
  readonly maxSerializedBytes: number;
  readonly maxFutureSkewMs: bigint;
  readonly maxHlcLogical: bigint;
}

/**
 * Default bounded security and resource limits for untrusted clock metadata
 * (`CLK-014`–`CLK-020`). Prevents counter overflow, vector flooding, and absurd future HLC skew.
 */
export const DEFAULT_CLOCK_BOUNDS: ClockBoundsPolicy = {
  maxCounter: 9_007_199_254_740_991_000n, // ~1000x MAX_SAFE_INTEGER; safely serialized as decimal string
  maxReplicas: 128,
  maxReplicaIdLength: 64,
  maxSerializedBytes: 16_384,
  maxFutureSkewMs: 300_000n, // 5 minutes
  maxHlcLogical: 65_535n,
};

export const FORBIDDEN_REPLICA_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

export const SAFE_REPLICA_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/;

export function assertValidReplicaId(
  replicaId: string,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): void {
  if (
    typeof replicaId !== 'string' ||
    replicaId.length === 0 ||
    replicaId.length > bounds.maxReplicaIdLength ||
    FORBIDDEN_REPLICA_KEYS.has(replicaId) ||
    !SAFE_REPLICA_ID_PATTERN.test(replicaId)
  ) {
    throw new Error(`Invalid replica identifier "${replicaId}".`);
  }
}

export function assertValidCounter(
  value: bigint,
  label: string,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): void {
  if (value < 0n) {
    throw new Error(`${label} cannot be negative (received ${value.toString()}).`);
  }
  if (value > bounds.maxCounter) {
    throw new Error(`${label} exceeds maximum counter bound (${bounds.maxCounter.toString()}).`);
  }
}
