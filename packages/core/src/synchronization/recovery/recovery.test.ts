import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CrashInjector,
  CrashRecoveryEngine,
  DEFAULT_JOURNAL_RETENTION_POLICY,
  RecoveryLifecycleMachine,
  SimulatedCrashError,
  buildRecoveryPlan,
  classifyInterruptedOperation,
  evaluateDegradedModePolicy,
  isJournalEntryEligibleForPruning,
  isRecoveryPlanCurrent,
  redactSafeMetadata,
  validateCheckpointForRecovery,
  type ExecutionJournalEntry,
  type OperationRecoveryEvidence,
} from '../../index.js';

const SCOPE = {
  accountId: '00000000-0000-4000-8000-000000000001',
  workspaceId: '00000000-0000-4000-8000-000000000002',
  projectId: '00000000-0000-4000-8000-000000000003',
  deviceId: '00000000-0000-4000-8000-000000000004',
};
const VALID_FP = 'a'.repeat(64);
const NOW = '2026-12-28T12:00:00.000Z';

function makeOpEvidence(
  overrides: Partial<OperationRecoveryEvidence> = {},
): OperationRecoveryEvidence {
  return {
    operationId: '00000000-0000-4000-8000-000000000010',
    fingerprint: VALID_FP,
    outboxStatus: 'pending',
    predecessorOperationId: null,
    predecessorAcknowledged: true,
    claimOwner: null,
    leaseExpired: false,
    fencingToken: 0,
    localReceipt: null,
    journalEntries: [],
    ...overrides,
  };
}

