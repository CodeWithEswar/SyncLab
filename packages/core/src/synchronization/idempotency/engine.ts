import {
  DEFAULT_PROTOCOL_LIMITS,
  computeOperationFingerprint,
  type OperationEnvelopeV1,
} from '@synclab/protocol';
import {
  CURRENT_FINGERPRINT_VERSION,
  DEFAULT_RETENTION_POLICY,
  SUPPORTED_FINGERPRINT_VERSIONS,
  type FingerprintVersion,
  type IdempotencyDecision,
  type ReceiptIntegrityFinding,
  type ReceiptIntegrityReport,
  type RetentionDryRunReport,
  type RetentionPolicy,
  type StoredReceiptSummary,
} from './types.js';

export function isSupportedFingerprintVersion(version: string): version is FingerprintVersion {
  return (SUPPORTED_FINGERPRINT_VERSIONS as readonly string[]).includes(version);
}

/**
 * Only deterministic terminal outcomes may be frozen as durable replayable receipts (`IDEM-017`).
 * Transient transport, auth, rate-limit, and dependency-blocked outcomes MUST NOT be cached permanently.
 */
export function shouldPersistReceiptOutcome(
  status: 'applied' | 'conflict' | 'rejected' | 'retryable' | 'dependency_blocked' | 'unknown',
): status is 'applied' | 'conflict' | 'rejected' {
  return status === 'applied' || status === 'conflict' || status === 'rejected';
}

/**
 * Recomputes the authoritative SHA-256 fingerprint using `@synclab/protocol`'s RFC 8785-style
 * canonical JSON serializer. Never trusts a client-supplied fingerprint (`IDEM-018`, `IDEM-019`).
 */
export async function computeVersionedOperationFingerprint(envelope: OperationEnvelopeV1): Promise<{
  readonly fingerprint: string;
  readonly fingerprintVersion: FingerprintVersion;
}> {
  const fingerprint = await computeOperationFingerprint(envelope, DEFAULT_PROTOCOL_LIMITS);
  return { fingerprint, fingerprintVersion: CURRENT_FINGERPRINT_VERSION };
}

/**
 * Pure, deterministic idempotency classifier (`IDEM-009`, `IDEM-015`, `IDEM-021`).
 * Caller MUST execute the resulting `execute` decision inside a DB-constrained transaction
 * (`UNIQUE (workspace_id, project_id, operation_id)`) — never rely on this alone across workers.
 */
export function classifyIdempotencyAttempt(params: {
  readonly computedFingerprint: string;
  readonly fingerprintVersion: FingerprintVersion;
  readonly existingReceipt: StoredReceiptSummary | null;
  readonly hasArchivedTombstone: boolean;
  readonly tombstoneFingerprint: string | null;
  readonly minAcceptedTimestampMs?: number;
  readonly operationCreatedAtMs?: number;
}): IdempotencyDecision {
  const {
    computedFingerprint,
    fingerprintVersion,
    existingReceipt,
    hasArchivedTombstone,
    tombstoneFingerprint,
    minAcceptedTimestampMs,
    operationCreatedAtMs,
  } = params;

  if (existingReceipt) {
    if (!isSupportedFingerprintVersion(existingReceipt.fingerprintVersion)) {
      return {
        type: 'recovery_required',
        classification: 'retention_boundary_exceeded',
        reason: `Unsupported persisted fingerprint version "${existingReceipt.fingerprintVersion}".`,
      };
    }
    if (existingReceipt.operationFingerprint !== computedFingerprint) {
      return {
        type: 'identity_mismatch',
        classification: 'identity_mismatch',
        existingReceiptId: existingReceipt.receiptId,
        fingerprintVersion,
      };
    }
    return {
      type: 'replay',
      classification:
        existingReceipt.outcome === 'applied' ? 'duplicate_applied' : 'duplicate_terminal_outcome',
      receipt: existingReceipt,
    };
  }

  // Expired full receipt replaced by compact identity tombstone — NEVER silently re-execute (`IDEM-021`).
  if (hasArchivedTombstone) {
    if (tombstoneFingerprint && tombstoneFingerprint !== computedFingerprint) {
      return {
        type: 'recovery_required',
        classification: 'retention_boundary_exceeded',
        reason: 'Operation ID matches an archived tombstone with a different fingerprint.',
      };
    }
    return {
      type: 'recovery_required',
      classification: 'retention_boundary_exceeded',
      reason:
        'Full receipt was archived to a compact identity tombstone; unsafe re-execution blocked.',
    };
  }

  if (
    minAcceptedTimestampMs !== undefined &&
    operationCreatedAtMs !== undefined &&
    operationCreatedAtMs < minAcceptedTimestampMs
  ) {
    return {
      type: 'recovery_required',
      classification: 'retention_boundary_exceeded',
      reason: 'Operation predates the active replay retention boundary.',
    };
  }

  return {
    type: 'execute',
    classification: 'new_operation',
    fingerprint: computedFingerprint,
    fingerprintVersion,
  };
}

/**
 * Evaluates retention eligibility safely in dry-run mode (`IDEM-020`–`IDEM-022`).
 * Never deletes production receipts directly.
 */
