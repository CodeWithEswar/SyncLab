import { assertValidReplicaId } from '../clocks/contracts.js';
import {
  DEFAULT_CRDT_BOUNDS,
  assertSafeCrdtKey,
  assertSafeScalarElement,
  sortUtf16,
  type CrdtBoundsPolicy,
  type CrdtType,
} from './contracts.js';

/**
 * Dot-tagged Observed-Remove Set (`or-set@1`, add-wins semantics, `CRDT-019`, `CRDT-020`).
 *
 * Each `add` creates a unique dot (`replicaId:eventId`).
 * Each `remove` moves ONLY currently observed dots into `removedDots`.
 * Merge unions `adds` and `removedDots` independently:
 *   active(e) = adds[e] \ removedDots
 * Stale states can NEVER resurrect a removed observed dot, while concurrent unobserved
 * additions survive via their distinct dot!
 */
export interface ORSetState {
  readonly adds: Readonly<Record<string, readonly string[]>>;
  readonly removedDots: readonly string[];
}

export type ORSetCommand =
  | { readonly kind: 'add'; readonly element: string }
  | { readonly kind: 'remove'; readonly element: string };

function parseOrSet(
  raw: unknown,
  bounds: CrdtBoundsPolicy,
): { adds: Map<string, Set<string>>; removed: Set<string> } {
  if (typeof raw !== 'object' || raw === null || !('adds' in raw) || !('removedDots' in raw)) {
    throw new Error('Invalid OR-Set state.');
  }
  const obj = raw as { adds: unknown; removedDots: unknown };
  if (typeof obj.adds !== 'object' || obj.adds === null || Array.isArray(obj.adds)) {
    throw new Error('OR-Set adds must be a plain object.');
  }
  if (!Array.isArray(obj.removedDots)) {
    throw new Error('OR-Set removedDots must be an array.');
  }

  const removed = new Set<string>();
  for (const d of obj.removedDots) {
    if (typeof d !== 'string' || d.length === 0) throw new Error('Invalid OR-Set removed dot.');
    removed.add(d);
  }

  const adds = new Map<string, Set<string>>();
  const owners = new Map<string, string>();
  const addsRec = obj.adds as Record<string, unknown>;
  for (const element of Object.keys(addsRec)) {
    assertSafeCrdtKey(element);
    assertSafeScalarElement(element, bounds);
    const dotsRaw = addsRec[element];
    if (!Array.isArray(dotsRaw)) throw new Error(`OR-Set dots for "${element}" must be an array.`);
    const dotSet = new Set<string>();
    for (const d of dotsRaw) {
      if (typeof d !== 'string' || d.length === 0) throw new Error('Invalid OR-Set dot.');
      const split = d.lastIndexOf(':');
      if (split < 1 || split === d.length - 1 || d.length - split > 129)
        throw new Error('Invalid OR-Set dot identity.');
      assertValidReplicaId(d.slice(0, split));
      if (owners.has(d) && owners.get(d) !== element) throw new Error('Reused OR-Set dot.');
      owners.set(d, element);
      dotSet.add(d);
    }
    if (dotSet.size > bounds.maxDotsPerElement) {
      throw new Error(`OR-Set exceeds maxDotsPerElement (${bounds.maxDotsPerElement}).`);
    }
    if (dotSet.size > 0) adds.set(element, dotSet);
  }
  if (adds.size > bounds.maxSetElements) {
    throw new Error(`OR-Set exceeds maxSetElements (${bounds.maxSetElements}).`);
  }
  for (const dot of removed) if (!owners.has(dot)) throw new Error('Unknown removed OR-Set dot.');
  return { adds, removed };
}

function serializeOrSet(adds: Map<string, Set<string>>, removed: Set<string>): ORSetState {
  const canonicalAdds: Record<string, readonly string[]> = {};
  for (const el of sortUtf16(adds.keys())) {
    const dots = adds.get(el);
    if (dots && dots.size > 0) {
      canonicalAdds[el] = sortUtf16(dots);
    }
  }
  return {
    adds: canonicalAdds,
    removedDots: sortUtf16(removed),
  };
}

