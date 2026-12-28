import {
  checkManifestCompatibility,
  compareMerkleTrees,
  groupEquivalentManifests,
  type ComparisonMode,
  type InvariantEvaluationResult,
} from '@synclab/algorithms';
import type {
  ConsistencyFinding,
  ConvergenceGuaranteeBreakdown,
  ReplicaSnapshotInput,
  VerificationResult,
  VerificationStatus,
} from './contracts.js';
import { evaluateBuiltinInvariants, type ConsistencyInvariantContext } from './invariants.js';
import { evaluateQuiescence } from './quiescence.js';

export interface ReplicaMatrixCell {
  readonly leftReplicaId: string;
  readonly rightReplicaId: string;
  readonly status: VerificationStatus;
  readonly rootMatch: boolean;
  readonly compatible: boolean;
  readonly reason: string;
  readonly visitedNodes: number;
  readonly divergentRecordCount: number;
}

export interface ConsistencyMatrixResult {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly comparisonMode: ComparisonMode;
  readonly replicaIds: readonly string[];
  readonly equivalenceGroupCount: number;
  readonly cells: readonly ReplicaMatrixCell[];
}

/**
 * Pure consistency & convergence verification engine (`CONS-001`–`037`).
 * Read-only over inputs: never mutates production records or advances checkpoints.
 */
