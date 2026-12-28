import { describe, expect, it } from 'vitest';
import { G_COUNTER_V1 } from '@synclab/algorithms';
import { CrdtTypeRegistry, verifySemilatticeProperties } from '../index.js';

describe('CrdtTypeRegistry & Verification Helper (Phase 19)', () => {
  it('resolves supported v1 types, fails closed on unknown versions, and blocks incompatible scopes', () => {
    const reg = new CrdtTypeRegistry();
    expect(reg.list()).toHaveLength(6);
    expect(reg.get('g-counter', 1)).not.toBeNull();
    expect(reg.get('g-counter', 2)).toBeNull();
    expect(reg.get('unknown-crdt', 1)).toBeNull();

    const base = {
      crdtType: 'g-counter' as const,
      crdtVersion: 1 as const,
      stateFormatVersion: 1 as const,
      workspaceId: 'ws-1',
      projectId: 'prj-1',
      recordId: 'rec-1',
      recordIncarnation: 'inc-1',
      state: G_COUNTER_V1.initial(),
    };
    expect(() => reg.assertCompatible(base, base)).not.toThrow();
    expect(() => reg.assertCompatible(base, { ...base, workspaceId: 'ws-2' })).toThrow();
    expect(() => reg.assertCompatible(base, { ...base, recordIncarnation: 'inc-2' })).toThrow();
    expect(() => reg.assertCompatible(base, { ...base, crdtType: 'g-set' })).toThrow();
  });

  it('verifies live semilattice checks across states', () => {
    const a = G_COUNTER_V1.apply(
      G_COUNTER_V1.initial(),
      { amount: 2n },
      { replicaId: 'A', eventId: 'e1' },
    );
    const b = G_COUNTER_V1.apply(
      G_COUNTER_V1.initial(),
      { amount: 5n },
      { replicaId: 'B', eventId: 'e2' },
    );
    const c = G_COUNTER_V1.apply(a, { amount: 1n }, { replicaId: 'A', eventId: 'e3' });
    const checks = verifySemilatticeProperties(G_COUNTER_V1, a, b, c);
    expect(checks.every((ch) => ch.passed)).toBe(true);
  });
});
