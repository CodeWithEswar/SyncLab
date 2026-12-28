import { DEFAULT_CLOCK_BOUNDS, FORBIDDEN_REPLICA_KEYS } from '../clocks/contracts.js';

export interface CrdtBoundsPolicy {
  readonly maxCounterValue: bigint;
  readonly maxReplicas: number;
  readonly maxSetElements: number;
  readonly maxDotsPerElement: number;
  readonly maxElementLength: number;
  readonly maxSerializedBytes: number;
}

export const DEFAULT_CRDT_BOUNDS: CrdtBoundsPolicy = {
  maxCounterValue: DEFAULT_CLOCK_BOUNDS.maxCounter,
  maxReplicas: 128,
  maxSetElements: 1_000,
  maxDotsPerElement: 256,
  maxElementLength: 128,
  maxSerializedBytes: 65_536,
};

export interface CrdtReplicaContext {
  readonly replicaId: string;
  readonly eventId: string;
}

export type CrdtStateRef<T> = unknown extends T ? T : Readonly<T>;

export interface CrdtType<State, Command, Value> {
  readonly typeId: string;
  readonly version: 1;
  initial(): State;
  apply(state: CrdtStateRef<State>, command: Command, context: CrdtReplicaContext): State;
  merge(left: CrdtStateRef<State>, right: CrdtStateRef<State>): State;
  value(state: CrdtStateRef<State>): Value;
  validate(input: unknown): State;
  equals(left: CrdtStateRef<State>, right: CrdtStateRef<State>): boolean;
  lessThanOrEqual(left: CrdtStateRef<State>, right: CrdtStateRef<State>): boolean;
}

export function assertSafeScalarElement(
  element: string,
  bounds: CrdtBoundsPolicy = DEFAULT_CRDT_BOUNDS,
): void {
  if (
    typeof element !== 'string' ||
    element.length === 0 ||
    element.length > bounds.maxElementLength
  ) {
    throw new Error(`Invalid CRDT set element (must be 1..${bounds.maxElementLength} chars).`);
  }
}

export function assertSafeCrdtKey(key: string): void {
  if (FORBIDDEN_REPLICA_KEYS.has(key)) {
    throw new Error(`Forbidden prototype key "${key}" rejected in CRDT state.`);
  }
}

export function sortUtf16(items: Iterable<string>): string[] {
  return Array.from(items).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export const DECIMAL_NONNEG_PATTERN = /^(?:0|[1-9][0-9]*)$/;
