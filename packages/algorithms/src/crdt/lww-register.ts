import { DECIMAL_NONNEG_PATTERN, type CrdtType } from './contracts.js';
import { assertValidReplicaId, DEFAULT_CLOCK_BOUNDS } from '../clocks/contracts.js';

export interface LwwRegisterState {
  readonly value: string | null;
  readonly physicalMs: string;
  readonly logical: string;
  readonly replicaId: string;
  readonly eventId: string;
}

export interface LwwRegisterWriteCommand {
  readonly kind: 'write';
  readonly value: string | null;
  readonly physicalMs: bigint;
  readonly logical: bigint;
}

function compareOrder(a: LwwRegisterState, b: LwwRegisterState): -1 | 0 | 1 {
  const pa = BigInt(a.physicalMs);
  const pb = BigInt(b.physicalMs);
  if (pa < pb) return -1;
  if (pa > pb) return 1;
  const la = BigInt(a.logical);
  const lb = BigInt(b.logical);
  if (la < lb) return -1;
  if (la > lb) return 1;
  if (a.replicaId < b.replicaId) return -1;
  if (a.replicaId > b.replicaId) return 1;
  if (a.eventId < b.eventId) return -1;
  if (a.eventId > b.eventId) return 1;
  return 0;
}

/**
 * State-based LWW-Register (`lww-register@1`, `CRDT-018`).
 * Ordering: (HLC physicalMs, logical, replicaId, eventId).
 * Contradictory values under the exact same ordering identity throw an integrity error!
 */
export const LWW_REGISTER_V1: CrdtType<LwwRegisterState, LwwRegisterWriteCommand, string | null> = {
  typeId: 'lww-register',
  version: 1,
  initial: () => ({
    value: null,
    physicalMs: '0',
    logical: '0',
    replicaId: '',
    eventId: '',
  }),
  apply(state, command, context) {
    if (
      command.kind !== 'write' ||
      typeof command.physicalMs !== 'bigint' ||
      typeof command.logical !== 'bigint' ||
      command.physicalMs < 0n ||
      command.logical < 0n ||
      command.logical > DEFAULT_CLOCK_BOUNDS.maxHlcLogical
    ) {
      throw new Error('Invalid LWW-Register write or clock.');
    }
    assertValidReplicaId(context.replicaId);
    const prevP = BigInt(state.physicalMs);
    const prevL = BigInt(state.logical);
    const nextP = command.physicalMs >= prevP ? command.physicalMs : prevP;
    let nextL =
      nextP === prevP ? (command.logical > prevL ? command.logical : prevL + 1n) : command.logical;
    if (nextP === prevP && nextL <= prevL) {
      nextL = prevL + 1n;
    }
    if (nextP < 0n || nextL < 0n) {
      throw new Error('LWW-Register ordering metadata cannot be negative.');
    }
    return LWW_REGISTER_V1.validate({
      value: command.value,
      physicalMs: nextP.toString(),
      logical: nextL.toString(),
      replicaId: context.replicaId,
      eventId: context.eventId,
    });
  },
  merge(left, right) {
    const l = LWW_REGISTER_V1.validate(left);
    const r = LWW_REGISTER_V1.validate(right);
    const cmp = compareOrder(l, r);
    if (cmp === 0) {
      if (l.value !== r.value) {
        throw new Error(
          `Integrity failure: contradictory LWW-Register values under identical event identity "${l.replicaId}:${l.eventId}".`,
        );
      }
      return l;
    }
    return cmp > 0 ? l : r;
  },
  value(state) {
    return state.value;
  },
  validate(input) {
    if (typeof input !== 'object' || input === null) {
      throw new Error('Invalid LWW-Register state.');
    }
    const r = input as Record<string, unknown>;
    const phys = r['physicalMs'];
    const log = r['logical'];
    if (
      typeof phys !== 'string' ||
      !DECIMAL_NONNEG_PATTERN.test(phys) ||
      typeof log !== 'string' ||
      !DECIMAL_NONNEG_PATTERN.test(log) ||
      typeof r['replicaId'] !== 'string' ||
      typeof r['eventId'] !== 'string' ||
      (r['value'] !== null && typeof r['value'] !== 'string')
    ) {
      throw new Error('Invalid LWW-Register fields.');
    }
    if (
      phys.length > 20 ||
      log.length > 5 ||
      BigInt(phys) > DEFAULT_CLOCK_BOUNDS.maxCounter ||
      BigInt(log) > DEFAULT_CLOCK_BOUNDS.maxHlcLogical
    ) {
      throw new Error('LWW-Register clock exceeds bounds.');
    }
    if (
      r['replicaId'] !== '' ||
      r['eventId'] !== '' ||
      r['value'] !== null ||
      phys !== '0' ||
      log !== '0'
    ) {
      assertValidReplicaId(r['replicaId']);
      if (!r['eventId'] || r['eventId'].length > 128)
        throw new Error('Invalid LWW event identity.');
    }
    return {
      value: r['value'],
      physicalMs: phys,
      logical: log,
      replicaId: r['replicaId'],
      eventId: r['eventId'],
    };
  },
  equals(left, right) {
    return compareOrder(left, right) === 0 && left.value === right.value;
  },
  lessThanOrEqual(left, right) {
    const cmp = compareOrder(left, right);
    if (cmp === 0) return left.value === right.value;
    return cmp < 0;
  },
};