export class ConsistencyEngine {
  public verifyPair(input: {
    readonly verificationId: string;
    readonly local: ReplicaSnapshotInput;
    readonly authoritative: ReplicaSnapshotInput;
    readonly invariantContext?: ConsistencyInvariantContext;
    readonly signal?: AbortSignal;
    readonly activeGeneration?: number;
    readonly startedAt?: string;
    readonly completedAt?: string;
  }): VerificationResult {
    const startedAt = input.startedAt ?? new Date().toISOString();
    const completedAt = input.completedAt ?? new Date().toISOString();

    const lm = input.local.manifest;
    const am = input.authoritative.manifest;
    const quiescence = evaluateQuiescence(input.local.quiescenceEvidence);

    const isStale =
      input.activeGeneration !== undefined && lm.capturedGeneration < input.activeGeneration;

    // Invariant checks are always independent of hash equality (CONS-033).
    const invariantResults: readonly InvariantEvaluationResult[] = input.invariantContext
      ? evaluateBuiltinInvariants(input.invariantContext)
      : [];
    const failedInvariants = invariantResults.filter((i) => i.status === 'failed');

    const compat = checkManifestCompatibility(lm, am);
    if (!compat.compatible) {
      return {
        verificationId: input.verificationId,
        workspaceId: lm.workspaceId,
        projectId: lm.projectId,
        lifecycle: 'completed',
        status: 'incompatible',
        comparisonMode: lm.comparisonMode,
        comparisonBoundary: am.capturedCheckpoint,
        stateFormatVersion: lm.stateFormatVersion,
        quiescence,
        guarantees: {
          replicatedStateEquivalent: 'unknown',
          userVisibleStateEquivalent: 'unknown',
          syncCompleteAtBoundary: false,
          domainInvariantsSatisfied:
            invariantResults.length === 0 ? 'unknown' : failedInvariants.length === 0,
        },
        startedAt,
        completedAt,
        findings: [
          {
            findingId: `${input.verificationId}-incompat`,
            classification:
              lm.schemaVersion !== am.schemaVersion
                ? 'schema_incompatibility'
                : 'protocol_incompatibility',
            severity: 'high',
            collectionId: null,
            recordId: null,
            explanation: compat.reason ?? 'Incompatible comparison manifests.',
            recommendedAction:
              lm.schemaVersion !== am.schemaVersion ? 'manual_review_required' : 'upgrade_protocol',
            safeToAutoReconcile: false,
          },
        ],
        invariantResults,
        visitedNodes: 0,
        excludedBranches: 0,
        comparedRecords: 0,
        stale: isStale,
        summary: compat.reason ?? 'Manifests are incompatible and cannot be compared.',
      };
    }

    const merkle = compareMerkleTrees(input.local.tree, input.authoritative.tree, {
      ...(input.signal ? { signal: input.signal } : {}),
    });

    if (merkle.status === 'cancelled' || merkle.status === 'budget_exceeded') {
      return {
        verificationId: input.verificationId,
        workspaceId: lm.workspaceId,
        projectId: lm.projectId,
        lifecycle: merkle.status === 'cancelled' ? 'cancelled' : 'inconclusive',
        status: 'inconclusive',
        comparisonMode: lm.comparisonMode,
        comparisonBoundary: am.capturedCheckpoint,
        stateFormatVersion: lm.stateFormatVersion,
        quiescence,
        guarantees: {
          replicatedStateEquivalent: 'unknown',
          userVisibleStateEquivalent: 'unknown',
          syncCompleteAtBoundary: 'unknown',
          domainInvariantsSatisfied:
            invariantResults.length === 0 ? 'unknown' : failedInvariants.length === 0,
        },
        startedAt,
        completedAt,
        findings: [
          {
            findingId: `${input.verificationId}-inconclusive`,
            classification: 'inconclusive',
            severity: 'medium',
            collectionId: null,
            recordId: null,
            explanation: merkle.reason ?? 'Verification did not finish within budget.',
            recommendedAction: 'manual_review_required',
            safeToAutoReconcile: false,
          },
        ],
        invariantResults,
        visitedNodes: merkle.visitedNodes,
        excludedBranches: merkle.excludedBranches,
        comparedRecords: merkle.comparedRecords,
        stale: isStale,
        summary: merkle.reason ?? 'Merkle comparison ended inconclusively.',
      };
    }

    const findings: ConsistencyFinding[] = [];

    for (const inv of failedInvariants) {
      findings.push({
        findingId: `${input.verificationId}-inv-${inv.invariantId}`,
        classification:
          inv.invariantId === 'inv.checkpoint-not-ahead-of-durable'
            ? 'checkpoint_inconsistency'
            : 'integrity_violation',
        severity: inv.severity,
        collectionId: null,
        recordId: inv.relatedRecordIds[0] ?? null,
        explanation: inv.evidence,
        recommendedAction: 'investigate_integrity_violation',
        safeToAutoReconcile: false,
      });
    }

    const localEvidence = input.local.quiescenceEvidence;
    const behindCheckpoint =
      input.local.checkpointSequenceNumeric != null &&
      input.authoritative.checkpointSequenceNumeric != null &&
      input.local.checkpointSequenceNumeric < input.authoritative.checkpointSequenceNumeric;

    const pendingLocal = (localEvidence?.pendingOutgoingCount ?? 0) > 0;
    const hasConflicts = (localEvidence?.unresolvedConflictCount ?? 0) > 0;

    for (let i = 0; i < merkle.differences.length; i++) {
      const diff = merkle.differences[i];
      if (!diff) continue;

      let classification: ConsistencyFinding['classification'];
      let action: ConsistencyFinding['recommendedAction'];
      let safeAuto = false;

      if (hasConflicts && diff.kind === 'digest_mismatch') {
        classification = 'unresolved_conflict';
        action = 'resolve_conflict';
      } else if (diff.kind === 'incarnation_mismatch') {
        classification = 'record_incarnation_mismatch';
        action = 'manual_review_required';
      } else if (diff.kind === 'tombstone_mismatch') {
        classification = 'tombstone_mismatch';
        action = 'resolve_conflict';
      } else if (pendingLocal) {
        classification = 'pending_local_mutations';
        action = 'resume_pending_push';
        safeAuto = true;
      } else if (behindCheckpoint && diff.kind === 'missing_left') {
        classification = 'expected_replication_lag';
        action = 'resume_incremental_pull';
        safeAuto = true;
      } else if (lm.comparisonMode === 'crdt-internal-state') {
        classification = 'crdt_state_mismatch';
        action = 'apply_compatible_crdt_merge';
        safeAuto = true;
      } else if (diff.kind === 'missing_left') {
        classification = 'missing_record';
        action = 'resume_incremental_pull';
        safeAuto = true;
      } else if (diff.kind === 'missing_right') {
        classification = 'unexpected_record';
        action = 'manual_review_required';
      } else {
        classification = 'payload_mismatch';
        action = 'manual_review_required';
      }

      findings.push({
        findingId: `${input.verificationId}-diff-${i}`,
        classification,
        severity:
          classification === 'expected_replication_lag' ||
          classification === 'pending_local_mutations'
            ? 'info'
            : 'high',
        collectionId: diff.collectionId,
        recordId: diff.recordId,
        explanation: `Record "${diff.collectionId}/${diff.recordId}" reported ${diff.kind}.`,
        recommendedAction: action,
        safeToAutoReconcile: safeAuto,
      });
    }

    let status: VerificationStatus;
    if (isStale) {
      status = 'stale';
    } else if (failedInvariants.length > 0) {
      status = 'integrity_violation';
    } else if (merkle.status === 'equivalent') {
      if (pendingLocal) status = 'pending_local_changes';
      else if (behindCheckpoint) status = 'expected_lag';
      else if (quiescence.status === 'unknown') status = 'equivalent';
      else if (!quiescence.safeForConvergenceClaim) status = 'pending_local_changes';
      else status = 'equivalent';
    } else if (pendingLocal && !hasConflicts) {
      status = 'pending_local_changes';
    } else if (behindCheckpoint && !hasConflicts && !pendingLocal) {
      status = 'expected_lag';
    } else {
      status = 'divergent';
    }

    // Separate distinct guarantees honestly (CONS-004, CONS-031, CONS-033).
    const isProjectedOnly = lm.comparisonMode === 'projected-application-state';
    const guarantees: ConvergenceGuaranteeBreakdown = {
      replicatedStateEquivalent: isProjectedOnly ? 'unknown' : merkle.status === 'equivalent',
      userVisibleStateEquivalent:
        isProjectedOnly || lm.comparisonMode === 'authoritative-replica-state'
          ? merkle.status === 'equivalent'
          : 'unknown',
      syncCompleteAtBoundary:
        status === 'equivalent' && quiescence.safeForConvergenceClaim && !behindCheckpoint,
      domainInvariantsSatisfied:
        invariantResults.length === 0 ? 'unknown' : failedInvariants.length === 0,
    };

    const summary =
      status === 'equivalent'
        ? 'Canonical roots match at comparable boundary with no failed invariants.'
        : status === 'expected_lag'
          ? `Replica is behind checkpoint ${am.capturedCheckpoint} (${merkle.differences.length} missing/lagging record(s)); expected lag, not corruption.`
          : status === 'pending_local_changes'
            ? `Local replica holds legitimate pending offline changes (${findings.length} finding(s)).`
            : status === 'integrity_violation'
              ? `${failedInvariants.length} invariant violation(s) detected independent of hash equality.`
              : status === 'stale'
                ? 'Verification ran against a superseded execution generation.'
                : `Detected ${merkle.differences.length} divergent record(s) across ${merkle.mismatchedBranches.length} branch(es).`;

    return {
      verificationId: input.verificationId,
      workspaceId: lm.workspaceId,
      projectId: lm.projectId,
      lifecycle: 'completed',
      status,
      comparisonMode: lm.comparisonMode,
      comparisonBoundary: am.capturedCheckpoint,
      stateFormatVersion: lm.stateFormatVersion,
      quiescence,
      guarantees,
      startedAt,
      completedAt,
      findings,
      invariantResults,
      visitedNodes: merkle.visitedNodes,
      excludedBranches: merkle.excludedBranches,
      comparedRecords: merkle.comparedRecords,
      stale: isStale,
      summary,
    };
  }

