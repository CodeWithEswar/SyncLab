import { computeThreeWayDiff } from '@synclab/algorithms';
import { CausalityEngine } from '../causality/causality-engine.js';
import {
  CONFLICT_DETECTOR_VERSION,
  buildConflictDeduplicationKey,
  type ConflictClassification,
  type ConflictEvidence,
  type ConflictRetryDisposition,
  type ConflictVersionSnapshot,
  type DetectionResult,
  type EvidenceCompleteness,
} from './types.js';

export interface DomainConstraintViolation {
  readonly code: string;
  readonly classification:
    'domain_constraint_conflict' | 'unique_constraint_conflict' | 'referential_constraint_conflict';
  readonly message: string;
}

export type DomainConstraintEvaluator = (ctx: {
  readonly base: Readonly<Record<string, unknown>> | null;
  readonly local: Readonly<Record<string, unknown>> | null;
  readonly remote: Readonly<Record<string, unknown>> | null;
}) => DomainConstraintViolation | null;

export interface ConflictDetectionInput {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly causalDomainId: string;
  readonly baseRevision: string | null;
  readonly basePayload: Readonly<Record<string, unknown>> | null;
  readonly local: ConflictVersionSnapshot & {
    readonly operationId: string;
    readonly fingerprint: string;
  };
  readonly remote: ConflictVersionSnapshot | null;
  readonly domainConstraintEvaluator?: DomainConstraintEvaluator;
}

/**
 * Pure, deterministic conflict detection engine (`CON-001`–`CON-030`).
 * Integrates Phase 16 `CausalityEngine` and Phase 17 `computeThreeWayDiff`.
 * Detection only — NEVER performs automatic resolution or overwrites user data (`CON-002`).
 */
export class ConflictDetectionEngine {
  private readonly causality = new CausalityEngine();

