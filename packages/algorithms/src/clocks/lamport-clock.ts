import { DEFAULT_CLOCK_BOUNDS, assertValidCounter, type ClockBoundsPolicy } from './contracts.js';

export interface LamportClock {
  current(): bigint;
  tick(): bigint;
  observe(remote: bigint): bigint;
}

export interface LamportTransitionResult {
  readonly previous: bigint;
  readonly next: bigint;
  readonly formula: string;
}

/**
 * Pure Lamport local event transition: `L = L + 1` (`CLK-002`, `CLK-015`).
 * Complexity: O(1) counter operations (bounded counter size).
 */
export function tickLamport(
  local: bigint,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): LamportTransitionResult {
  assertValidCounter(local, 'lamport_local', bounds);
  const next = local + 1n;
  assertValidCounter(next, 'lamport_next', bounds);
  return {
    previous: local,
    next,
    formula: `L_next = ${local.toString()} + 1 = ${next.toString()}`,
  };
}

/**
 * Pure Lamport receive transition: `L = max(L_local, L_remote) + 1`.
 * Note: `L(A) < L(B)` is consistent with causality, but does NOT prove A caused B (`CLK-003`).
 */
export function observeLamport(
  local: bigint,
  remote: bigint,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): LamportTransitionResult {
  assertValidCounter(local, 'lamport_local', bounds);
  assertValidCounter(remote, 'lamport_remote', bounds);
  const base = local >= remote ? local : remote;
  const next = base + 1n;
  assertValidCounter(next, 'lamport_next', bounds);
  return {
    previous: local,
    next,
    formula: `L_next = max(${local.toString()}, ${remote.toString()}) + 1 = ${next.toString()}`,
  };
}

/**
 * Deterministic total **display** order using a stable replica tie-breaker.
 * NEVER use as causal proof or automatic business conflict resolution (`CLK-003`, `CLK-030`).
 */
export function compareLamportDisplayOrder(
  a: { readonly counter: bigint; readonly replicaId: string },
  b: { readonly counter: bigint; readonly replicaId: string },
): -1 | 0 | 1 {
  if (a.counter < b.counter) return -1;
  if (a.counter > b.counter) return 1;
  if (a.replicaId < b.replicaId) return -1;
  if (a.replicaId > b.replicaId) return 1;
  return 0;
}

export function createLamportClock(
  initial = 0n,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): LamportClock {
  assertValidCounter(initial, 'lamport_initial', bounds);
  let value = initial;
  return {
    current: () => value,
    tick: () => {
      value = tickLamport(value, bounds).next;
      return value;
    },
    observe: (remote: bigint) => {
      value = observeLamport(value, remote, bounds).next;
      return value;
    },
  };
}
