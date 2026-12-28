import type { RecoveryScope } from '../journal/types.js';
import type { CheckpointValidationResult } from './checkpoint-validator.js';
import type { OperationRecoveryEvidence } from './interrupted-operation-reconciler.js';

export type DiagnosticStatus = 'verified' | 'failed' | 'not_checked' | 'unsupported' | 'blocked';

export interface InvariantCheckFinding {
  readonly checkId: string;
  readonly name: string;
  readonly scope: string;
  readonly status: DiagnosticStatus;
  readonly durationMs: number;
  readonly finding: string;
  readonly recommendedAction: string | null;
}

export interface RecoveryInvariantReport {
  readonly ok: boolean;
  readonly checkedAtIso: string;
  readonly findings: readonly InvariantCheckFinding[];
  readonly failedCount: number;
  readonly blockedCount: number;
}

export interface VerifyRecoveryInvariantsInput {
  readonly scope: RecoveryScope;
  readonly databaseScope: RecoveryScope;
  readonly operations: readonly OperationRecoveryEvidence[];
  readonly checkpointValidation: CheckpointValidationResult | null;
  readonly sqliteIntegrityStatus: DiagnosticStatus;
  readonly sqliteIntegrityDetail: string;
  readonly checkedAtIso: string;
}

const VALID_SHA256 = /^[a-f0-9]{64}$/;

/**
 * Targeted application-level recovery invariant checks (`REC-027`).
 * Explicitly reports `not_checked`, `unsupported`, and `blocked` rather than inventing a score.
 */
export function verifyRecoveryInvariants(
  input: VerifyRecoveryInvariantsInput,
): RecoveryInvariantReport {
  const findings: InvariantCheckFinding[] = [];

  const scopeMatches =
    input.scope.accountId === input.databaseScope.accountId &&
    input.scope.workspaceId === input.databaseScope.workspaceId &&
    input.scope.projectId === input.databaseScope.projectId &&
    input.scope.deviceId === input.databaseScope.deviceId;

  findings.push({
    checkId: 'inv-scope-isolation',
    name: 'Tenant & device scope isolation',
    scope: 'local_metadata',
    status: scopeMatches ? 'verified' : 'failed',
    durationMs: 0,
    finding: scopeMatches
      ? 'Database identity matches active account/workspace/project/device scope.'
      : 'Database identity mismatch detected against active recovery scope.',
    recommendedAction: scopeMatches
      ? null
      : 'Close handle immediately and re-resolve active scope.',
  });

  findings.push({
    checkId: 'inv-sqlite-integrity',
    name: 'SQLite structural & foreign-key integrity',
    scope: 'sqlite_database',
    status: input.sqliteIntegrityStatus,
    durationMs: 0,
    finding: input.sqliteIntegrityDetail,
    recommendedAction:
      input.sqliteIntegrityStatus === 'failed'
        ? 'Halt writes, preserve diagnostic export, and require explicit approval before destructive action.'
        : null,
  });

  const malformedFp = input.operations.filter((op) => !VALID_SHA256.test(op.fingerprint));
  findings.push({
    checkId: 'inv-fingerprints',
    name: 'Immutable operation fingerprints',
    scope: `${input.operations.length} outbox operation(s)`,
    status: malformedFp.length === 0 ? 'verified' : 'failed',
    durationMs: 0,
    finding:
      malformedFp.length === 0
        ? 'All inspected outbox operations carry valid 64-char SHA-256 hex fingerprints.'
        : `${malformedFp.length} operation(s) have invalid fingerprints.`,
    recommendedAction:
      malformedFp.length === 0
        ? null
        : 'Quarantine affected operations and run diagnostics export.',
  });

  const ackWithoutReceipt = input.operations.filter(
    (op) => op.outboxStatus === 'acknowledged' && !op.localReceipt,
  );
  findings.push({
    checkId: 'inv-ack-receipt-link',
    name: 'Acknowledged operations backed by receipts',
    scope: `${input.operations.length} outbox operation(s)`,
    status: ackWithoutReceipt.length === 0 ? 'verified' : 'failed',
    durationMs: 0,
    finding:
      ackWithoutReceipt.length === 0
        ? 'Every acknowledged operation links to durable receipt evidence.'
        : `${ackWithoutReceipt.length} acknowledged operation(s) lack durable receipt evidence.`,
    recommendedAction:
      ackWithoutReceipt.length === 0
        ? null
        : 'Query authorized server receipts before declaring synchronization complete.',
  });

  const badFence = input.operations.filter((op) => op.claimOwner !== null && op.fencingToken < 1);
  findings.push({
    checkId: 'inv-lease-fencing',
    name: 'Queue ownership fencing metadata',
    scope: `${input.operations.length} outbox operation(s)`,
    status: badFence.length === 0 ? 'verified' : 'failed',
    durationMs: 0,
    finding:
      badFence.length === 0
        ? 'All claimed operations carry monotonic positive fencing tokens.'
        : `${badFence.length} claimed operation(s) are missing valid fencing tokens.`,
    recommendedAction:
      badFence.length === 0 ? null : 'Run abandoned lease recovery to issue a monotonic token.',
  });

  if (input.checkpointValidation) {
    findings.push({
      checkId: 'inv-checkpoint-consistency',
      name: 'Pull checkpoint monotonicity & application',
      scope: 'local_sync_checkpoints',
      status: input.checkpointValidation.status,
      durationMs: 0,
      finding: input.checkpointValidation.reason,
      recommendedAction: input.checkpointValidation.valid
        ? null
        : 'Pause pull stream and recover from last verified checkpoint without resetting to 0.',
    });
  } else {
    findings.push({
      checkId: 'inv-checkpoint-consistency',
      name: 'Pull checkpoint monotonicity & application',
      scope: 'local_sync_checkpoints',
      status: 'not_checked',
      durationMs: 0,
      finding: 'No pull checkpoint record exists yet for this device stream.',
      recommendedAction: null,
    });
  }

  const failedCount = findings.filter((f) => f.status === 'failed').length;
  const blockedCount = findings.filter((f) => f.status === 'blocked').length;

  return {
    ok: failedCount === 0 && blockedCount === 0,
    checkedAtIso: input.checkedAtIso,
    findings,
    failedCount,
    blockedCount,
  };
}
