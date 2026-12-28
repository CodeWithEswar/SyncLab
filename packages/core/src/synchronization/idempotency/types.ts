export const CURRENT_FINGERPRINT_VERSION = 'jcs-sha256-v1' as const;

export type FingerprintVersion = typeof CURRENT_FINGERPRINT_VERSION;

export const SUPPORTED_FINGERPRINT_VERSIONS: readonly FingerprintVersion[] = [
  CURRENT_FINGERPRINT_VERSION,
];

export type DuplicateClassification =
  | 'new_operation'
  | 'duplicate_applied'
  | 'duplicate_terminal_outcome'
  | 'identity_mismatch'
  | 'concurrent_processing'
  | 'unknown_outcome'
  | 'receipt_unavailable'
  | 'retention_boundary_exceeded'
  | 'unauthorized';

export interface StoredReceiptSummary {
  readonly receiptId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly operationId: string;
  readonly operationFingerprint: string;
  readonly fingerprintVersion: FingerprintVersion;
  readonly outcome: 'applied' | 'conflict' | 'rejected';
  readonly resultingRevision: string | null;
  readonly changeLogSequence: string | null;
  readonly committedAt: string;
  readonly expiresAt: string;
  readonly replayCount: number;
  readonly archivedAsTombstone: boolean;
}

export type IdempotencyDecision =
  | {
      readonly type: 'execute';
      readonly classification: 'new_operation';
      readonly fingerprint: string;
      readonly fingerprintVersion: FingerprintVersion;
    }
  | {
      readonly type: 'replay';
      readonly classification: 'duplicate_applied' | 'duplicate_terminal_outcome';
      readonly receipt: StoredReceiptSummary;
    }
  | {
      readonly type: 'identity_mismatch';
      readonly classification: 'identity_mismatch';
      readonly existingReceiptId: string;
      readonly fingerprintVersion: FingerprintVersion;
    }
  | {
      readonly type: 'recovery_required';
      readonly classification: 'retention_boundary_exceeded';
      readonly reason: string;
    }
  | {
      readonly type: 'temporarily_unavailable';
      readonly classification: 'concurrent_processing' | 'receipt_unavailable';
      readonly reason: string;
    };

export interface RetentionPolicy {
  readonly fullReceiptDays: number;
  readonly preserveIdentityTombstones: boolean;
  readonly maxBatchSize: number;
  readonly autoCleanupEnabled: boolean;
}

export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  fullReceiptDays: 90,
  preserveIdentityTombstones: true,
  maxBatchSize: 500,
  autoCleanupEnabled: false,
};

export interface RetentionDryRunReport {
  readonly evaluatedAt: string;
  readonly policy: RetentionPolicy;
  readonly totalReceipts: number;
  readonly eligibleForArchival: number;
  readonly blockedByPendingOrUnknown: number;
  readonly activeWithinWindow: number;
  readonly tombstonesToCreate: number;
  readonly dryRunOnly: true;
}

export interface ReceiptIntegrityFinding {
  readonly severity: 'error' | 'warning';
  readonly code:
    | 'MISSING_CHANGE_LOG_ENTRY'
    | 'DUPLICATE_CHANGE_LOG_ENTRY'
    | 'FINGERPRINT_MISMATCH'
    | 'CROSS_TENANT_REFERENCE'
    | 'INVALID_FINGERPRINT_VERSION'
    | 'EXPIRED_WITHOUT_TOMBSTONE';
  readonly operationId: string;
  readonly message: string;
}

export interface ReceiptIntegrityReport {
  readonly ok: boolean;
  readonly checkedAt: string;
  readonly receiptsChecked: number;
  readonly findings: readonly ReceiptIntegrityFinding[];
}

export interface IdempotencyMetricsSnapshot {
  readonly submittedAttempts: number;
  readonly newlyApplied: number;
  readonly replayedReceipts: number;
  readonly identityMismatches: number;
  readonly unknownOutcomes: number;
  readonly receiptLookups: number;
  readonly integrityFindingsCount: number;
}
