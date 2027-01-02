import {
  DEFAULT_CRDT_BOUNDS,
  assertSafeScalarElement,
  sortUtf16,
  type CrdtBoundsPolicy,
  type CrdtType,
} from './contracts.js';

export interface GSetState {
  readonly elements: readonly string[];
}

export interface GSetAddCommand {
  readonly kind: 'add';
  readonly element: string;
}

/**
 * State-based grow-only set (`g-set@1`). No remove/clear operations.
 * Merge: set union — O((|A| + |B|) log(|A| + |B|)) due to canonical sorting.
 */
export function createGSetType(
  bounds: CrdtBoundsPolicy = DEFAULT_CRDT_BOUNDS,
): CrdtType<GSetState, GSetAddCommand, readonly string[]> {
  const validateElements = (raw: unknown): Set<string> => {
    if (!Array.isArray(raw)) throw new Error('G-Set elements must be an array.');
    const set = new Set<string>();
    for (const item of raw) {
      if (typeof item !== 'string') throw new Error('G-Set supports scalar string elements only.');
      assertSafeScalarElement(item, bounds);
      set.add(item);
    }
    if (set.size > bounds.maxSetElements) {
      throw new Error(`G-Set exceeds maxSetElements (${bounds.maxSetElements}).`);
    }
    return set;
  };

  return {
    typeId: 'g-set',
    version: 1,
    initial: () => ({ elements: [] }),
    apply(state, command) {
      if (command.kind !== 'add') throw new Error('G-Set only supports additions.');
      assertSafeScalarElement(command.element, bounds);
      const set = validateElements(state.elements);
      set.add(command.element);
      if (set.size > bounds.maxSetElements) {
        throw new Error(`G-Set exceeds maxSetElements (${bounds.maxSetElements}).`);
      }
      return { elements: sortUtf16(set) };
    },
    merge(left, right) {
      const l = validateElements(left.elements);
      const r = validateElements(right.elements);
      for (const el of r) l.add(el);
      if (l.size > bounds.maxSetElements) {
        throw new Error(`Merged G-Set exceeds maxSetElements (${bounds.maxSetElements}).`);
      }
      return { elements: sortUtf16(l) };
    },
    value(state) {
      return sortUtf16(validateElements(state.elements));
    },
    validate(input) {
      if (typeof input !== 'object' || input === null || !('elements' in input)) {
        throw new Error('Invalid G-Set state.');
      }
      return { elements: sortUtf16(validateElements((input as { elements: unknown }).elements)) };
    },
    equals(left, right) {
      const l = validateElements(left.elements);
      const r = validateElements(right.elements);
      if (l.size !== r.size) return false;
      for (const el of l) if (!r.has(el)) return false;
      return true;
    },
    lessThanOrEqual(left, right) {
      const l = validateElements(left.elements);
      const r = validateElements(right.elements);
      for (const el of l) if (!r.has(el)) return false;
      return true;
    },
  };
}

export const G_SET_V1 = createGSetType();
