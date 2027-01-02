import {
  CRDT_MAP_V1,
  G_COUNTER_V1,
  G_SET_V1,
  LWW_REGISTER_V1,
  OR_SET_V1,
  PN_COUNTER_V1,
  type CrdtType,
} from '@synclab/algorithms';

export type CrdtTypeId =
  'g-counter' | 'pn-counter' | 'g-set' | 'or-set' | 'lww-register' | 'crdt-map';

export interface CrdtTypeMeta {
  readonly typeId: CrdtTypeId;
  readonly version: 1;
  readonly label: string;
  readonly description: string;
  readonly safeUseCases: string;
  readonly limitation: string;
}

export const CRDT_TYPE_CATALOG: readonly CrdtTypeMeta[] = [
  {
    typeId: 'g-counter',
    version: 1,
    label: 'G-Counter',
    description: 'Increment-only distributed counter using componentwise maximum.',
    safeUseCases: 'Completed focus sessions, view/usage counts.',
    limitation: 'Cannot decrement; do not use for mutable balances.',
  },
  {
    typeId: 'pn-counter',
    version: 1,
    label: 'PN-Counter',
    description: 'Composed of positive and negative G-Counters.',
    safeUseCases: 'Unconstrained net counters.',
    limitation:
      'Projected value can become negative; unsafe for stock/financial ledgers (CRDT-036).',
  },
  {
    typeId: 'g-set',
    version: 1,
    label: 'G-Set',
    description: 'Add-only distributed set merged via union.',
    safeUseCases: 'Collected achievements, immutable tags.',
    limitation: 'Elements can never be removed.',
  },
  {
    typeId: 'or-set',
    version: 1,
    label: 'OR-Set',
    description: 'Dot-tagged observed-remove set with add-wins semantics.',
    safeUseCases: 'Collaborative tags, group membership.',
    limitation: 'Removed dot metadata grows until safe causal compaction.',
  },
  {
    typeId: 'lww-register',
    version: 1,
    label: 'LWW-Register',
    description: 'Deterministic value register ordered by HLC -> replicaId -> eventId.',
    safeUseCases: 'Display names, low-risk preferences.',
    limitation: 'Supersedes losing concurrent intents.',
  },
  {
    typeId: 'crdt-map',
    version: 1,
    label: 'CRDT Map',
    description: 'Fixed-schema composition of LWW-Register, G-Counter, G-Set & OR-Set.',
    safeUseCases: 'Collaborative profile records.',
    limitation: 'Does not enforce cross-field invariants.',
  },
];

export interface CrdtStateEnvelopeV1 {
  readonly crdtType: CrdtTypeId;
  readonly crdtVersion: 1;
  readonly stateFormatVersion: 1;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly recordId: string;
  readonly recordIncarnation: string;
  readonly state: unknown;
}

export interface SemilatticeVerificationCheck {
  readonly property: 'commutativity' | 'associativity' | 'idempotency' | 'upper_bound';
  readonly passed: boolean;
  readonly detail: string;
}

export function verifySemilatticeProperties<S, C, V>(
  crdt: CrdtType<S, C, V>,
  a: S,
  b: S,
  c: S,
): readonly SemilatticeVerificationCheck[] {
  const ab = crdt.merge(a, b);
  const ba = crdt.merge(b, a);
  const comm = crdt.equals(ab, ba);
  const assoc = crdt.equals(crdt.merge(ab, c), crdt.merge(a, crdt.merge(b, c)));
  const idem = crdt.equals(crdt.merge(a, a), a);
  const ub = crdt.lessThanOrEqual(a, ab) && crdt.lessThanOrEqual(b, ab);

  return [
    {
      property: 'commutativity',
      passed: comm,
      detail: comm ? 'merge(A, B) equals merge(B, A).' : 'Order changed merged result.',
    },
    {
      property: 'associativity',
      passed: assoc,
      detail: assoc
        ? 'merge(merge(A, B), C) equals merge(A, merge(B, C)).'
        : 'Grouping changed result.',
    },
    {
      property: 'idempotency',
      passed: idem,
      detail: idem ? 'merge(A, A) equals A.' : 'Duplicate merge mutated state.',
    },
    {
      property: 'upper_bound',
      passed: ub,
      detail: ub
        ? 'A <= merge(A, B) and B <= merge(A, B).'
        : 'Merged state failed upper-bound law.',
    },
  ];
}

/**
 * Centralized versioned CRDT registry failing closed on unknown types/versions (`CRDT-012`).
 */
export class CrdtTypeRegistry {
  public get(typeId: string, version: number): CrdtType<unknown, unknown, unknown> | null {
    if (version !== 1) return null;
    switch (typeId) {
      case 'g-counter':
        return G_COUNTER_V1 as CrdtType<unknown, unknown, unknown>;
      case 'pn-counter':
        return PN_COUNTER_V1 as CrdtType<unknown, unknown, unknown>;
      case 'g-set':
        return G_SET_V1 as CrdtType<unknown, unknown, unknown>;
      case 'or-set':
        return OR_SET_V1 as CrdtType<unknown, unknown, unknown>;
      case 'lww-register':
        return LWW_REGISTER_V1 as CrdtType<unknown, unknown, unknown>;
      case 'crdt-map':
        return CRDT_MAP_V1 as CrdtType<unknown, unknown, unknown>;
      default:
        return null;
    }
  }

  public list(): readonly CrdtTypeMeta[] {
    return CRDT_TYPE_CATALOG;
  }

  public assertCompatible(left: CrdtStateEnvelopeV1, right: CrdtStateEnvelopeV1): void {
    if (
      left.stateFormatVersion !== 1 ||
      right.stateFormatVersion !== 1 ||
      !this.get(left.crdtType, left.crdtVersion)
    ) {
      throw new Error('Unsupported CRDT state format or version.');
    }
    if (
      left.workspaceId !== right.workspaceId ||
      left.projectId !== right.projectId ||
      left.recordId !== right.recordId
    ) {
      throw new Error(
        'Cannot merge CRDT states from different tenant or record scopes (CRDT-029).',
      );
    }
    if (left.recordIncarnation !== right.recordIncarnation) {
      throw new Error('Cannot merge CRDT states from different record incarnations (CRDT-013).');
    }
    if (left.crdtType !== right.crdtType || left.crdtVersion !== right.crdtVersion) {
      throw new Error(
        `Incompatible CRDT type/version (${left.crdtType}@${left.crdtVersion} vs ${right.crdtType}@${right.crdtVersion}).`,
      );
    }
  }
}
