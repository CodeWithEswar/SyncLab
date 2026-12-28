import type {
  ComparisonMode,
  InvariantEvaluationResult,
  MerkleManifest,
  MerkleTree,
} from '@synclab/algorithms';

export type VerificationLifecycleState =
  | 'queued'
  | 'capturing'
  | 'comparing'
  | 'classifying'
  | 'planning'
  | 'reconciling'
  | 'reverifying'
  | 'completed'
  | 'cancelled'
  | 'failed'
  | 'inconclusive';

export type VerificationStatus =
  | 'equivalent'
  | 'expected_lag'
  | 'pending_local_changes'
  | 'divergent'
  | 'incompatible'
  | 'integrity_violation'
  | 'inconclusive'
  | 'unavailable'
  | 'stale';

export type QuiescenceStatus =
  | 'quiescent'
  | 'actively_synchronizing'
  | 'waiting_for_network'
  | 'waiting_for_authentication'
  | 'waiting_for_retry'
  | 'waiting_for_dependency'
  | 'waiting_for_conflict_resolution'
  | 'unknown';

export type DivergenceClass =
  | 'expected_replication_lag'
  | 'pending_local_mutations'
  | 'pending_remote_application'
  | 'unresolved_conflict'
  | 'unknown_operation_outcome'
  | 'missing_record'
  | 'unexpected_record'
  | 'payload_mismatch'
  | 'revision_mismatch'
  | 'tombstone_mismatch'
  | 'crdt_state_mismatch'
  | 'causal_metadata_mismatch'
  | 'schema_incompatibility'
  | 'protocol_incompatibility'
  | 'checkpoint_inconsistency'
  | 'record_incarnation_mismatch'
  | 'integrity_violation'
  | 'inconclusive';

export type ReconciliationActionKind =
  | 'wait_for_pending_operations'
  | 'resume_incremental_pull'
  | 'resume_pending_push'
  | 'reconcile_operation_receipts'
  | 'resolve_conflict'
  | 'apply_compatible_crdt_merge'
  | 'bootstrap_authoritative_snapshot'
  | 'request_full_resynchronization'
  | 'refresh_authentication'
  | 'upgrade_protocol'
  | 'investigate_integrity_violation'
  | 'manual_review_required';

export interface StateManifestV1 {
  readonly manifestId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly replicaId: string;
  readonly comparisonMode: ComparisonMode;
  readonly schemaVersion: number;
  readonly stateFormatVersion: number;
  readonly hashFormatVersion: number;
  readonly treeFormatVersion: number;
  readonly capturedCheckpoint: string;
  readonly capturedGeneration: number;
  readonly recordCount: number;
  readonly tombstoneCount: number;
  readonly rootFingerprint: string;
  readonly capturedAt: string;
  readonly merkleManifest: MerkleManifest;
}

export interface QuiescenceEvidence {
  readonly pendingOutgoingCount: number;
  readonly inFlightCount: number;
  readonly outcomeUnknownCount: number;
  readonly retryWaitingCount: number;
  readonly dependencyBlockedCount: number;
  readonly unresolvedConflictCount: number;
  readonly stagedInboxCount: number;
  readonly activeLocalMutation: boolean;
  readonly networkAvailable: boolean;
  readonly authenticated: boolean;
}

export interface QuiescenceResult {
  readonly status: QuiescenceStatus;
  readonly safeForConvergenceClaim: boolean;
  readonly explanation: string;
}

export interface ConsistencyFinding {
  readonly findingId: string;
  readonly classification: DivergenceClass;
  readonly severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  readonly collectionId: string | null;
  readonly recordId: string | null;
  readonly explanation: string;
  readonly recommendedAction: ReconciliationActionKind;
  readonly safeToAutoReconcile: boolean;
}

export interface ReconciliationAction {
  readonly actionId: string;
  readonly kind: ReconciliationActionKind;
  readonly requiredPermission: string;
  readonly reason: string;
  readonly preconditions: readonly string[];
  readonly expectedOutcome: string;
  readonly potentialImpact: string;
  readonly safeAutoExecutable: boolean;
  readonly targetService: string;
}

export interface ReconciliationPlan {
  readonly planId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly basedOnVerificationId: string;
  readonly createdAt: string;
  readonly requiresManualReview: boolean;
  readonly actions: readonly ReconciliationAction[];
}

export interface ConvergenceGuaranteeBreakdown {
  readonly replicatedStateEquivalent: boolean | 'unknown';
  readonly userVisibleStateEquivalent: boolean | 'unknown';
  readonly syncCompleteAtBoundary: boolean | 'unknown';
  readonly domainInvariantsSatisfied: boolean | 'unknown';
}

export interface VerificationResult {
  readonly verificationId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly lifecycle: VerificationLifecycleState;
  readonly status: VerificationStatus;
  readonly comparisonMode: ComparisonMode;
  readonly comparisonBoundary: string | null;
  readonly stateFormatVersion: number;
  readonly quiescence: QuiescenceResult;
  readonly guarantees: ConvergenceGuaranteeBreakdown;
  readonly startedAt: string;
  readonly completedAt: string | null;
  readonly findings: readonly ConsistencyFinding[];
  readonly invariantResults: readonly InvariantEvaluationResult[];
  readonly visitedNodes: number;
  readonly excludedBranches: number;
  readonly comparedRecords: number;
  readonly stale: boolean;
  readonly summary: string;
}

export interface ReplicaSnapshotInput {
  readonly manifest: StateManifestV1;
  readonly tree: MerkleTree;
  readonly checkpointSequenceNumeric?: bigint | null;
  readonly quiescenceEvidence?: QuiescenceEvidence;
}
