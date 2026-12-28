import { describe, expect, it } from 'vitest';
import {
  CF_0082_DEMO,
  ResolutionDraftController,
  buildConflictComparison,
  classifyDependencyImpact,
  planBulkConflictResolution,
  validatePreviewPreconditions,
} from './inspector.js';

describe('Phase 26 — Conflict Inspector, Drafts, Stale Guard & Bulk Planner', () => {
  it('classifies Conflict CF-0082 (priority=local-only, status=overlapping) and guards missing base', () => {
    const cmp = buildConflictComparison({
      conflictId: CF_0082_DEMO.conflictId,
      evidenceVersion: 'ev-1',
      base: CF_0082_DEMO.base,
      local: CF_0082_DEMO.local,
      remote: CF_0082_DEMO.remote,
      currentAuthoritativeRevision: CF_0082_DEMO.authoritativeRevision,
      causalRelationship: 'concurrent',
    });
    expect(cmp.completeness).toBe('complete');
    expect(cmp.requiresManualDecision).toBe(true);
    const byField = Object.fromEntries(cmp.fields.map((f) => [f.fieldName, f]));
    expect(byField['priority']?.classification).toBe('local-only-change');
    expect(byField['priority']?.safeCandidateValue).toBe('High');
    expect(byField['status']?.classification).toBe('overlapping-change');
    expect(byField['title']?.classification).toBe('unchanged');

    // Scenario D: Missing base never substitutes current remote state
    const noBase = buildConflictComparison({
      conflictId: 'CF-NOBASE',
      evidenceVersion: 'ev-1',
      base: { status: 'unavailable', reason: 'Pruned' },
      local: CF_0082_DEMO.local,
      remote: CF_0082_DEMO.remote,
      currentAuthoritativeRevision: 'v12',
      causalRelationship: 'unknown',
    });
    expect(noBase.completeness).toBe('partial');
    expect(noBase.missingBaseNotice).toMatch(/unavailable/i);
  });

  it('tracks draft undo/redo, detects stale v12->v13 previews (Scenario F), and blocks protected domains (Scenarios I & J)', () => {
    const draft = new ResolutionDraftController({
      conflictId: 'CF-0082',
      expectedAuthoritativeRevision: 'v12',
      selections: { priority: { source: 'local', value: 'High' } },
      generation: 0,
    });
    draft.selectField('status', 'local', 'In progress');
    expect(draft.getState().selections['status']?.value).toBe('In progress');
    draft.selectField('status', 'remote', 'Completed');
    expect(draft.getState().selections['status']?.value).toBe('Completed');
    expect(draft.undo().selections['status']?.value).toBe('In progress');
    expect(draft.redo().selections['status']?.value).toBe('Completed');

    // Scenario F: Concurrent v13 commit invalidates preview while preserving draft
    const stale = validatePreviewPreconditions({
      expectedRevision: 'v12',
      currentRevision: 'v13',
      completeness: 'complete',
      domainType: 'tasks',
      unresolvedFieldCount: 0,
    });
    expect(stale.status).toBe('stale');
    expect(stale.preservedDraft).toBe(true);

    // Scenarios I & J: Financial ledger & inventory protected from generic overwrite
    expect(
      validatePreviewPreconditions({
        expectedRevision: 'v12',
        currentRevision: 'v12',
        completeness: 'complete',
        domainType: 'financial-ledger',
        unresolvedFieldCount: 0,
      }).status,
    ).toBe('blocked');
    expect(
      validatePreviewPreconditions({
        expectedRevision: 'v12',
        currentRevision: 'v12',
        completeness: 'complete',
        domainType: 'inventory',
        unresolvedFieldCount: 0,
      }).status,
    ).toBe('blocked');
  });

  it('classifies observed vs transitive dependencies and plans safe bulk resolution (Scenario K)', () => {
    const impact = classifyDependencyImpact(
      [
        { operationId: 'op_1', predecessorOperationId: null },
        { operationId: 'op_2', predecessorOperationId: 'op_1' },
        { operationId: 'op_3', predecessorOperationId: 'op_2' },
        { operationId: 'op_free', predecessorOperationId: null },
      ],
      ['op_1'],
    );
    const byId = Object.fromEntries(impact.map((e) => [e.operationId, e]));
    expect(byId['op_2']).toMatchObject({ impact: 'blocked', relation: 'observed' });
    expect(byId['op_3']).toMatchObject({ impact: 'blocked', relation: 'transitive_inferred' });
    expect(byId['op_free']).toMatchObject({ impact: 'unaffected' });

    const plan = planBulkConflictResolution([
      {
        conflictId: 'c1',
        recordId: 'r1',
        domainType: 'tasks',
        expectedRevision: 'v2',
        currentRevision: 'v2',
        completeness: 'complete',
        authorized: true,
        requiresManualDecision: false,
      },
      {
        conflictId: 'c2',
        recordId: 'r1',
        domainType: 'tasks',
        expectedRevision: 'v2',
        currentRevision: 'v2',
        completeness: 'complete',
        authorized: true,
        requiresManualDecision: false,
      },
      {
        conflictId: 'c3',
        recordId: 'r3',
        domainType: 'tasks',
        expectedRevision: 'v2',
        currentRevision: 'v3',
        completeness: 'complete',
        authorized: true,
        requiresManualDecision: false,
      },
      {
        conflictId: 'c4',
        recordId: 'r4',
        domainType: 'financial-ledger',
        expectedRevision: 'v1',
        currentRevision: 'v1',
        completeness: 'complete',
        authorized: true,
        requiresManualDecision: false,
      },
      {
        conflictId: 'c5',
        recordId: 'r5',
        domainType: 'tasks',
        expectedRevision: 'v1',
        currentRevision: 'v1',
        completeness: 'complete',
        authorized: true,
        requiresManualDecision: true,
      },
    ]);
    expect(plan.executionSemantics).toBe('per_conflict_atomic');
    expect(plan.eligibleCount).toBe(1);
    expect(plan.blockedCount).toBe(3);
    expect(plan.manualReviewCount).toBe(1);
  });
});
