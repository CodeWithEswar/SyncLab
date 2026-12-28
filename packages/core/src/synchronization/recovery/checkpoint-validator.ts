export interface CheckpointEvidence {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly streamId: string;
  readonly cursorSequence: string;
  readonly lastAppliedInboxSequence: string | null;
  readonly lastReportedSequence: string | null;
  readonly status: 'active' | 'recovery_required' | 'bootstrapping';
  readonly recoveryReason: string | null;
}

export interface CheckpointValidationExpectation {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly streamId: string;
  readonly previousVerifiedSequence: string | null;
  readonly sourceKind?: 'pull_change_log' | 'push_receipt';
}

export interface CheckpointValidationResult {
  readonly valid: boolean;
  readonly status: 'verified' | 'failed' | 'blocked';
  readonly reason: string;
  readonly safeResumeSequence: string | null;
}

const DECIMAL_SEQ = /^(?:0|[1-9][0-9]*)$/;

/**
 * Validates durable pull checkpoints against scope, stream identity, monotonicity,
 * and durable application evidence (`REC-014`). Never silently resets a checkpoint to `0`.
 */
export function validateCheckpointForRecovery(
  checkpoint: CheckpointEvidence,
  expectation: CheckpointValidationExpectation,
): CheckpointValidationResult {
  if (expectation.sourceKind === 'push_receipt') {
    return {
      valid: false,
      status: 'failed',
      reason: 'Push receipts must never advance a pull checkpoint (REC-014).',
      safeResumeSequence: null,
    };
  }

  if (
    checkpoint.workspaceId !== expectation.workspaceId ||
    checkpoint.projectId !== expectation.projectId ||
    checkpoint.deviceId !== expectation.deviceId
  ) {
    return {
      valid: false,
      status: 'failed',
      reason: 'Checkpoint tenant/device scope does not match the active recovery scope.',
      safeResumeSequence: null,
    };
  }

  if (checkpoint.streamId !== expectation.streamId) {
    return {
      valid: false,
      status: 'failed',
      reason: 'Checkpoint stream identity mismatch.',
      safeResumeSequence: null,
    };
  }

  if (!DECIMAL_SEQ.test(checkpoint.cursorSequence)) {
    return {
      valid: false,
      status: 'failed',
      reason: `Checkpoint cursor "${checkpoint.cursorSequence}" is not a valid non-negative decimal sequence.`,
      safeResumeSequence: null,
    };
  }

  const cursor = BigInt(checkpoint.cursorSequence);

  if (checkpoint.lastAppliedInboxSequence !== null) {
    if (!DECIMAL_SEQ.test(checkpoint.lastAppliedInboxSequence)) {
      return {
        valid: false,
        status: 'failed',
        reason: 'Last applied inbox sequence is malformed.',
        safeResumeSequence: null,
      };
    }
    const applied = BigInt(checkpoint.lastAppliedInboxSequence);
    if (cursor > applied) {
      return {
        valid: false,
        status: 'failed',
        reason: `Checkpoint cursor (${cursor}) exceeds durable applied inbox sequence (${applied}).`,
        safeResumeSequence: null,
      };
    }
  }

  if (expectation.previousVerifiedSequence !== null) {
    if (!DECIMAL_SEQ.test(expectation.previousVerifiedSequence)) {
      return {
        valid: false,
        status: 'failed',
        reason: 'Previous verified checkpoint sequence is malformed.',
        safeResumeSequence: null,
      };
    }
    const prev = BigInt(expectation.previousVerifiedSequence);
    if (cursor < prev) {
      return {
        valid: false,
        status: 'failed',
        reason: `Checkpoint regressed from ${prev} to ${cursor}; refusing silent reset.`,
        safeResumeSequence: null,
      };
    }
  }

  if (checkpoint.status === 'recovery_required') {
    return {
      valid: false,
      status: 'blocked',
      reason: checkpoint.recoveryReason ?? 'Checkpoint explicitly marked recovery_required.',
      safeResumeSequence: checkpoint.cursorSequence,
    };
  }

  return {
    valid: true,
    status: 'verified',
    reason: 'Checkpoint scope, monotonicity, and durable application evidence verified.',
    safeResumeSequence: checkpoint.cursorSequence,
  };
}
