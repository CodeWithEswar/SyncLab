import { describe, expect, it } from 'vitest';
import {
  CausalityEngine,
  ConflictDetectionEngine,
  analyzeConflictDependencies,
  buildConflictDeduplicationKey,
  canTransitionConflictLifecycle,
  evaluateNonNegativeInventoryConstraint,
} from '../index.js';

const NOW = '2026-12-28T12:00:00.000Z';
const T0 = BigInt(Date.parse(NOW));
const DOMAIN = 'ws-1:prj-1';

describe('ConflictDetectionEngine (Phase 17)', () => {
  const causality = new CausalityEngine();
  const engine = new ConflictDetectionEngine();
  const sA0 = causality.createInitialClockState('rep-a', DOMAIN, NOW);
  const sB0 = causality.createInitialClockState('rep-b', DOMAIN, NOW);
  const clkA = causality.advanceLocalMutation(sA0, T0, NOW).serializedEventClock;
  const clkB = causality.advanceLocalMutation(sB0, T0, NOW).serializedEventClock;

  const base = { name: 'Laptop', quantity: 100, price: 45000 };

  it('classifies duplicate ops as no-conflict, same-field overlap, non-overlapping merge candidate & equivalent values', () => {
    // Duplicate operation delivery
    const dup = engine.detect({
      workspaceId: 'ws-1',
      projectId: 'prj-1',
      collectionId: 'col-1',
      recordId: 'rec-1',
      causalDomainId: DOMAIN,
      baseRevision: '1',
      basePayload: base,
      local: {
        operationId: 'op-1',
        fingerprint: 'a'.repeat(64),
        mutationType: 'update',
        revision: '1',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, quantity: 90 },
        causalContext: clkA,
      },
      remote: {
        operationId: 'op-1',
        fingerprint: 'a'.repeat(64),
        mutationType: 'update',
        revision: '2',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, quantity: 90 },
        causalContext: clkA,
      },
    });
    expect(dup.kind).toBe('no-conflict');
    if (dup.kind === 'no-conflict') expect(dup.duplicateOperation).toBe(true);

    // Overlapping field edits
    const overlap = engine.detect({
      workspaceId: 'ws-1',
      projectId: 'prj-1',
      collectionId: 'col-1',
      recordId: 'rec-1',
      causalDomainId: DOMAIN,
      baseRevision: '1',
      basePayload: base,
      local: {
        operationId: 'op-a',
        fingerprint: 'a'.repeat(64),
        mutationType: 'update',
        revision: '1',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, quantity: 90 },
        causalContext: clkA,
      },
      remote: {
        operationId: 'op-b',
        fingerprint: 'b'.repeat(64),
        mutationType: 'update',
        revision: '2',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, quantity: 80 },
        causalContext: clkB,
      },
    });
    expect(overlap.kind).toBe('conflict');
    if (overlap.kind === 'conflict') {
      expect(overlap.classification).toBe('overlapping_field_changes');
      expect(overlap.evidence.overlappingFieldPaths).toEqual(['/quantity']);
    }

    // Disjoint edits -> merge-candidate requiring validation (never auto-merged)
    const disjoint = engine.detect({
      workspaceId: 'ws-1',
      projectId: 'prj-1',
      collectionId: 'col-1',
      recordId: 'rec-1',
      causalDomainId: DOMAIN,
      baseRevision: '1',
      basePayload: base,
      local: {
        operationId: 'op-a',
        fingerprint: 'a'.repeat(64),
        mutationType: 'update',
        revision: '1',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, name: 'Workstation' },
        causalContext: clkA,
      },
      remote: {
        operationId: 'op-b',
        fingerprint: 'b'.repeat(64),
        mutationType: 'update',
        revision: '2',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, price: 42000 },
        causalContext: clkB,
      },
    });
    expect(disjoint.kind).toBe('merge-candidate');
    if (disjoint.kind === 'merge-candidate') expect(disjoint.requiresValidation).toBe(true);
  });

  it('detects update/delete, delete/update, create/create, schema conflict, missing base & inventory constraint', () => {
    const ud = engine.detect({
      workspaceId: 'ws-1',
      projectId: 'prj-1',
      collectionId: 'col-1',
      recordId: 'rec-1',
      causalDomainId: DOMAIN,
      baseRevision: '1',
      basePayload: base,
      local: {
        operationId: 'op-a',
        fingerprint: 'a'.repeat(64),
        mutationType: 'update',
        revision: '1',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, quantity: 90 },
        causalContext: clkA,
      },
      remote: {
        operationId: 'op-b',
        fingerprint: 'b'.repeat(64),
        mutationType: 'delete',
        revision: '2',
        schemaVersion: 1,
        deletedAt: NOW,
        payload: null,
        causalContext: clkB,
      },
    });
    expect(ud.kind).toBe('conflict');
    if (ud.kind === 'conflict') expect(ud.classification).toBe('concurrent_update_delete');

    const du = engine.detect({
      workspaceId: 'ws-1',
      projectId: 'prj-1',
      collectionId: 'col-1',
      recordId: 'rec-1',
      causalDomainId: DOMAIN,
      baseRevision: '1',
      basePayload: base,
      local: {
        operationId: 'op-a',
        fingerprint: 'a'.repeat(64),
        mutationType: 'delete',
        revision: '1',
        schemaVersion: 1,
        deletedAt: NOW,
        payload: null,
        causalContext: clkA,
      },
      remote: {
        operationId: 'op-b',
        fingerprint: 'b'.repeat(64),
        mutationType: 'update',
        revision: '2',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, price: 41000 },
        causalContext: clkB,
      },
    });
    expect(du.kind).toBe('conflict');
    if (du.kind === 'conflict') expect(du.classification).toBe('concurrent_delete_update');

    const cc = engine.detect({
      workspaceId: 'ws-1',
      projectId: 'prj-1',
      collectionId: 'col-1',
      recordId: 'rec-1',
      causalDomainId: DOMAIN,
      baseRevision: null,
      basePayload: null,
      local: {
        operationId: 'op-a',
        fingerprint: 'a'.repeat(64),
        mutationType: 'create',
        revision: null,
        schemaVersion: 1,
        deletedAt: null,
        payload: base,
        causalContext: clkA,
      },
      remote: {
        operationId: 'op-b',
        fingerprint: 'b'.repeat(64),
        mutationType: 'create',
        revision: '1',
        schemaVersion: 1,
        deletedAt: null,
        payload: base,
        causalContext: clkB,
      },
    });
    expect(cc.kind).toBe('conflict');
    if (cc.kind === 'conflict') expect(cc.classification).toBe('create_identity_collision');

    const missingBase = engine.detect({
      workspaceId: 'ws-1',
      projectId: 'prj-1',
      collectionId: 'col-1',
      recordId: 'rec-1',
      causalDomainId: DOMAIN,
      baseRevision: '1',
      basePayload: null,
      local: {
        operationId: 'op-a',
        fingerprint: 'a'.repeat(64),
        mutationType: 'update',
        revision: '1',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, quantity: 90 },
        causalContext: clkA,
      },
      remote: {
        operationId: 'op-b',
        fingerprint: 'b'.repeat(64),
        mutationType: 'update',
        revision: '2',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, quantity: 80 },
        causalContext: clkB,
      },
    });
    expect(missingBase.kind).toBe('insufficient-evidence');

    const schema = engine.detect({
      workspaceId: 'ws-1',
      projectId: 'prj-1',
      collectionId: 'col-1',
      recordId: 'rec-1',
      causalDomainId: DOMAIN,
      baseRevision: '1',
      basePayload: base,
      local: {
        operationId: 'op-a',
        fingerprint: 'a'.repeat(64),
        mutationType: 'update',
        revision: '1',
        schemaVersion: 1,
        deletedAt: null,
        payload: base,
        causalContext: clkA,
      },
      remote: {
        operationId: 'op-b',
        fingerprint: 'b'.repeat(64),
        mutationType: 'update',
        revision: '2',
        schemaVersion: 2,
        deletedAt: null,
        payload: base,
        causalContext: clkB,
      },
    });
    expect(schema.kind).toBe('conflict');
    if (schema.kind === 'conflict') expect(schema.classification).toBe('schema_version_conflict');

    // Domain constraint: sell 70 (left 30) + sell 50 (left 50) -> 120 > 100
    const inv = engine.detect({
      workspaceId: 'ws-1',
      projectId: 'prj-1',
      collectionId: 'col-1',
      recordId: 'rec-1',
      causalDomainId: DOMAIN,
      baseRevision: '1',
      basePayload: base,
      local: {
        operationId: 'op-a',
        fingerprint: 'a'.repeat(64),
        mutationType: 'update',
        revision: '1',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, quantity: 30 },
        causalContext: clkA,
      },
      remote: {
        operationId: 'op-b',
        fingerprint: 'b'.repeat(64),
        mutationType: 'update',
        revision: '2',
        schemaVersion: 1,
        deletedAt: null,
        payload: { ...base, quantity: 50 },
        causalContext: clkB,
      },
      domainConstraintEvaluator: evaluateNonNegativeInventoryConstraint,
    });
    expect(inv.kind).toBe('conflict');
    if (inv.kind === 'conflict') expect(inv.classification).toBe('domain_constraint_conflict');
  });

  it('enforces deduplication symmetry/asymmetry, lifecycle resolution guard & selective dependency blocking', () => {
    const sym1 = buildConflictDeduplicationKey({
      workspaceId: 'w',
      projectId: 'p',
      recordId: 'r',
      classification: 'overlapping_field_changes',
      localOperationId: 'op-a',
      remoteOperationId: 'op-b',
      authoritativeRevision: '2',
    });
    const sym2 = buildConflictDeduplicationKey({
      workspaceId: 'w',
      projectId: 'p',
      recordId: 'r',
      classification: 'overlapping_field_changes',
      localOperationId: 'op-b',
      remoteOperationId: 'op-a',
      authoritativeRevision: '2',
    });
    expect(sym1).toBe(sym2);

    const asym1 = buildConflictDeduplicationKey({
      workspaceId: 'w',
      projectId: 'p',
      recordId: 'r',
      classification: 'concurrent_update_delete',
      localOperationId: 'op-a',
      remoteOperationId: 'op-b',
      authoritativeRevision: '2',
    });
    const asym2 = buildConflictDeduplicationKey({
      workspaceId: 'w',
      projectId: 'p',
      recordId: 'r',
      classification: 'concurrent_update_delete',
      localOperationId: 'op-b',
      remoteOperationId: 'op-a',
      authoritativeRevision: '2',
    });
    expect(asym1).not.toBe(asym2);

    expect(canTransitionConflictLifecycle('ready_for_resolution', 'resolved')).toBe(false);
    expect(
      canTransitionConflictLifecycle('ready_for_resolution', 'resolved', {
        hasVerifiedResolution: true,
      }),
    ).toBe(true);

    const impact = analyzeConflictDependencies(
      [
        { operationId: 'op-1', predecessorOperationId: null },
        { operationId: 'op-2', predecessorOperationId: 'op-1' },
        { operationId: 'op-3', predecessorOperationId: 'op-2' },
        { operationId: 'op-unrelated', predecessorOperationId: null },
      ],
      ['op-1'],
    );
    expect(impact.directBlockedIds).toEqual(['op-2']);
    expect(impact.transitiveBlockedIds).toEqual(['op-3']);
    expect(impact.eligibleOperationIds).toEqual(['op-unrelated']);
  });
});