describe('Phase 15 Crash Recovery Core Engine', () => {
  it('enforces valid lifecycle transitions and distinguishes local vs cloud readiness', () => {
    const machine = new RecoveryLifecycleMachine();
    expect(machine.getState()).toBe('uninitialized');
    expect(() => machine.transition('operational')).toThrow(/Invalid recovery lifecycle/);

    machine.transition('detecting_interruption');
    machine.transition('acquiring_ownership');
    machine.transition('opening_storage');
    machine.transition('validating_schema');
    machine.transition('inspecting_journal');
    machine.transition('planning_recovery');
    machine.transition('reconciling_operations');
    machine.transition('validating_checkpoints');
    machine.transition('restoring_scheduler');
    machine.transition('verifying_invariants');
    machine.transition('degraded', { degradedReasons: ['network_unavailable'] });

    const degraded = machine.getReadiness();
    expect(degraded.localWritable).toBe(true);
    expect(degraded.cloudSyncReady).toBe(false);
    expect(evaluateDegradedModePolicy(['network_unavailable']).allowLocalWrites).toBe(true);
    expect(evaluateDegradedModePolicy(['read_only_diagnostic_mode']).allowLocalWrites).toBe(false);
  });

  it('classifies interrupted operations conservatively (REC-004–REC-007)', () => {
    // Missing receipt on in_flight MUST require reconciliation — never assume not_submitted.
    expect(
      classifyInterruptedOperation(makeOpEvidence({ outboxStatus: 'in_flight' })).classification,
    ).toBe('possibly_submitted');

    // Local receipt exists without committed outbox ack -> local_acknowledgement_pending.
    expect(
      classifyInterruptedOperation(
        makeOpEvidence({
          outboxStatus: 'outcome_unknown',
          localReceipt: {
            receiptId: 'rcpt-1',
            outcome: 'applied',
            fingerprintMatches: true,
            appliedToQueue: false,
          },
        }),
      ).classification,
    ).toBe('local_acknowledgement_pending');

    // Fingerprint mismatch -> integrity_inconsistent.
    expect(
      classifyInterruptedOperation(
        makeOpEvidence({
          outboxStatus: 'outcome_unknown',
          localReceipt: {
            receiptId: 'rcpt-1',
            outcome: 'applied',
            fingerprintMatches: false,
            appliedToQueue: false,
          },
        }),
      ).classification,
    ).toBe('integrity_inconsistent');

    // Expired claim with no submission journal evidence -> ownership_abandoned.
    expect(
      classifyInterruptedOperation(
        makeOpEvidence({
          outboxStatus: 'claimed',
          claimOwner: 'dead-tab',
          leaseExpired: true,
          fencingToken: 1,
        }),
      ).classification,
    ).toBe('ownership_abandoned');
  });

  it('validates checkpoints without permitting push receipts or silent regression (REC-014)', () => {
    const base = {
      workspaceId: SCOPE.workspaceId,
      projectId: SCOPE.projectId,
      deviceId: SCOPE.deviceId,
      streamId: 'default',
      cursorSequence: '10',
      lastAppliedInboxSequence: '10',
      lastReportedSequence: '10',
      status: 'active' as const,
      recoveryReason: null,
    };
    const expectation = {
      workspaceId: SCOPE.workspaceId,
      projectId: SCOPE.projectId,
      deviceId: SCOPE.deviceId,
      streamId: 'default',
      previousVerifiedSequence: '10',
    };

    expect(validateCheckpointForRecovery(base, expectation).valid).toBe(true);
    expect(
      validateCheckpointForRecovery(base, { ...expectation, sourceKind: 'push_receipt' }).valid,
    ).toBe(false);
    expect(
      validateCheckpointForRecovery(
        { ...base, cursorSequence: '5' },
        { ...expectation, previousVerifiedSequence: '10' },
      ).valid,
    ).toBe(false);
    expect(
      validateCheckpointForRecovery(
        { ...base, cursorSequence: '12', lastAppliedInboxSequence: '10' },
        expectation,
      ).valid,
    ).toBe(false);
  });

  it('redacts sensitive metadata keys and blocks pruning unresolved evidence (REC-024, REC-025)', () => {
    const redacted = redactSafeMetadata({
      accessToken: 'secret-jwt',
      authorization: 'Bearer xyz',
      payload: { private: 'data' },
      reason: 'timeout',
    });
    expect(redacted['accessToken']).toBe('[redacted]');
    expect(redacted['authorization']).toBe('[redacted]');
    expect(redacted['payload']).toBe('[redacted]');
    expect(redacted['reason']).toBe('timeout');

    const entry: ExecutionJournalEntry = {
      journalEntryId: 'j1',
      executionSessionId: 's1',
      executionGeneration: 1,
      workspaceId: SCOPE.workspaceId,
      projectId: SCOPE.projectId,
      deviceId: SCOPE.deviceId,
      operationId: 'op-unresolved',
      operationFingerprint: VALID_FP,
      eventType: 'outcome_unknown',
      durabilityClass: 'authoritative_durable',
      previousState: 'in_flight',
      nextState: 'outcome_unknown',
      executionOwner: 'w1',
      fencingToken: 1,
      correlationId: 'c1',
      eventSequence: 1,
      recordedAt: '2020-01-01T00:00:00.000Z',
      metadataVersion: 1,
      safeMetadata: {},
    };
    expect(
      isJournalEntryEligibleForPruning(entry, {
        nowMs: Date.parse(NOW),
        policy: DEFAULT_JOURNAL_RETENTION_POLICY,
        unresolvedOperationIds: new Set(['op-unresolved']),
        activeSessionIds: new Set(),
      }),
    ).toBe(false);
    expect(
      isJournalEntryEligibleForPruning(entry, {
        nowMs: Date.parse(NOW),
        policy: DEFAULT_JOURNAL_RETENTION_POLICY,
        unresolvedOperationIds: new Set(),
        activeSessionIds: new Set(),
      }),
    ).toBe(true);
  });

  it('invalidates stale recovery plans on workspace or generation switches (REC-020)', () => {
    const plan = buildRecoveryPlan({
      planId: 'p1',
      scope: SCOPE,
      generation: 2,
      createdAtIso: NOW,
      schemaCompatible: true,
      integrityOk: true,
      isAuthenticated: true,
      isOnline: true,
      classifiedOperations: [],
      checkpointValidation: null,
    });
    expect(isRecoveryPlanCurrent(plan, SCOPE, 2)).toBe(true);
    expect(isRecoveryPlanCurrent(plan, SCOPE, 3)).toBe(false);
    expect(isRecoveryPlanCurrent(plan, { ...SCOPE, workspaceId: 'other-ws' }, 2)).toBe(false);
  });

  it('halts writes cleanly on incompatible schema and never auto-resets (REC-017, REC-018)', async () => {
    const engine = new CrashRecoveryEngine();
    const res = await engine.runStartupRecovery({
      scope: SCOPE,
      databaseScope: SCOPE,
      executionSessionId: 'sess-1',
      recoverySessionId: 'rec-1',
      executionGeneration: 1,
      triggerReason: 'startup',
      schemaCompatible: false,
      sqliteIntegrityStatus: 'verified',
      sqliteIntegrityDetail: 'ok',
      isAuthenticated: true,
      isOnline: true,
      operations: [],
      checkpoint: null,
      nowIso: NOW,
    });
    expect(res.readiness.state).toBe('blocked');
    expect(res.readiness.localWritable).toBe(false);
    expect(res.plan.blockingReasons[0]?.code).toBe('SCHEMA_INCOMPATIBLE');
  });

  it('supports deterministic crash injection mid-recovery and clean idempotent restart (REC-008, REC-030)', async () => {
    const injector = new CrashInjector();
    injector.arm('during_recovery_step', 1);
    const engine1 = new CrashRecoveryEngine({ crashInjector: injector });

    await expect(
      engine1.runStartupRecovery({
        scope: SCOPE,
        databaseScope: SCOPE,
        executionSessionId: 'sess-1',
        recoverySessionId: 'rec-1',
        executionGeneration: 1,
        triggerReason: 'crash_restart',
        schemaCompatible: true,
        sqliteIntegrityStatus: 'verified',
        sqliteIntegrityDetail: 'ok',
        isAuthenticated: true,
        isOnline: true,
        operations: [makeOpEvidence({ outboxStatus: 'outcome_unknown' })],
        checkpoint: null,
        nowIso: NOW,
      }),
    ).rejects.toBeInstanceOf(SimulatedCrashError);

    const engine2 = new CrashRecoveryEngine({ crashInjector: injector });
    const recovered = await engine2.runStartupRecovery(
      {
        scope: SCOPE,
        databaseScope: SCOPE,
        executionSessionId: 'sess-2',
        recoverySessionId: 'rec-2',
        executionGeneration: 2,
        triggerReason: 'restart_after_recovery_crash',
        schemaCompatible: true,
        sqliteIntegrityStatus: 'verified',
        sqliteIntegrityDetail: 'ok',
        isAuthenticated: true,
        isOnline: true,
        operations: [makeOpEvidence({ outboxStatus: 'outcome_unknown' })],
        checkpoint: null,
        nowIso: NOW,
      },
      {
        reconcileRemoteReceipts: async (ids) => ({ resolvedCount: ids.length, unavailable: false }),
      },
    );
    expect(recovered.readiness.state).toBe('operational');
    expect(recovered.recoverySession.status).toBe('completed');
    expect(recovered.stages.find((s) => s.stage === 'receipts')?.status).toBe('verified');
  });

  it('property-based: recovery classification preserves immutable IDs and never marks unreceipted ack valid', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<OperationRecoveryEvidence['outboxStatus']>(
          'pending',
          'claimed',
          'in_flight',
          'acknowledged',
          'retry_waiting',
          'outcome_unknown',
          'conflict',
          'rejected',
          'dead_letter',
        ),
        fc.boolean(),
        fc.boolean(),
        (status, leaseExpired, hasMatchingReceipt) => {
          const opId = '00000000-0000-4000-8000-000000000099';
          const out = classifyInterruptedOperation(
            makeOpEvidence({
              operationId: opId,
              outboxStatus: status,
              claimOwner: leaseExpired ? 'owner-a' : null,
              leaseExpired,
              fencingToken: leaseExpired ? 1 : 0,
              localReceipt: hasMatchingReceipt
                ? {
                    receiptId: 'r-1',
                    outcome: 'applied',
                    fingerprintMatches: true,
                    appliedToQueue: status === 'acknowledged',
                  }
                : null,
            }),
          );
          expect(out.operationId).toBe(opId);
          expect(out.fingerprint).toBe(VALID_FP);
          if (status === 'acknowledged' && !hasMatchingReceipt) {
            expect(out.classification).toBe('integrity_inconsistent');
            expect(out.safeToSchedule).toBe(false);
          }
          if ((status === 'in_flight' || status === 'outcome_unknown') && !hasMatchingReceipt) {
            expect(out.requiresReceiptReconciliation).toBe(true);
            expect(out.safeToSchedule).toBe(false);
          }
        },
      ),
      { seed: 20261228, numRuns: 100 },
    );
  });
});
