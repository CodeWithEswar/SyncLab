import type { DatabaseSync } from 'node:sqlite';
import {
  HASH_FORMAT_VERSION,
  MERKLE_TREE_FORMAT_VERSION,
  STATE_FORMAT_VERSION,
  buildMerkleTree,
  classifyRecordStateKind,
  computeRecordFingerprint,
  type ComparisonMode,
  type RecordFingerprint,
} from '@synclab/algorithms';
import type {
  ConsistencyInvariantContext,
  QuiescenceEvidence,
  ReconciliationPlan,
  ReplicaSnapshotInput,
  VerificationResult,
} from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

export interface StoredConsistencyRunRow {
  readonly verificationId: string;
  readonly status: string;
  readonly lifecycle: string;
  readonly comparisonMode: string;
  readonly comparisonBoundary: string | null;
  readonly findingCount: number;
  readonly visitedNodes: number;
  readonly excludedBranches: number;
  readonly comparedRecords: number;
  readonly summary: string;
  readonly startedAt: string;
  readonly completedAt: string | null;
  readonly stale: boolean;
}

/**
 * Durable SQLite store for Phase 20 consistency verification (`CONS-012`, `CONS-017`, `CONS-021`).
 * Never mutates application records or advances sync checkpoints during verification.
 */
export class NodeSqliteConsistencyStore {
  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly getDb: () => DatabaseSync,
  ) {}

  /**
   * Captures a consistent read-only snapshot inside a single SQLite transaction
   * and builds a deterministic Merkle tree + manifest + quiescence evidence.
   */
  public async captureSnapshot(input: {
    readonly manifestId: string;
    readonly comparisonMode: ComparisonMode;
    readonly schemaVersion?: number;
    readonly capturedGeneration?: number;
    readonly streamId?: string;
    readonly networkAvailable?: boolean;
    readonly authenticated?: boolean;
    readonly nowIso?: string;
  }): Promise<{
    readonly snapshot: ReplicaSnapshotInput;
    readonly invariantContext: ConsistencyInvariantContext;
  }> {
    const schemaVersion = input.schemaVersion ?? 1;
    const capturedGeneration = input.capturedGeneration ?? 1;
    const streamId = input.streamId ?? 'default';
    const capturedAt = input.nowIso ?? new Date().toISOString();

    const captured = this.adapter.transaction(() => {
      const db = this.getDb();

      const collections = db.prepare('SELECT id FROM local_collections').all() as { id: string }[];
      const knownCollectionIds = new Set(collections.map((c) => c.id));

      const cpRow = db
        .prepare(
          `SELECT cursor_sequence FROM local_sync_checkpoints
           WHERE workspace_id = ? AND project_id = ? AND device_id = ? AND stream_id = ?
           LIMIT 1`,
        )
        .get(
          this.adapter.scope.workspaceId,
          this.adapter.scope.projectId,
          this.adapter.scope.deviceId,
          streamId,
        ) as { cursor_sequence: string } | undefined;

      const checkpointSeq = cpRow?.cursor_sequence ?? '0';
      const checkpointNumeric = /^\d+$/.test(checkpointSeq) ? BigInt(checkpointSeq) : null;

      const outboxCounts = db
        .prepare('SELECT status, COUNT(*) AS cnt FROM local_outbox GROUP BY status')
        .all() as { status: string; cnt: number }[];
      const countMap = new Map(outboxCounts.map((r) => [r.status, Number(r.cnt)]));

      const inboxRow = db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM local_inbox WHERE status IN ('received','validated','ready')",
        )
        .get() as { cnt: number };

      const appliedSeqRow = db
        .prepare(
          "SELECT MAX(CAST(change_sequence AS INTEGER)) AS max_seq FROM local_inbox WHERE status = 'applied'",
        )
        .get() as { max_seq: number | null };

      const conflictRow = db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM local_conflict_cases WHERE lifecycle_state != 'resolved' AND lifecycle_state != 'superseded'",
        )
        .get() as { cnt: number };

      const records =
        input.comparisonMode === 'authoritative-replica-state'
          ? (db
              .prepare(
                'SELECT record_id, collection_id, payload, server_revision AS rev, schema_version, deleted_at FROM local_authoritative_records',
              )
              .all() as {
              record_id: string;
              collection_id: string;
              payload: string;
              rev: string;
              schema_version: number;
              deleted_at: string | null;
            }[])
          : input.comparisonMode === 'crdt-internal-state'
            ? (db
                .prepare(
                  'SELECT record_id, crdt_type, crdt_version, record_incarnation, state_json, local_revision AS rev FROM local_crdt_states',
                )
                .all() as {
                record_id: string;
                crdt_type: string;
                crdt_version: number;
                record_incarnation: string;
                state_json: string;
                rev: number;
              }[])
            : (db
                .prepare(
                  'SELECT id AS record_id, collection_id, payload, local_revision AS rev, schema_version, deleted_at FROM local_records',
                )
                .all() as {
                record_id: string;
                collection_id: string;
                payload: string;
                rev: number;
                schema_version: number;
                deleted_at: string | null;
              }[]);

      return {
        knownCollectionIds,
        checkpointSeq,
        checkpointNumeric,
        durableAppliedSeq:
          appliedSeqRow.max_seq !== null && appliedSeqRow.max_seq !== undefined
            ? BigInt(appliedSeqRow.max_seq)
            : checkpointNumeric,
        quiescence: {
          pendingOutgoingCount: (countMap.get('pending') ?? 0) + (countMap.get('claimed') ?? 0),
          inFlightCount: countMap.get('in_flight') ?? 0,
          outcomeUnknownCount: countMap.get('outcome_unknown') ?? 0,
          retryWaitingCount: countMap.get('retry_waiting') ?? 0,
          dependencyBlockedCount: countMap.get('dead_letter') ?? 0,
          unresolvedConflictCount: Number(conflictRow.cnt),
          stagedInboxCount: Number(inboxRow.cnt),
          activeLocalMutation: false,
          networkAvailable: input.networkAvailable ?? true,
          authenticated: input.authenticated ?? true,
        } satisfies QuiescenceEvidence,
        records,
      };
    });

    const fingerprints: RecordFingerprint[] = [];
    const invRecords: ConsistencyInvariantContext['records'][number][] = [];

    for (const raw of captured.records) {
      if (input.comparisonMode === 'crdt-internal-state') {
        const crdtRow = raw as {
          record_id: string;
          crdt_type: string;
          crdt_version: number;
          record_incarnation: string;
          state_json: string;
          rev: number;
        };
        const parsedState = JSON.parse(crdtRow.state_json) as unknown;
        const fp = await computeRecordFingerprint(input.comparisonMode, {
          workspaceId: this.adapter.scope.workspaceId,
          projectId: this.adapter.scope.projectId,
          collectionId: 'crdt',
          recordId: crdtRow.record_id,
          recordIncarnation: crdtRow.record_incarnation,
          schemaVersion,
          stateKind: 'crdt',
          revision: String(crdtRow.rev),
          deletedAt: null,
          payload: parsedState,
          crdtType: crdtRow.crdt_type,
          crdtVersion: crdtRow.crdt_version,
        });
        fingerprints.push(fp);
        invRecords.push({
          recordId: crdtRow.record_id,
          workspaceId: this.adapter.scope.workspaceId,
          projectId: this.adapter.scope.projectId,
          collectionId: 'crdt',
          revision: BigInt(crdtRow.rev),
          deletedAt: null,
          payload: parsedState,
        });
      } else {
        const recRow = raw as {
          record_id: string;
          collection_id: string;
          payload: string;
          rev: string | number;
          schema_version: number;
          deleted_at: string | null;
        };
        const parsedPayload = JSON.parse(recRow.payload) as unknown;
        const stateKind = classifyRecordStateKind({
          exists: true,
          deletedAt: recRow.deleted_at,
          payload: parsedPayload,
        });
        const fp = await computeRecordFingerprint(input.comparisonMode, {
          workspaceId: this.adapter.scope.workspaceId,
          projectId: this.adapter.scope.projectId,
          collectionId: recRow.collection_id,
          recordId: recRow.record_id,
          recordIncarnation: 'inc-1',
          schemaVersion: recRow.schema_version,
          stateKind,
          revision: String(recRow.rev),
          deletedAt: recRow.deleted_at,
          payload: parsedPayload,
        });
        fingerprints.push(fp);
        invRecords.push({
          recordId: recRow.record_id,
          workspaceId: this.adapter.scope.workspaceId,
          projectId: this.adapter.scope.projectId,
          collectionId: recRow.collection_id,
          revision: /^\d+$/.test(String(recRow.rev)) ? BigInt(String(recRow.rev)) : 0n,
          deletedAt: recRow.deleted_at,
          payload: parsedPayload,
        });
      }
    }

    const tree = await buildMerkleTree({
      workspaceId: this.adapter.scope.workspaceId,
      projectId: this.adapter.scope.projectId,
      comparisonMode: input.comparisonMode,
      comparisonBoundary: captured.checkpointSeq,
      records: fingerprints,
    });

    const manifest = {
      manifestId: input.manifestId,
      workspaceId: this.adapter.scope.workspaceId,
      projectId: this.adapter.scope.projectId,
      replicaId: this.adapter.scope.deviceId,
      comparisonMode: input.comparisonMode,
      schemaVersion,
      stateFormatVersion: STATE_FORMAT_VERSION,
      hashFormatVersion: HASH_FORMAT_VERSION,
      treeFormatVersion: MERKLE_TREE_FORMAT_VERSION,
      capturedCheckpoint: captured.checkpointSeq,
      capturedGeneration,
      recordCount: tree.manifest.recordCount,
      tombstoneCount: tree.manifest.tombstoneCount,
      rootFingerprint: tree.manifest.rootDigest,
      capturedAt,
      merkleManifest: tree.manifest,
    };

    const knownCollections =
      input.comparisonMode === 'crdt-internal-state'
        ? new Set(['crdt', ...captured.knownCollectionIds])
        : captured.knownCollectionIds;

    return {
      snapshot: {
        manifest,
        tree,
        checkpointSequenceNumeric: captured.checkpointNumeric,
        quiescenceEvidence: captured.quiescence,
      },
      invariantContext: {
        expectedWorkspaceId: this.adapter.scope.workspaceId,
        expectedProjectId: this.adapter.scope.projectId,
        knownCollectionIds: knownCollections,
        records: invRecords,
        checkpointSequence: captured.checkpointNumeric,
        durableAppliedSequence: captured.durableAppliedSeq,
      },
    };
  }

  /**
   * Persists an immutable verification report and optional reconciliation plan atomically.
   * Never overwrites historical verification runs (`CONS-026`).
   */
  public persistReport(
    result: VerificationResult,
    manifest: ReplicaSnapshotInput['manifest'],
    plan?: ReconciliationPlan,
  ): void {
    this.adapter.transaction(() => {
      const db = this.getDb();

      db.prepare(
        `INSERT INTO local_consistency_manifests (
           manifest_id, workspace_id, project_id, replica_id, comparison_mode,
           schema_version, state_format_version, hash_format_version, tree_format_version,
           captured_checkpoint, captured_generation, record_count, tombstone_count,
           root_fingerprint, captured_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (manifest_id) DO NOTHING`,
      ).run(
        manifest.manifestId,
        manifest.workspaceId,
        manifest.projectId,
        manifest.replicaId,
        manifest.comparisonMode,
        manifest.schemaVersion,
        manifest.stateFormatVersion,
        manifest.hashFormatVersion,
        manifest.treeFormatVersion,
        manifest.capturedCheckpoint,
        manifest.capturedGeneration,
        manifest.recordCount,
        manifest.tombstoneCount,
        manifest.rootFingerprint,
        manifest.capturedAt,
      );

      db.prepare(
        `INSERT INTO local_consistency_runs (
           verification_id, workspace_id, project_id, comparison_mode, comparison_boundary,
           lifecycle, status, quiescence_status, visited_nodes, excluded_branches,
           compared_records, finding_count, stale, summary, started_at, completed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        result.verificationId,
        result.workspaceId,
        result.projectId,
        result.comparisonMode,
        result.comparisonBoundary,
        result.lifecycle,
        result.status,
        result.quiescence.status,
        result.visitedNodes,
        result.excludedBranches,
        result.comparedRecords,
        result.findings.length,
        result.stale ? 1 : 0,
        result.summary,
        result.startedAt,
        result.completedAt,
      );

      const insertFinding = db.prepare(
        `INSERT INTO local_consistency_findings (
           finding_id, verification_id, classification, severity, collection_id,
           record_id, explanation, recommended_action, safe_to_auto_reconcile
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const f of result.findings) {
        insertFinding.run(
          f.findingId,
          result.verificationId,
          f.classification,
          f.severity,
          f.collectionId,
          f.recordId,
          f.explanation,
          f.recommendedAction,
          f.safeToAutoReconcile ? 1 : 0,
        );
      }

      if (plan) {
        db.prepare(
          `INSERT INTO local_reconciliation_runs (
             plan_id, verification_id, workspace_id, project_id, requires_manual_review, created_at
           ) VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(
          plan.planId,
          plan.basedOnVerificationId,
          plan.workspaceId,
          plan.projectId,
          plan.requiresManualReview ? 1 : 0,
          plan.createdAt,
        );

        const insertAction = db.prepare(
          `INSERT INTO local_reconciliation_actions (
             action_id, plan_id, kind, required_permission, reason, safe_auto_executable, target_service
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const a of plan.actions) {
          insertAction.run(
            `${plan.planId}:${a.actionId}`,
            plan.planId,
            a.kind,
            a.requiredPermission,
            a.reason,
            a.safeAutoExecutable ? 1 : 0,
            a.targetService,
          );
        }
      }
    });
  }

  public listRuns(limit = 50): readonly StoredConsistencyRunRow[] {
    const rows = this.getDb()
      .prepare('SELECT * FROM local_consistency_runs ORDER BY started_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];

    return rows.map((r) => ({
      verificationId: String(r['verification_id']),
      status: String(r['status']),
      lifecycle: String(r['lifecycle']),
      comparisonMode: String(r['comparison_mode']),
      comparisonBoundary:
        r['comparison_boundary'] === null ? null : String(r['comparison_boundary']),
      findingCount: Number(r['finding_count']),
      visitedNodes: Number(r['visited_nodes']),
      excludedBranches: Number(r['excluded_branches']),
      comparedRecords: Number(r['compared_records']),
      summary: String(r['summary']),
      startedAt: String(r['started_at']),
      completedAt: r['completed_at'] === null ? null : String(r['completed_at']),
      stale: Number(r['stale']) === 1,
    }));
  }
}