  public detect(input: ConflictDetectionInput): DetectionResult {
    if (!input.recordId || !input.local.operationId || !input.local.fingerprint) {
      return {
        kind: 'invalid-input',
        code: 'MISSING_IDENTITY',
        message: 'recordId, local.operationId, and local.fingerprint are required.',
      };
    }

    // No existing authoritative remote record.
    if (!input.remote) {
      return {
        kind: 'no-conflict',
        reason: 'No competing authoritative remote version exists for this record.',
        duplicateOperation: false,
      };
    }

    // Same operation delivered twice -> duplicate-safe no-op, NOT a conflict (CON-007).
    if (input.remote.operationId !== null && input.remote.operationId === input.local.operationId) {
      return {
        kind: 'no-conflict',
        reason: 'Duplicate delivery of the same immutable operation identity.',
        duplicateOperation: true,
      };
    }

    const buildEvidence = (
      classification: ConflictClassification,
      extras: {
        readonly causalRelationship: ConflictEvidence['causalRelationship'];
        readonly changedFieldPaths?: readonly string[];
        readonly overlappingFieldPaths?: readonly string[];
        readonly contributingReasons?: readonly ConflictClassification[];
        readonly evidenceCompleteness: EvidenceCompleteness;
        readonly retryDisposition: ConflictRetryDisposition;
        readonly diff?: ConflictEvidence['diff'];
        readonly explanation: string;
      },
    ): ConflictEvidence => {
      const reasons = Array.from(new Set([classification, ...(extras.contributingReasons ?? [])]));
      return {
        classificationVersion: CONFLICT_DETECTOR_VERSION,
        detectorVersion: CONFLICT_DETECTOR_VERSION,
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        collectionId: input.collectionId,
        recordId: input.recordId,
        causalDomainId: input.causalDomainId,
        causalRelationship: extras.causalRelationship,
        baseRevision: input.baseRevision,
        authoritativeRevision: input.remote?.revision ?? null,
        localOperationId: input.local.operationId,
        remoteOperationId: input.remote?.operationId ?? null,
        localFingerprint: input.local.fingerprint,
        remoteFingerprint: input.remote?.fingerprint ?? null,
        changedFieldPaths: extras.changedFieldPaths ?? [],
        overlappingFieldPaths: extras.overlappingFieldPaths ?? [],
        contributingReasons: reasons,
        evidenceCompleteness: extras.evidenceCompleteness,
        retryDisposition: extras.retryDisposition,
        diff: extras.diff ?? null,
        conflictFingerprint: buildConflictDeduplicationKey({
          workspaceId: input.workspaceId,
          projectId: input.projectId,
          recordId: input.recordId,
          classification,
          localOperationId: input.local.operationId,
          remoteOperationId: input.remote?.operationId ?? null,
          authoritativeRevision: input.remote?.revision ?? null,
        }),
        explanation: extras.explanation,
      };
    };

    // Schema compatibility check (CON-020).
    if (input.local.schemaVersion !== input.remote.schemaVersion) {
      return {
        kind: 'conflict',
        classification: 'schema_version_conflict',
        evidence: buildEvidence('schema_version_conflict', {
          causalRelationship: 'unknown',
          evidenceCompleteness: 'partial',
          retryDisposition: 'permanent_rejection',
          explanation: `Schema version mismatch: local v${input.local.schemaVersion} vs authoritative v${input.remote.schemaVersion}.`,
        }),
      };
    }

    // Create / create identity collision.
    if (input.local.mutationType === 'create') {
      return {
        kind: 'conflict',
        classification: 'create_identity_collision',
        evidence: buildEvidence('create_identity_collision', {
          causalRelationship: 'unknown',
          evidenceCompleteness: 'partial',
          retryDisposition: 'requires_resolution',
          explanation:
            'A different operation already created or tombstoned a record with this identity.',
        }),
      };
    }

    // Causal comparison using Phase 16 CausalityEngine (CON-004, CON-005).
    const causal = this.causality.compareEvents(
      {
        eventId: input.local.operationId,
        causalDomainId: input.causalDomainId,
        replicaId: 'local',
        operationId: input.local.operationId,
        recordId: input.recordId,
        clock: input.local.causalContext,
        metadataComplete: input.local.causalContext !== null,
      },
      {
        eventId: input.remote.operationId ?? 'remote',
        causalDomainId: input.causalDomainId,
        replicaId: 'remote',
        operationId: input.remote.operationId,
        recordId: input.recordId,
        clock: input.remote.causalContext,
        metadataComplete: input.remote.causalContext !== null,
      },
    );

    if (causal.relationship === 'incompatible') {
      return {
        kind: 'insufficient-evidence',
        classification: 'incompatible_causal_domain',
        evidence: buildEvidence('incompatible_causal_domain', {
          causalRelationship: 'incompatible',
          evidenceCompleteness: 'missing_causality',
          retryDisposition: 'permanent_rejection',
          explanation: causal.explanation,
        }),
      };
    }

    // Check revision relationship (CON-006).
    const staleRevision =
      input.baseRevision !== null &&
      input.remote.revision !== null &&
      input.baseRevision !== input.remote.revision;

    // Tombstone interactions (CON-017).
    const remoteDeleted = input.remote.mutationType === 'delete' || input.remote.deletedAt !== null;
    const localDeleted = input.local.mutationType === 'delete' || input.local.deletedAt !== null;

    if (localDeleted && remoteDeleted) {
      return {
        kind: 'no-conflict',
        reason: 'Both local and remote operations deleted the same record; tombstone preserved.',
        duplicateOperation: false,
      };
    }

    if (!localDeleted && remoteDeleted && (staleRevision || causal.relationship === 'concurrent')) {
      return {
        kind: 'conflict',
        classification: 'concurrent_update_delete',
        evidence: buildEvidence('concurrent_update_delete', {
          causalRelationship: causal.relationship,
          contributingReasons: staleRevision ? ['stale_revision'] : [],
          evidenceCompleteness: input.basePayload ? 'complete' : 'missing_base',
          retryDisposition: 'requires_resolution',
          explanation:
            'Local update competes with an authoritative tombstone. Record must not be silently resurrected (CON-017).',
        }),
      };
    }

    if (localDeleted && !remoteDeleted && (staleRevision || causal.relationship === 'concurrent')) {
      return {
        kind: 'conflict',
        classification: 'concurrent_delete_update',
        evidence: buildEvidence('concurrent_delete_update', {
          causalRelationship: causal.relationship,
          contributingReasons: staleRevision ? ['stale_revision'] : [],
          evidenceCompleteness: input.basePayload ? 'complete' : 'missing_base',
          retryDisposition: 'requires_resolution',
          explanation:
            'Local deletion competes with a newer authoritative update. Preserve both deletion intent and update evidence.',
        }),
      };
    }

    // Strictly causally sequential local-after-remote with matching base revision -> no conflict.
    if (!staleRevision && causal.relationship === 'after') {
      return {
        kind: 'no-conflict',
        reason: 'Local operation causally follows the authoritative revision with matching base.',
        duplicateOperation: false,
      };
    }

    // Missing base version must be represented explicitly (CON-010).
    if (input.basePayload === null) {
      return {
        kind: 'insufficient-evidence',
        classification: 'missing_base_version',
        evidence: buildEvidence('missing_base_version', {
          causalRelationship: causal.relationship,
          contributingReasons: [
            ...(staleRevision ? (['stale_revision'] as const) : []),
            ...(causal.relationship === 'unknown' ? (['incomplete_causal_metadata'] as const) : []),
          ],
          evidenceCompleteness: causal.relationship === 'unknown' ? 'partial' : 'missing_base',
          retryDisposition: 'awaiting_evidence',
          explanation:
            'Common ancestor base version is unavailable; refusing to fabricate history or overwrite blindly (CON-010).',
        }),
      };
    }

    // Evaluate domain constraints authoritatively (CON-019).
    if (input.domainConstraintEvaluator) {
      const violation = input.domainConstraintEvaluator({
        base: input.basePayload,
        local: input.local.payload,
        remote: input.remote.payload,
      });
      if (violation) {
        return {
          kind: 'conflict',
          classification: violation.classification,
          evidence: buildEvidence(violation.classification, {
            causalRelationship: causal.relationship,
            evidenceCompleteness:
              causal.relationship === 'unknown' ? 'missing_causality' : 'complete',
            retryDisposition: 'requires_resolution',
            explanation: violation.message,
          }),
        };
      }
    }

    // Three-way structural difference analysis.
    const diff = computeThreeWayDiff(
      input.basePayload,
      input.local.payload ?? {},
      input.remote.payload ?? {},
    );
    const changedFieldPaths = Array.from(
      new Set([...diff.localDiffs.map((d) => d.path), ...diff.remoteDiffs.map((d) => d.path)]),
    ).sort();

    if (diff.conflictingPaths.length > 0) {
      const primary: ConflictClassification = diff.hasStructuralOverlap
        ? 'structural_field_conflict'
        : 'overlapping_field_changes';
      return {
        kind: 'conflict',
        classification: primary,
        evidence: buildEvidence(primary, {
          causalRelationship: causal.relationship,
          changedFieldPaths,
          overlappingFieldPaths: diff.conflictingPaths,
          contributingReasons: [
            'concurrent_update_update',
            ...(staleRevision ? (['stale_revision'] as const) : []),
            ...(causal.relationship === 'unknown' ? (['incomplete_causal_metadata'] as const) : []),
          ],
          evidenceCompleteness:
            causal.relationship === 'unknown' ? 'missing_causality' : 'complete',
          retryDisposition: 'requires_resolution',
          diff,
          explanation: `Overlapping edits detected at ${diff.conflictingPaths.join(', ')}. Both versions preserved for Phase 18 resolution.`,
        }),
      };
    }

    if (diff.nonOverlappingLocalPaths.length > 0 && diff.nonOverlappingRemotePaths.length > 0) {
      return {
        kind: 'merge-candidate',
        classification: 'non_overlapping_field_changes',
        requiresValidation: true,
        evidence: buildEvidence('non_overlapping_field_changes', {
          causalRelationship: causal.relationship,
          changedFieldPaths,
          overlappingFieldPaths: [],
          contributingReasons: staleRevision ? ['stale_revision'] : [],
          evidenceCompleteness:
            causal.relationship === 'unknown' ? 'missing_causality' : 'complete',
          retryDisposition: 'requires_resolution',
          diff,
          explanation:
            'Changed field paths are disjoint. Marked as merge-candidate ONLY — still requires domain & Phase 18 validation (CON-018).',
        }),
      };
    }

    return {
      kind: 'no-conflict',
      reason:
        diff.equivalentOverlapPaths.length > 0
          ? `Concurrent modifications produced structurally equivalent values at ${diff.equivalentOverlapPaths.join(', ')}.`
          : 'No incompatible differences detected against the common base.',
      duplicateOperation: false,
    };
  }
}

/**
 * Built-in domain constraint analyzer for non-negative inventory quantity deltas (`CON-019`).
 */
export function evaluateNonNegativeInventoryConstraint(ctx: {
  readonly base: Readonly<Record<string, unknown>> | null;
  readonly local: Readonly<Record<string, unknown>> | null;
  readonly remote: Readonly<Record<string, unknown>> | null;
}): DomainConstraintViolation | null {
  const bq = ctx.base?.['quantity'];
  const lq = ctx.local?.['quantity'];
  const rq = ctx.remote?.['quantity'];
  if (typeof bq !== 'number' || typeof lq !== 'number' || typeof rq !== 'number') {
    return null;
  }
  const localDelta = bq - lq;
  const remoteDelta = bq - rq;
  if (localDelta > 0 && remoteDelta > 0 && localDelta + remoteDelta > bq) {
    return {
      code: 'INVENTORY_EXHAUSTED',
      classification: 'domain_constraint_conflict',
      message: `Combined inventory deductions (${localDelta} + ${remoteDelta} = ${localDelta + remoteDelta}) exceed available base stock (${bq}).`,
    };
  }
  return null;
}
