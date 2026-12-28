import type { DomainCausalRelationship, SerializedCausalClockV1 } from '@synclab/algorithms';
import type { ThreeWayDiffResult } from '@synclab/algorithms';

export const CONFLICT_DETECTOR_VERSION = 'conflict-v1';

export type ConflictClassification =
  | 'concurrent_update_update'
  | 'concurrent_update_delete'
  | 'concurrent_delete_update'
  | 'concurrent_delete_delete'
  | 'create_identity_collision'
  | 'stale_revision'
  | 'missing_base_version'
  | 'overlapping_field_changes'
  | 'non_overlapping_field_changes'
  | 'structural_field_conflict'
  | 'schema_version_conflict'
  | 'schema_validation_conflict'
  | 'unique_constraint_conflict'
  | 'referential_constraint_conflict'
  | 'domain_constraint_conflict'
  | 'dependency_conflict'
  | 'incompatible_causal_domain'
  | 'incomplete_causal_metadata';

export type ConflictLifecycleState =
  | 'detected'
  | 'open'
  | 'awaiting_evidence'
  | 'blocked'
  | 'ready_for_resolution'
  | 'superseded'
  | 'resolved';

export type ConflictRetryDisposition =
  | 'requires_resolution'
  | 'awaiting_evidence'
  | 'dependency_blocked'
  | 'permanent_rejection'
  | 'retryable_infrastructure_failure';

export type EvidenceCompleteness = 'complete' | 'missing_base' | 'missing_causality' | 'partial';

export type MutationKind = 'create' | 'update' | 'delete';

export interface ConflictVersionSnapshot {
  readonly operationId: string | null;
  readonly fingerprint: string | null;
  readonly mutationType: MutationKind;
  readonly revision: string | null;
  readonly schemaVersion: number;
  readonly deletedAt: string | null;
  readonly payload: Readonly<Record<string, unknown>> | null;
  readonly causalContext: SerializedCausalClockV1 | null;
}

export interface ConflictEvidence {
  readonly classificationVersion: string;
  readonly detectorVersion: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly causalDomainId: string;
  readonly causalRelationship: DomainCausalRelationship;
  readonly baseRevision: string | null;
  readonly authoritativeRevision: string | null;
  readonly localOperationId: string;
  readonly remoteOperationId: string | null;
  readonly localFingerprint: string;
  readonly remoteFingerprint: string | null;
  readonly changedFieldPaths: readonly string[];
  readonly overlappingFieldPaths: readonly string[];
  readonly contributingReasons: readonly ConflictClassification[];
  readonly evidenceCompleteness: EvidenceCompleteness;
  readonly retryDisposition: ConflictRetryDisposition;
  readonly diff: ThreeWayDiffResult | null;
  readonly conflictFingerprint: string;
  readonly explanation: string;
}

export type DetectionResult =
  | {
      readonly kind: 'no-conflict';
      readonly reason: string;
      readonly duplicateOperation: boolean;
    }
  | {
      readonly kind: 'conflict';
      readonly classification: ConflictClassification;
      readonly evidence: ConflictEvidence;
    }
  | {
      readonly kind: 'merge-candidate';
      readonly classification: 'non_overlapping_field_changes';
      readonly evidence: ConflictEvidence;
      readonly requiresValidation: true;
    }
  | {
      readonly kind: 'insufficient-evidence';
      readonly classification:
        'missing_base_version' | 'incomplete_causal_metadata' | 'incompatible_causal_domain';
      readonly evidence: ConflictEvidence;
    }
  | {
      readonly kind: 'invalid-input';
      readonly code: string;
      readonly message: string;
    };

export const CONFLICT_LIFECYCLE_TRANSITIONS: Readonly<
  Record<ConflictLifecycleState, readonly ConflictLifecycleState[]>
> = {
  detected: ['open', 'awaiting_evidence', 'blocked', 'ready_for_resolution', 'superseded'],
  open: ['awaiting_evidence', 'blocked', 'ready_for_resolution', 'superseded'],
  awaiting_evidence: ['open', 'blocked', 'ready_for_resolution', 'superseded'],
  blocked: ['open', 'awaiting_evidence', 'ready_for_resolution', 'superseded'],
  ready_for_resolution: ['superseded', 'resolved'],
  superseded: [],
  resolved: [],
};

export function canTransitionConflictLifecycle(
  from: ConflictLifecycleState,
  to: ConflictLifecycleState,
  options?: { readonly hasVerifiedResolution?: boolean },
): boolean {
  if (from === to) return true;
  if (to === 'resolved' && !options?.hasVerifiedResolution) {
    // Phase 17 forbids marking a conflict resolved without verified Phase 18 resolution output.
    return false;
  }
  return CONFLICT_LIFECYCLE_TRANSITIONS[from].includes(to);
}

const ASYMMETRIC_CLASSIFICATIONS: ReadonlySet<ConflictClassification> = new Set([
  'concurrent_update_delete',
  'concurrent_delete_update',
]);

/**
 * Deterministic deduplication key independent of volatile timestamps (`CON-011`).
 * Preserves directional role order for asymmetric update/delete and delete/update cases;
 * canonicalizes unordered operation IDs for symmetric cases.
 */
export function buildConflictDeduplicationKey(input: {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly recordId: string;
  readonly classification: ConflictClassification;
  readonly localOperationId: string;
  readonly remoteOperationId: string | null;
  readonly authoritativeRevision: string | null;
}): string {
  const ops = ASYMMETRIC_CLASSIFICATIONS.has(input.classification)
    ? `${input.localOperationId}>${input.remoteOperationId ?? 'none'}`
    : [input.localOperationId, input.remoteOperationId ?? 'none'].sort().join('|');
  return [
    CONFLICT_DETECTOR_VERSION,
    input.workspaceId,
    input.projectId,
    input.recordId,
    input.classification,
    input.authoritativeRevision ?? '0',
    ops,
  ].join(':');
}
