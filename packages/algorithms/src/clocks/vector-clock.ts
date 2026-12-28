import {
  DEFAULT_CLOCK_BOUNDS,
  assertValidCounter,
  assertValidReplicaId,
  type CausalRelationship,
  type ClockBoundsPolicy,
  type ReplicaId,
  type VectorClock,
} from './contracts.js';

/**
 * Creates an immutable sparse vector clock (`CLK-004`, `CLK-005`).
 * Absent replica keys represent `0n` only within compatible, complete causal domains.
 */
export function createVectorClock(
  entries: Readonly<Record<string, bigint>> | Iterable<readonly [ReplicaId, bigint]> = {},
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): VectorClock {
  const map = new Map<ReplicaId, bigint>();
  const iter: Iterable<readonly [ReplicaId, bigint]> =
    Symbol.iterator in entries
      ? (entries as Iterable<readonly [ReplicaId, bigint]>)
      : Object.entries(entries);

  for (const [replicaId, count] of iter) {
    assertValidReplicaId(replicaId, bounds);
    assertValidCounter(count, `vector[${replicaId}]`, bounds);
    if (count > 0n) {
      map.set(replicaId, count);
    }
  }

  if (map.size > bounds.maxReplicas) {
    throw new Error(`Vector clock exceeds maximum replica limit (${bounds.maxReplicas}).`);
  }
  return map;
}

export function getVectorComponent(clock: VectorClock, replicaId: ReplicaId): bigint {
  return clock.get(replicaId) ?? 0n;
}

/**
 * Pure local increment for `replicaId`: `V[r] = V[r] + 1`.
 * Complexity: O(|V|) copy to preserve immutability.
 */
export function incrementVectorClock(
  clock: VectorClock,
  replicaId: ReplicaId,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): VectorClock {
  assertValidReplicaId(replicaId, bounds);
  const next = new Map(clock);
  const current = next.get(replicaId) ?? 0n;
  const updated = current + 1n;
  assertValidCounter(updated, `vector[${replicaId}]`, bounds);
  next.set(replicaId, updated);
  if (next.size > bounds.maxReplicas) {
    throw new Error(`Vector clock exceeds maximum replica limit (${bounds.maxReplicas}).`);
  }
  return next;
}

/**
 * Pure component-wise maximum merge: `M[r] = max(A[r], B[r])`.
 * Properties: commutative, associative, idempotent, monotonic.
 * Complexity: O(|A| + |B|).
 */
export function mergeVectorClocks(
  a: VectorClock,
  b: VectorClock,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): VectorClock {
  const merged = new Map<ReplicaId, bigint>();
  for (const [replicaId, count] of a.entries()) {
    assertValidReplicaId(replicaId, bounds);
    assertValidCounter(count, `vectorA[${replicaId}]`, bounds);
    if (count > 0n) merged.set(replicaId, count);
  }
  for (const [replicaId, count] of b.entries()) {
    assertValidReplicaId(replicaId, bounds);
    assertValidCounter(count, `vectorB[${replicaId}]`, bounds);
    const prev = merged.get(replicaId) ?? 0n;
    if (count > prev) merged.set(replicaId, count);
  }
  if (merged.size > bounds.maxReplicas) {
    throw new Error(`Merged vector clock exceeds maximum replica limit (${bounds.maxReplicas}).`);
  }
  return merged;
}

/**
 * Pure receive transition: merges remote causal history and increments local replica.
 */
export function observeVectorClock(
  local: VectorClock,
  remote: VectorClock,
  localReplicaId: ReplicaId,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): VectorClock {
  const merged = mergeVectorClocks(local, remote, bounds);
  return incrementVectorClock(merged, localReplicaId, bounds);
}

export interface VectorComponentComparison {
  readonly replicaId: ReplicaId;
  readonly a: bigint;
  readonly b: bigint;
  readonly relation: '<' | '>' | '=';
}

export interface DetailedVectorComparison {
  readonly relationship: CausalRelationship;
  readonly components: readonly VectorComponentComparison[];
  readonly merged: VectorClock;
}

/**
 * Compares two vector clocks within the same causal domain (`CLK-004`, `CLK-005`).
 * Complexity: O((|A| + |B|) log(|A| + |B|)) due to deterministic sorted replica listing.
 */
export function compareVectorClocksDetailed(
  a: VectorClock,
  b: VectorClock,
): DetailedVectorComparison {
  const keys = Array.from(new Set([...a.keys(), ...b.keys()])).sort((x, y) =>
    x < y ? -1 : x > y ? 1 : 0,
  );
  let aHasGreater = false;
  let bHasGreater = false;
  const components: VectorComponentComparison[] = [];
  const merged = new Map<ReplicaId, bigint>();

  for (const replicaId of keys) {
    const va = a.get(replicaId) ?? 0n;
    const vb = b.get(replicaId) ?? 0n;
    let relation: '<' | '>' | '=' = '=';
    if (va < vb) {
      bHasGreater = true;
      relation = '<';
    } else if (va > vb) {
      aHasGreater = true;
      relation = '>';
    }
    const maxVal = va >= vb ? va : vb;
    if (maxVal > 0n) merged.set(replicaId, maxVal);
    components.push({ replicaId, a: va, b: vb, relation });
  }

  let relationship: CausalRelationship;
  if (aHasGreater && bHasGreater) {
    relationship = 'concurrent';
  } else if (aHasGreater) {
    relationship = 'after';
  } else if (bHasGreater) {
    relationship = 'before';
  } else {
    relationship = 'equal';
  }

  return { relationship, components, merged };
}

export function compareVectorClocks(a: VectorClock, b: VectorClock): CausalRelationship {
  return compareVectorClocksDetailed(a, b).relationship;
}