export function buildRetentionDryRunReport(
  receipts: readonly StoredReceiptSummary[],
  protectedOperationIds: ReadonlySet<string>,
  nowIso: string,
  policy: RetentionPolicy = DEFAULT_RETENTION_POLICY,
): RetentionDryRunReport {
  const nowMs = Date.parse(nowIso);
  let eligibleForArchival = 0;
  let blockedByPendingOrUnknown = 0;
  let activeWithinWindow = 0;

  for (const r of receipts) {
    if (r.archivedAsTombstone) continue;
    const expiresMs = Date.parse(r.expiresAt);
    if (!Number.isFinite(expiresMs) || expiresMs > nowMs) {
      activeWithinWindow += 1;
      continue;
    }
    if (protectedOperationIds.has(r.operationId)) {
      blockedByPendingOrUnknown += 1;
      continue;
    }
    eligibleForArchival += 1;
  }

  const capped = Math.min(eligibleForArchival, policy.maxBatchSize);
  return {
    evaluatedAt: nowIso,
    policy,
    totalReceipts: receipts.length,
    eligibleForArchival: capped,
    blockedByPendingOrUnknown,
    activeWithinWindow,
    tombstonesToCreate: policy.preserveIdentityTombstones ? capped : 0,
    dryRunOnly: true,
  };
}

/**
 * Read-only integrity audit comparing authoritative receipts against change-log entries.
 * Never mutates historical data (`IDEM-026`, `IDEM-028`).
 */
export function verifyReceiptIntegrity(params: {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly receipts: readonly StoredReceiptSummary[];
  readonly changeLogEntries: readonly {
    readonly workspaceId: string;
    readonly projectId: string;
    readonly sequence: string;
    readonly operationId: string | null;
    readonly operationFingerprint: string | null;
  }[];
  readonly nowIso: string;
}): ReceiptIntegrityReport {
  const findings: ReceiptIntegrityFinding[] = [];
  const logByOp = new Map<
    string,
    {
      workspaceId: string;
      projectId: string;
      sequence: string;
      operationFingerprint: string | null;
    }[]
  >();

  for (const entry of params.changeLogEntries) {
    if (entry.workspaceId !== params.workspaceId || entry.projectId !== params.projectId) {
      findings.push({
        severity: 'error',
        code: 'CROSS_TENANT_REFERENCE',
        operationId: entry.operationId ?? 'unknown',
        message: `Change-log entry #${entry.sequence} belongs to a different tenant/project scope.`,
      });
      continue;
    }
    if (!entry.operationId) continue;
    const list = logByOp.get(entry.operationId) ?? [];
    list.push(entry);
    logByOp.set(entry.operationId, list);
  }

  const nowMs = Date.parse(params.nowIso);
  for (const receipt of params.receipts) {
    if (receipt.workspaceId !== params.workspaceId || receipt.projectId !== params.projectId) {
      findings.push({
        severity: 'error',
        code: 'CROSS_TENANT_REFERENCE',
        operationId: receipt.operationId,
        message: `Receipt ${receipt.receiptId} violates active tenant/project scope.`,
      });
      continue;
    }

    if (!isSupportedFingerprintVersion(receipt.fingerprintVersion)) {
      findings.push({
        severity: 'error',
        code: 'INVALID_FINGERPRINT_VERSION',
        operationId: receipt.operationId,
        message: `Receipt ${receipt.receiptId} uses unknown fingerprint version "${receipt.fingerprintVersion}".`,
      });
    }

    if (receipt.outcome === 'applied') {
      const matches = logByOp.get(receipt.operationId) ?? [];
      if (matches.length === 0) {
        findings.push({
          severity: 'error',
          code: 'MISSING_CHANGE_LOG_ENTRY',
          operationId: receipt.operationId,
          message: `Applied receipt ${receipt.receiptId} has no matching change_log entry.`,
        });
      } else if (matches.length > 1) {
        findings.push({
          severity: 'error',
          code: 'DUPLICATE_CHANGE_LOG_ENTRY',
          operationId: receipt.operationId,
          message: `Operation ${receipt.operationId} produced ${matches.length} change_log entries.`,
        });
      } else if (
        matches[0]?.operationFingerprint &&
        matches[0].operationFingerprint !== receipt.operationFingerprint
      ) {
        findings.push({
          severity: 'error',
          code: 'FINGERPRINT_MISMATCH',
          operationId: receipt.operationId,
          message: `Change-log fingerprint does not match receipt ${receipt.receiptId}.`,
        });
      }
    }

    const expMs = Date.parse(receipt.expiresAt);
    if (Number.isFinite(expMs) && expMs <= nowMs && !receipt.archivedAsTombstone) {
      findings.push({
        severity: 'warning',
        code: 'EXPIRED_WITHOUT_TOMBSTONE',
        operationId: receipt.operationId,
        message: `Receipt ${receipt.receiptId} is past expiration (${receipt.expiresAt}) without an archived identity tombstone.`,
      });
    }
  }

  return {
    ok: !findings.some((f) => f.severity === 'error'),
    checkedAt: params.nowIso,
    receiptsChecked: params.receipts.length,
    findings,
  };
}