export function createORSetType(
  bounds: CrdtBoundsPolicy = DEFAULT_CRDT_BOUNDS,
): CrdtType<ORSetState, ORSetCommand, readonly string[]> {
  return {
    typeId: 'or-set',
    version: 1,
    initial: () => ({ adds: {}, removedDots: [] }),
    apply(state, command, context) {
      assertValidReplicaId(context.replicaId);
      if (command.kind !== 'add' && command.kind !== 'remove')
        throw new Error('Invalid OR-Set command.');
      if (!context.eventId || context.eventId.includes(':') || context.eventId.length > 128)
        throw new Error('Invalid OR-Set event ID.');
      assertSafeCrdtKey(command.element);
      assertSafeScalarElement(command.element, bounds);
      const { adds, removed } = parseOrSet(state, bounds);

      if (command.kind === 'add') {
        const dot = `${context.replicaId}:${context.eventId}`;
        if (removed.has(dot)) {
          throw new Error(
            `Event identity "${dot}" was already removed; never reuse dots (CRDT-007).`,
          );
        }
        const dotSet = adds.get(command.element) ?? new Set<string>();
        dotSet.add(dot);
        if (dotSet.size > bounds.maxDotsPerElement) {
          throw new Error(`OR-Set exceeds maxDotsPerElement (${bounds.maxDotsPerElement}).`);
        }
        adds.set(command.element, dotSet);
        const result = serializeOrSet(adds, removed);
        parseOrSet(result, bounds);
        return result;
      }

      // Remove observes ONLY currently active dots for the element.
      const observed = adds.get(command.element);
      if (observed) {
        for (const d of observed) {
          removed.add(d);
        }
      }
      return serializeOrSet(adds, removed);
    },
    merge(left, right) {
      const l = parseOrSet(left, bounds);
      const r = parseOrSet(right, bounds);

      for (const d of r.removed) l.removed.add(d);
      for (const [el, rDots] of r.adds.entries()) {
        const target = l.adds.get(el) ?? new Set<string>();
        for (const d of rDots) target.add(d);
        if (target.size > bounds.maxDotsPerElement) {
          throw new Error(`Merged OR-Set exceeds maxDotsPerElement (${bounds.maxDotsPerElement}).`);
        }
        l.adds.set(el, target);
      }
      if (l.adds.size > bounds.maxSetElements) {
        throw new Error(`Merged OR-Set exceeds maxSetElements (${bounds.maxSetElements}).`);
      }
      const result = serializeOrSet(l.adds, l.removed);
      parseOrSet(result, bounds);
      return result;
    },
    value(state) {
      const { adds, removed } = parseOrSet(state, bounds);
      const active: string[] = [];
      for (const [el, dots] of adds.entries()) {
        for (const d of dots) {
          if (!removed.has(d)) {
            active.push(el);
            break;
          }
        }
      }
      return sortUtf16(active);
    },
    validate(input) {
      const parsed = parseOrSet(input, bounds);
      return serializeOrSet(parsed.adds, parsed.removed);
    },
    equals(left, right) {
      const l = serializeOrSet(
        ...(() => {
          const p = parseOrSet(left, bounds);
          return [p.adds, p.removed] as const;
        })(),
      );
      const r = serializeOrSet(
        ...(() => {
          const p = parseOrSet(right, bounds);
          return [p.adds, p.removed] as const;
        })(),
      );
      return JSON.stringify(l) === JSON.stringify(r);
    },
    lessThanOrEqual(left, right) {
      const l = parseOrSet(left, bounds);
      const r = parseOrSet(right, bounds);
      for (const d of l.removed) if (!r.removed.has(d)) return false;
      for (const [el, lDots] of l.adds.entries()) {
        const rDots = r.adds.get(el);
        if (!rDots) return false;
        for (const d of lDots) if (!rDots.has(d)) return false;
      }
      return true;
    },
  };
}

export const OR_SET_V1 = createORSetType();
