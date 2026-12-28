import {
  DEFAULT_CLOCK_BOUNDS,
  FORBIDDEN_REPLICA_KEYS,
  assertValidCounter,
  assertValidReplicaId,
  type ClockBoundsPolicy,
  type HybridTimestamp,
  type SerializedCausalClockV1,
  type VectorClock,
} from './contracts.js';

const DECIMAL_BIGINT_PATTERN = /^(?:0|[1-9][0-9]*)$/;

function parseDecimalBigInt(raw: unknown, label: string, bounds: ClockBoundsPolicy): bigint {
  if (typeof raw !== 'string' || !DECIMAL_BIGINT_PATTERN.test(raw)) {
    throw new Error(`Invalid decimal string for ${label}.`);
  }
  const value = BigInt(raw);
  assertValidCounter(value, label, bounds);
  return value;
}

/**
 * Precision-safe, canonical JSON-compatible serializer for vector clocks (`CLK-016`, `CLK-018`).
 * Keys are sorted lexicographically by UTF-16 code units; zero entries are omitted.
 */
export function serializeVectorClock(
  clock: VectorClock,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): Readonly<Record<string, string>> {
  const keys = Array.from(clock.keys()).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const out: Record<string, string> = {};
  let count = 0;

  for (const key of keys) {
    assertValidReplicaId(key, bounds);
    const val = clock.get(key) ?? 0n;
    assertValidCounter(val, `vector[${key}]`, bounds);
    if (val > 0n) {
      out[key] = val.toString();
      count += 1;
    }
  }
  if (count > bounds.maxReplicas) {
    throw new Error(`Vector clock exceeds maxReplicas (${bounds.maxReplicas}).`);
  }
  return out;
}

export function deserializeVectorClock(
  raw: unknown,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): VectorClock {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Vector clock wire representation must be a plain object.');
  }
  const keys = Object.keys(raw);
  if (keys.length > bounds.maxReplicas) {
    throw new Error(`Vector clock exceeds maxReplicas (${bounds.maxReplicas}).`);
  }
  const map = new Map<string, bigint>();
  const record = raw as Record<string, unknown>;
  for (const key of keys) {
    if (FORBIDDEN_REPLICA_KEYS.has(key)) {
      throw new Error(`Forbidden prototype key "${key}" rejected in vector clock.`);
    }
    assertValidReplicaId(key, bounds);
    const val = parseDecimalBigInt(record[key], `vector[${key}]`, bounds);
    if (val > 0n) map.set(key, val);
  }
  return map;
}

export function serializeCausalClockV1(
  input: {
    readonly lamport: bigint;
    readonly vector: VectorClock;
    readonly hlc: HybridTimestamp;
  },
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): SerializedCausalClockV1 {
  assertValidCounter(input.lamport, 'lamport', bounds);
  assertValidCounter(input.hlc.physical, 'hlc.physical', bounds);
  if (input.hlc.logical < 0n || input.hlc.logical > bounds.maxHlcLogical) {
    throw new Error('hlc.logical exceeds bounds.');
  }

  const serialized: SerializedCausalClockV1 = {
    clockVersion: 1,
    lamport: input.lamport.toString(),
    vector: serializeVectorClock(input.vector, bounds),
    hlc: {
      physical: input.hlc.physical.toString(),
      logical: input.hlc.logical.toString(),
    },
  };
  const byteLength = new TextEncoder().encode(JSON.stringify(serialized)).byteLength;
  if (byteLength > bounds.maxSerializedBytes) {
    throw new Error(`Serialized clock exceeds maxSerializedBytes (${bounds.maxSerializedBytes}).`);
  }
  return serialized;
}

export function deserializeCausalClockV1(
  raw: unknown,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): {
  readonly clockVersion: 1;
  readonly lamport: bigint;
  readonly vector: VectorClock;
  readonly hlc: HybridTimestamp;
} {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Serialized clock must be an object.');
  }
  const encoded = JSON.stringify(raw);
  if (new TextEncoder().encode(encoded).byteLength > bounds.maxSerializedBytes) {
    throw new Error(`Serialized clock exceeds maxSerializedBytes (${bounds.maxSerializedBytes}).`);
  }
  const obj = raw as Record<string, unknown>;
  if (obj['clockVersion'] !== 1) {
    throw new Error(`Unsupported clock schema version: ${String(obj['clockVersion'])}.`);
  }
  const lamport = parseDecimalBigInt(obj['lamport'], 'lamport', bounds);
  const vector = deserializeVectorClock(obj['vector'], bounds);
  const hlcRaw = obj['hlc'];
  if (typeof hlcRaw !== 'object' || hlcRaw === null || Array.isArray(hlcRaw)) {
    throw new Error('Serialized HLC must be an object.');
  }
  const hlcObj = hlcRaw as Record<string, unknown>;
  const physical = parseDecimalBigInt(hlcObj['physical'], 'hlc.physical', bounds);
  const logical = parseDecimalBigInt(hlcObj['logical'], 'hlc.logical', bounds);
  if (logical > bounds.maxHlcLogical) {
    throw new Error(`hlc.logical exceeds bound (${bounds.maxHlcLogical.toString()}).`);
  }
  return { clockVersion: 1, lamport, vector, hlc: { physical, logical } };
}
