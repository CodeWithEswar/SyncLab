import { DEFAULT_CRDT_BOUNDS, type CrdtBoundsPolicy, type CrdtType } from './contracts.js';
import { createGCounterType, type GCounterState } from './g-counter.js';

export interface PNCounterState {
  readonly positive: GCounterState;
  readonly negative: GCounterState;
}

export type PNCounterCommand =
  | { readonly kind: 'increment'; readonly amount: bigint }
  | { readonly kind: 'decrement'; readonly amount: bigint };

/**
 * State-based Positive-Negative Counter (`pn-counter@1`) composed from two G-Counters.
 * Projected value = value(positive) - value(negative) (may become negative!).
 * NEVER use as a substitute for transactional financial ledgers or non-negative stock (`CRDT-036`).
 */
export function createPNCounterType(
  bounds: CrdtBoundsPolicy = DEFAULT_CRDT_BOUNDS,
): CrdtType<PNCounterState, PNCounterCommand, bigint> {
  const g = createGCounterType(bounds);
  return {
    typeId: 'pn-counter',
    version: 1,
    initial: () => ({ positive: g.initial(), negative: g.initial() }),
    apply(state, command, context) {
      if (command.kind !== 'increment' && command.kind !== 'decrement')
        throw new Error('Invalid PN-Counter command.');
      if (command.kind === 'increment') {
        return {
          positive: g.apply(state.positive, { amount: command.amount }, context),
          negative: state.negative,
        };
      }
      return {
        positive: state.positive,
        negative: g.apply(state.negative, { amount: command.amount }, context),
      };
    },
    merge(left, right) {
      return {
        positive: g.merge(left.positive, right.positive),
        negative: g.merge(left.negative, right.negative),
      };
    },
    value(state) {
      return g.value(state.positive) - g.value(state.negative);
    },
    validate(input) {
      if (
        typeof input !== 'object' ||
        input === null ||
        !('positive' in input) ||
        !('negative' in input)
      ) {
        throw new Error('Invalid PN-Counter state.');
      }
      const rec = input as { positive: unknown; negative: unknown };
      return {
        positive: g.validate(rec.positive),
        negative: g.validate(rec.negative),
      };
    },
    equals(left, right) {
      return g.equals(left.positive, right.positive) && g.equals(left.negative, right.negative);
    },
    lessThanOrEqual(left, right) {
      return (
        g.lessThanOrEqual(left.positive, right.positive) &&
        g.lessThanOrEqual(left.negative, right.negative)
      );
    },
  };
}

export const PN_COUNTER_V1 = createPNCounterType();
