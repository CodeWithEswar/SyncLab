import { assertValidReplicaId } from '../clocks/contracts.js';
import {
  DECIMAL_NONNEG_PATTERN,
  DEFAULT_CRDT_BOUNDS,
  assertSafeCrdtKey,
  sortUtf16,
  type CrdtBoundsPolicy,
  type CrdtType,
} from './contracts.js';

/** Canonical JSON-safe G-Counter state using decimal strings for exact bigint precision. */
export interface GCounterState {
  readonly counts: Readonly<Record<string, string>>;
}

export interface GCounterIncrementCommand {
  readonly amount: bigint;
}

function parseCounts(raw: unknown, bounds: CrdtBoundsPolicy): Map<string, bigint> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('G-Counter counts must be a plain object.');
  }
  const map = new Map<string, bigint>();
  const rec = raw as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    assertSafeCrdtKey(key);
    assertValidReplicaId(key);
    const valRaw = rec[key];
    if (
      typeof valRaw !== 'string' ||
      valRaw.length > bounds.maxCounterValue.toString().length ||
      !DECIMAL_NONNEG_PATTERN.test(valRaw)
    ) {
      throw new Error(`G-Counter value for "${key}" must be a non-negative decimal string.`);
    }
    const val = BigInt(valRaw);
    if (val > bounds.maxCounterValue) {
      throw new Error(`G-Counter value for "${key}" exceeds maxCounterValue.`);
    }
    if (val > 0n) map.set(key, val);
  }
  if (map.size > bounds.maxReplicas) {
    throw new Error(`G-Counter exceeds maxReplicas (${bounds.maxReplicas}).`);
  }
  return map;
}

function mapToCanonicalState(map: Map<string, bigint>): GCounterState {
  const counts: Record<string, string> = {};
  for (const k of sortUtf16(map.keys())) {
    const v = map.get(k) ?? 0n;
    if (v > 0n) counts[k] = v.toString();
  }
  return { counts };
}

/**
 * State-based increment-only distributed counter (`g-counter@1`, `CRDT-001`–`004`, `CRDT-017`).
 * Merge: componentwise max — O(|A| + |B|).
 * Projection: sum of replica components — O(|R|).
 */
export function createGCounterType(
  bounds: CrdtBoundsPolicy = DEFAULT_CRDT_BOUNDS,
): CrdtType<GCounterState, GCounterIncrementCommand, bigint> {
  return {
    typeId: 'g-counter',
    version: 1,
    initial: () => ({ counts: {} }),
    apply(state, command, context) {
      assertValidReplicaId(context.replicaId);
      if (typeof command.amount !== 'bigint' || command.amount <= 0n) {
        throw new Error('G-Counter increment amount must be strictly positive.');
      }
      const map = parseCounts(state.counts, bounds);
      const next = (map.get(context.replicaId) ?? 0n) + command.amount;
      if (next > bounds.maxCounterValue) {
        throw new Error('G-Counter increment would overflow maxCounterValue.');
      }
      map.set(context.replicaId, next);
      if (map.size > bounds.maxReplicas) {
        throw new Error(`G-Counter exceeds maxReplicas (${bounds.maxReplicas}).`);
      }
      return mapToCanonicalState(map);
    },
    merge(left, right) {
      const l = parseCounts(left.counts, bounds);
      const r = parseCounts(right.counts, bounds);
      for (const [k, rv] of r.entries()) {
        const lv = l.get(k) ?? 0n;
        if (rv > lv) l.set(k, rv);
      }
      if (l.size > bounds.maxReplicas) {
        throw new Error(`Merged G-Counter exceeds maxReplicas (${bounds.maxReplicas}).`);
      }
      return mapToCanonicalState(l);
    },
    value(state) {
      let total = 0n;
      for (const v of parseCounts(state.counts, bounds).values()) total += v;
      return total;
    },
    validate(input) {
      if (typeof input !== 'object' || input === null || !('counts' in input)) {
        throw new Error('Invalid G-Counter state.');
      }
      return mapToCanonicalState(parseCounts((input as { counts: unknown }).counts, bounds));
    },
    equals(left, right) {
      const l = parseCounts(left.counts, bounds);
      const r = parseCounts(right.counts, bounds);
      if (l.size !== r.size) return false;
      for (const [k, lv] of l.entries()) {
        if ((r.get(k) ?? 0n) !== lv) return false;
      }
      return true;
    },
    lessThanOrEqual(left, right) {
      const l = parseCounts(left.counts, bounds);
      const r = parseCounts(right.counts, bounds);
      for (const [k, lv] of l.entries()) {
        if (lv > (r.get(k) ?? 0n)) return false;
      }
      return true;
    },
  };
}

export const G_COUNTER_V1 = createGCounterType();