  /**
   * Builds a bounded pairwise consistency matrix reusing manifest equivalence grouping.
   */
  public buildMatrix(
    workspaceId: string,
    projectId: string,
    comparisonMode: ComparisonMode,
    replicas: readonly ReplicaSnapshotInput[],
  ): ConsistencyMatrixResult {
    const scoped = replicas.filter(
      (r) =>
        r.manifest.workspaceId === workspaceId &&
        r.manifest.projectId === projectId &&
        r.manifest.comparisonMode === comparisonMode,
    );
    const groups = groupEquivalentManifests(scoped.map((r) => r.manifest));
    const cells: ReplicaMatrixCell[] = [];

    for (const left of scoped) {
      for (const right of scoped) {
        if (left.manifest.replicaId === right.manifest.replicaId) {
          cells.push({
            leftReplicaId: left.manifest.replicaId,
            rightReplicaId: right.manifest.replicaId,
            status: 'equivalent',
            rootMatch: true,
            compatible: true,
            reason: 'Self comparison.',
            visitedNodes: 0,
            divergentRecordCount: 0,
          });
          continue;
        }
        const compat = checkManifestCompatibility(left.manifest, right.manifest);
        if (!compat.compatible) {
          cells.push({
            leftReplicaId: left.manifest.replicaId,
            rightReplicaId: right.manifest.replicaId,
            status: 'incompatible',
            rootMatch: false,
            compatible: false,
            reason: compat.reason ?? 'Incompatible manifests.',
            visitedNodes: 0,
            divergentRecordCount: 0,
          });
          continue;
        }
        if (left.manifest.rootFingerprint === right.manifest.rootFingerprint) {
          cells.push({
            leftReplicaId: left.manifest.replicaId,
            rightReplicaId: right.manifest.replicaId,
            status: 'equivalent',
            rootMatch: true,
            compatible: true,
            reason: 'Identical canonical root fingerprint.',
            visitedNodes: 1,
            divergentRecordCount: 0,
          });
          continue;
        }
        const cmp = compareMerkleTrees(left.tree, right.tree);
        const leftLag =
          left.checkpointSequenceNumeric != null &&
          right.checkpointSequenceNumeric != null &&
          left.checkpointSequenceNumeric < right.checkpointSequenceNumeric &&
          (left.quiescenceEvidence?.pendingOutgoingCount ?? 0) === 0;
        cells.push({
          leftReplicaId: left.manifest.replicaId,
          rightReplicaId: right.manifest.replicaId,
          status: leftLag ? 'expected_lag' : 'divergent',
          rootMatch: false,
          compatible: true,
          reason: leftLag
            ? `Replica behind checkpoint ${right.manifest.capturedCheckpoint}.`
            : `${cmp.differences.length} divergent record(s).`,
          visitedNodes: cmp.visitedNodes,
          divergentRecordCount: cmp.differences.length,
        });
      }
    }

    return {
      workspaceId,
      projectId,
      comparisonMode,
      replicaIds: scoped.map((r) => r.manifest.replicaId),
      equivalenceGroupCount: groups.length,
      cells,
    };
  }
}
