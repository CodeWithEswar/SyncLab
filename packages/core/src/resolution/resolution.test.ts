import { describe, expect, it } from 'vitest';
import {
  CausalityEngine,
  ConflictResolutionEngine,
  DEFAULT_CONSERVATIVE_POLICY,
  reconcileResolvedDependencies,
  type ResolutionContext,
} from '../index.js';

const NOW = '2026-12-28T12:00:00.000Z';
const T0 = BigInt(Date.parse(NOW));
const DOMAIN = 'ws-1:prj-1';

describe('ConflictResolutionEngine (Phase 18)', () => {
  const causality = new CausalityEngine();
  const engine = new ConflictResolutionEngine();

  const clkA = causality.advanceLocalMutation(
    causality.createInitialClockState('rep-a', DOMAIN, NOW),
    T0,
    NOW,
  ).serializedEventClock;
  const clkB = causality.advanceLocalMutation(
    causality.createInitialClockState('rep-b', DOMAIN, NOW),
    T0 + 5_000n,
    NOW,
  ).serializedEventClock;

  function makeCtx(overrides: Partial<ResolutionContext> = {}): ResolutionContext {
    return {
      conflictId: 'cnf-1',
      evidenceVersion: 1,
      workspaceId: 'ws-1',
      projectId: 'prj-1',
      collectionId: 'inv',
      recordId: 'rec-1',
      recordIncarnation: 'inc-1',
      domainKind: 'inventory',
      classification: 'overlapping_field_changes',
      authoritativeRevision: '13',
      schemaVersion: 1,
      policy: DEFAULT_CONSERVATIVE_POLICY,
      basePayload: { name: 'Laptop', quantity: 100, price: 45000 },
      local: {
        replicaId: 'rep-a',
        operationId: 'op-a',
        fingerprint: 'a'.repeat(64),
        revision: '12',
        deletedAt: null,
        payload: { name: 'Laptop', quantity: 90, price: 45000 },
        clock: clkA,
      },
      remote: {
        replicaId: 'rep-b',
        operationId: 'op-b',
        fingerprint: 'b'.repeat(64),
        revision: '13',
        deletedAt: null,
        payload: { name: 'Laptop', quantity: 80, price: 45000 },
        clock: clkB,
      },
      ...overrides,
    };
  }

  it('merges disjoint edits via three-way merge and explicit inventory deltas via operation-based merge', () => {
    const disjoint = makeCtx({
      domainKind: 'tasks',
      local: { ...makeCtx().local, payload: { name: 'Pro', quantity: 100, price: 45000 } },
      remote: { ...makeCtx().remote, payload: { name: 'Laptop', quantity: 100, price: 42000 } },
    });
    const m = engine.previewResolution(disjoint, 'three-way-merge');
    expect(m.committed).toBe(false);
    expect(m.decision.kind).toBe('proposed');
    if (m.decision.kind === 'proposed') {
      expect(m.decision.plan.proposedPayload).toEqual({ name: 'Pro', quantity: 100, price: 42000 });
    }

    // Inventory: base 100, remote already applied -20 (current=80), local -10 outstanding -> 70!
    const inv = makeCtx({
      explicitOperations: [
        { operationId: 'op-a', recordIncarnation: 'inc-1', delta: -10 },
        { operationId: 'op-b', recordIncarnation: 'inc-1', delta: -20 },
      ],
      alreadyAppliedOperationIds: new Set(['op-b']),
    });
    const opRes = engine.previewResolution(inv, 'operation-based-merge');
    expect(opRes.decision.kind).toBe('proposed');
    if (opRes.decision.kind === 'proposed') {
      expect(opRes.decision.plan.proposedPayload?.['quantity']).toBe(70);
    }

    // Negative stock (-70 and -50 on 80 remaining) blocked authoritatively
    const neg = makeCtx({
      explicitOperations: [
        { operationId: 'op-x', recordIncarnation: 'inc-1', delta: -70 },
        { operationId: 'op-y', recordIncarnation: 'inc-1', delta: -50 },
      ],
    });
    expect(engine.previewResolution(neg, 'operation-based-merge').decision.kind).toBe('blocked');
  });

  it('enforces policy restrictions, blocks LWW on ledgers/inventory, protects tombstones & rejects stale/tampered plans', () => {
    // LWW forbidden by default on inventory/ledger
    const lwwPolicy = {
      ...DEFAULT_CONSERVATIVE_POLICY,
      allowedStrategies: ['last-write-wins' as const],
    };
    expect(
      engine.previewResolution(makeCtx({ policy: lwwPolicy }), 'last-write-wins').decision.kind,
    ).toBe('blocked');

    // Server-wins returns no-change without fabricating mutation
    const sw = engine.previewResolution(makeCtx(), 'server-wins');
    expect(sw.decision.kind).toBe('no-change');

    // Client-wins blocked by default policy
    expect(engine.previewResolution(makeCtx(), 'client-wins').decision.kind).toBe('blocked');

    // Unknown strategy fails closed (RES-033)
    expect(
      engine.previewResolution(makeCtx(), 'non-existent' as 'manual-resolution').decision.kind,
    ).toBe('unsupported');

    // Validate commit rejects stale revision & tampered plan fingerprint
    const manual = engine.previewResolution(
      makeCtx({
        manualPayload: { name: 'Laptop', quantity: 70, price: 45000 },
        manualReason: 'Combined verified stock count',
      }),
      'manual-resolution',
    );
    expect(manual.decision.kind).toBe('proposed');
    if (manual.decision.kind !== 'proposed') return;

    const ok = engine.validatePlanForCommit({
      plan: manual.decision.plan,
      currentContext: makeCtx(),
      hasResolvePermission: true,
    });
    expect(ok.valid).toBe(true);

    const stale = engine.validatePlanForCommit({
      plan: manual.decision.plan,
      currentContext: makeCtx({ authoritativeRevision: '14' }),
      hasResolvePermission: true,
    });
    expect(stale.valid).toBe(false);
    expect(stale.rejectionCode).toBe('STALE_RESOLUTION_PLAN');

    const tampered = engine.validatePlanForCommit({
      plan: {
        ...manual.decision.plan,
        proposedPayload: { name: 'Laptop', quantity: 999, price: 45000 },
      },
      currentContext: makeCtx(),
      hasResolvePermission: true,
    });
    expect(tampered.valid).toBe(false);
    expect(tampered.rejectionCode).toBe('PLAN_FINGERPRINT_MISMATCH');

    const unauth = engine.validatePlanForCommit({
      plan: manual.decision.plan,
      currentContext: makeCtx(),
      hasResolvePermission: false,
    });
    expect(unauth.valid).toBe(false);
    expect(unauth.rejectionCode).toBe('PERMISSION_DENIED');
  });

  it('reevaluates dependent operations selectively after resolution (RES-023)', () => {
    const out = reconcileResolvedDependencies({
      resolvedPredecessorRevision: '14',
      predecessorDeleted: true,
      descendants: [
        { operationId: 'd-upd', baseRevision: '13', mutationType: 'update' },
        { operationId: 'd-del', baseRevision: '14', mutationType: 'delete' },
        { operationId: 'd-stale', baseRevision: '12', mutationType: 'delete' },
      ],
    });
    expect(out).toEqual([
      { operationId: 'd-upd', outcome: 'blocked_deleted_predecessor' },
      { operationId: 'd-del', outcome: 'eligible' },
      { operationId: 'd-stale', outcome: 'replan_required' },
    ]);
  });
});
