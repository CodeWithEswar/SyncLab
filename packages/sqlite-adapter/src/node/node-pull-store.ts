import type { ReplicaDatabase, ReplicaOwner } from '../replica.js';
import type {
  ApplyPullPageInput,
  ApplyPullPageResult,
  AuthoritativeShadowRecord,
  LocalCheckpointRecord,
  LocalSyncConflictRecord,
  MutationContext,
  PullLocalStore,
} from '@synclab/core';
import { parseScopedCursor, type SnapshotManifest, type SnapshotRecord } from '@synclab/protocol';

function parseJsonObj(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Real file-backed SQLite `PullLocalStore` (`PULL-007`–`PULL-017`).
 * Guarantees:
 * - Remote changes, authoritative shadow state, conflict evidence, inbox receipt, and
 *   checkpoint advancement commit in ONE `BEGIN IMMEDIATE` transaction.
 * - Never inserts rows into `local_outbox` (`PULL-012`).
 * - Preserves pending local edits when remote updates or tombstones collide (`PULL-011`, `PULL-017`).
 * - Supports fault injection strictly for isolated rollback verification tests.
 */
export class NodeSqlitePullStore implements PullLocalStore {
  public injectFaultBeforeCheckpoint: (() => boolean) | null = null;

  constructor(
    private readonly adapter: ReplicaOwner,
    private readonly dbProvider: () => ReplicaDatabase,
  ) {}

  public getScopeContext(): MutationContext {
    return {
      accountId: this.adapter.scope.accountId,
      workspaceId: this.adapter.scope.workspaceId,
      projectId: this.adapter.scope.projectId,
      deviceId: this.adapter.scope.deviceId,
      isGuest: this.adapter.scope.isGuest,
    };
  }

  public getCheckpoint(streamId: string): LocalCheckpointRecord | null {
    const row = this.dbProvider()
      .prepare(
        `SELECT * FROM local_sync_checkpoints
         WHERE workspace_id = ? AND project_id = ? AND device_id = ? AND stream_id = ?
         LIMIT 1`,
      )
      .get(
        this.adapter.scope.workspaceId,
        this.adapter.scope.projectId,
        this.adapter.scope.deviceId,
        streamId,
      ) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      workspaceId: String(row['workspace_id']),
      projectId: String(row['project_id']),
      deviceId: String(row['device_id']),
      streamId: String(row['stream_id']),
      cursorSequence: String(row['cursor_sequence']),
      lastReportedSequence: row['last_reported_sequence']
        ? String(row['last_reported_sequence'])
        : null,
      executionGeneration: row['execution_generation'] ? String(row['execution_generation']) : null,
      status: String(row['status']) as LocalCheckpointRecord['status'],
      updatedAt: String(row['updated_at']),
    };
  }

  public applyRemotePageAndAdvanceCheckpoint(input: ApplyPullPageInput): ApplyPullPageResult {
    const db = this.dbProvider();
    const { workspaceId, projectId, deviceId } = this.adapter.scope;
    db.exec('BEGIN IMMEDIATE');
    try {
      const existingCp = db
        .prepare(
          `SELECT cursor_sequence FROM local_sync_checkpoints
           WHERE workspace_id = ? AND project_id = ? AND device_id = ? AND stream_id = ? LIMIT 1`,
        )
        .get(workspaceId, projectId, deviceId, input.streamId) as
        { cursor_sequence: string } | undefined;
      const currentSeq = existingCp ? existingCp.cursor_sequence : '0';
      if (currentSeq !== input.expectedPreviousSequence) {
        db.exec('ROLLBACK');
        return {
          committed: false,
          appliedCount: 0,
          duplicateCount: 0,
          skippedOlderCount: 0,
          conflictsRecorded: 0,
          checkpointAdvancedTo: currentSeq,
          error: `Checkpoint mismatch: expected ${input.expectedPreviousSequence}, found ${currentSeq}.`,
        };
      }

      let appliedCount = 0;
      let duplicateCount = 0;
      let skippedOlderCount = 0;
      let conflictsRecorded = 0;

      for (const ch of input.changes) {
        // 1. Ensure target collection exists locally for foreign-key safety.
        const col = db
          .prepare('SELECT id FROM local_collections WHERE id = ? LIMIT 1')
          .get(ch.collectionId) as { id: string } | undefined;
        if (!col) {
          db.prepare(
            `INSERT INTO local_collections (
               id, name, slug, schema_definition, schema_version, conflict_strategy, created_at, updated_at
             ) VALUES (?, ?, ?, '{}', ?, 'manual', ?, ?)`,
          ).run(
            ch.collectionId,
            `Collection ${ch.collectionId.slice(0, 6)}`,
            `col-${ch.collectionId.slice(0, 12).toLowerCase()}`,
            ch.schemaVersion,
            ch.committedAt,
            input.appliedAt,
          );
        }

        const existingShadow = db
          .prepare(
            `SELECT server_revision, deleted_at, payload, last_change_sequence
             FROM local_authoritative_records WHERE record_id = ? LIMIT 1`,
          )
          .get(ch.recordId) as
          | {
              server_revision: string;
              deleted_at: string | null;
              payload: string;
              last_change_sequence: string;
            }
          | undefined;

        const incomingRev = BigInt(ch.recordRevision);
        if (existingShadow) {
          const shadowRev = BigInt(existingShadow.server_revision);
          if (incomingRev < shadowRev) {
            skippedOlderCount += 1;
            continue;
          }
          // Tombstone prevents stale update resurrection (PULL-017).
          if (existingShadow.deleted_at !== null && ch.changeType !== 'delete') {
            skippedOlderCount += 1;
            continue;
          }
          if (incomingRev === shadowRev) {
            const incomingJson = ch.payload ? JSON.stringify(ch.payload) : existingShadow.payload;
            if (incomingJson === existingShadow.payload) {
              duplicateCount += 1;
              continue;
            }
            // Same revision with incompatible content -> conflict evidence (PULL-010)!
            db.prepare(
              `INSERT INTO local_sync_conflicts (
                 id, record_id, collection_id, server_revision, local_revision,
                 conflict_type, server_payload, local_payload, change_sequence, status, detected_at
               ) VALUES (?, ?, ?, ?, 0, 'incompatible_revision', ?, ?, ?, 'open', ?)`,
            ).run(
              globalThis.crypto.randomUUID(),
              ch.recordId,
              ch.collectionId,
              ch.recordRevision,
              incomingJson,
              existingShadow.payload,
              ch.sequence,
              input.appliedAt,
            );
            conflictsRecorded += 1;
            continue;
          }
        }

        const payloadJson =
          ch.changeType === 'delete'
            ? (existingShadow?.payload ?? '{}')
            : JSON.stringify(ch.payload ?? {});
        const deletedAt = ch.changeType === 'delete' ? ch.committedAt : null;

        // 2. Always advance authoritative shadow copy.
        db.prepare(
          `INSERT INTO local_authoritative_records (
             record_id, collection_id, payload, server_revision, schema_version,
             last_change_sequence, deleted_at, origin, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 'remote_authoritative', ?)
           ON CONFLICT (record_id) DO UPDATE SET
             payload = excluded.payload,
             server_revision = excluded.server_revision,
             schema_version = excluded.schema_version,
             last_change_sequence = excluded.last_change_sequence,
             deleted_at = excluded.deleted_at,
             origin = 'remote_authoritative',
             updated_at = excluded.updated_at`,
        ).run(
          ch.recordId,
          ch.collectionId,
          payloadJson,
          ch.recordRevision,
          ch.schemaVersion,
          ch.sequence,
          deletedAt,
          input.appliedAt,
        );

        // 3. Check if record has unsynchronized pending local edits in local_outbox (`PULL-011`).
        const pendingOp = db
          .prepare(
            `SELECT operation_id FROM local_outbox
             WHERE record_id = ? AND status IN ('pending', 'claimed', 'in_flight', 'retry_waiting', 'outcome_unknown', 'conflict')
             LIMIT 1`,
          )
          .get(ch.recordId) as { operation_id: string } | undefined;

        const existingLocal = db
          .prepare(
            `SELECT id, payload, local_revision, server_revision, deleted_at
             FROM local_records WHERE id = ? LIMIT 1`,
          )
          .get(ch.recordId) as
          | {
              id: string;
              payload: string;
              local_revision: number;
              server_revision: number;
              deleted_at: string | null;
            }
          | undefined;

        const numServerRev = Number.isSafeInteger(Number(ch.recordRevision))
          ? Number(ch.recordRevision)
          : 0;

        if (pendingOp && existingLocal) {
          // Preserve working local payload intact & persist conflict evidence (`PULL-011`, `PULL-017`).
          db.prepare(
            `INSERT INTO local_sync_conflicts (
               id, record_id, collection_id, server_revision, local_revision,
               conflict_type, server_payload, local_payload, change_sequence, status, detected_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
          ).run(
            globalThis.crypto.randomUUID(),
            ch.recordId,
            ch.collectionId,
            ch.recordRevision,
            Number(existingLocal.local_revision),
            ch.changeType === 'delete' ? 'delete_update' : 'concurrent_update',
            payloadJson,
            existingLocal.payload,
            ch.sequence,
            input.appliedAt,
          );
          conflictsRecorded += 1;
        } else {
          // Safe to apply authoritative state directly to local_records — NO outbox write (`PULL-012`)!
          if (!existingLocal) {
            db.prepare(
              `INSERT INTO local_records (
                 id, collection_id, payload, local_revision, server_revision,
                 schema_version, created_at, updated_at, deleted_at, last_operation_id
               ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
            ).run(
              ch.recordId,
              ch.collectionId,
              payloadJson,
              numServerRev,
              ch.schemaVersion,
              ch.committedAt,
              input.appliedAt,
              deletedAt,
              ch.operationId,
            );
          } else {
            db.prepare(
              `UPDATE local_records SET
                 payload = ?,
                 server_revision = ?,
                 schema_version = ?,
                 updated_at = ?,
                 deleted_at = ?,
                 last_operation_id = ?
               WHERE id = ?`,
            ).run(
              payloadJson,
              numServerRev,
              ch.schemaVersion,
              input.appliedAt,
              deletedAt,
              ch.operationId,
              ch.recordId,
            );
          }
          appliedCount += 1;
        }

        // 4. Stage durable inbox receipt (reusing Phase 10 `local_inbox` table).
        db.prepare(
          `INSERT INTO local_inbox (
             id, workspace_id, project_id, stream_id, change_sequence,
             record_id, collection_id, fingerprint, canonical_envelope,
             status, error_code, received_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'applied', NULL, ?, ?)
           ON CONFLICT (workspace_id, project_id, stream_id, change_sequence) DO UPDATE SET
             status = 'applied', updated_at = excluded.updated_at`,
        ).run(
          globalThis.crypto.randomUUID(),
          workspaceId,
          projectId,
          input.streamId,
          ch.sequence,
          ch.recordId,
          ch.collectionId,
          '0'.repeat(64),
          payloadJson,
          ch.committedAt,
          input.appliedAt,
        );
      }

      if (this.injectFaultBeforeCheckpoint?.()) {
        throw new Error('Injected fault before checkpoint advancement');
      }

      // 5. Advance checkpoint atomically inside the SAME transaction (`PULL-008`).
      db.prepare(
        `INSERT INTO local_sync_checkpoints (
           workspace_id, project_id, device_id, stream_id,
           cursor_sequence, execution_generation, status, recovery_reason, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'active', NULL, ?)
         ON CONFLICT (workspace_id, project_id, device_id, stream_id) DO UPDATE SET
           cursor_sequence = excluded.cursor_sequence,
           execution_generation = excluded.execution_generation,
           status = 'active',
           recovery_reason = NULL,
           updated_at = excluded.updated_at`,
      ).run(
        workspaceId,
        projectId,
        deviceId,
        input.streamId,
        input.nextCursorSequence,
        input.executionGeneration,
        input.appliedAt,
      );

      db.exec('COMMIT');
      return {
        committed: true,
        appliedCount,
        duplicateCount,
        skippedOlderCount,
        conflictsRecorded,
        checkpointAdvancedTo: input.nextCursorSequence,
      };
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore secondary rollback failure
      }
      return {
        committed: false,
        appliedCount: 0,
        duplicateCount: 0,
        skippedOlderCount: 0,
        conflictsRecorded: 0,
        checkpointAdvancedTo: input.expectedPreviousSequence,
        error: err instanceof Error ? err.message : 'Atomic pull commit failed.',
      };
    }
  }

  public listShadowRecords(): readonly AuthoritativeShadowRecord[] {
    const rows = this.dbProvider()
      .prepare('SELECT * FROM local_authoritative_records ORDER BY record_id ASC')
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      recordId: String(r['record_id']),
      collectionId: String(r['collection_id']),
      payload: parseJsonObj(r['payload']),
      serverRevision: String(r['server_revision']),
      schemaVersion: Number(r['schema_version']),
      lastChangeSequence: String(r['last_change_sequence']),
      deletedAt: r['deleted_at'] ? String(r['deleted_at']) : null,
      origin: String(r['origin']) as AuthoritativeShadowRecord['origin'],
      updatedAt: String(r['updated_at']),
    }));
  }

  public listLocalConflicts(): readonly LocalSyncConflictRecord[] {
    const rows = this.dbProvider()
      .prepare('SELECT * FROM local_sync_conflicts ORDER BY detected_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r['id']),
      recordId: String(r['record_id']),
      collectionId: String(r['collection_id']),
      serverRevision: String(r['server_revision']),
      localRevision: Number(r['local_revision']),
      conflictType: String(r['conflict_type']) as LocalSyncConflictRecord['conflictType'],
      serverPayload: r['server_payload'] ? parseJsonObj(r['server_payload']) : null,
      localPayload: r['local_payload'] ? parseJsonObj(r['local_payload']) : null,
      changeSequence: String(r['change_sequence']),
      status: String(r['status']) as LocalSyncConflictRecord['status'],
      detectedAt: String(r['detected_at']),
    }));
  }

  public markCheckpointRecoveryRequired(streamId: string, reason: string, updatedAt: string): void {
    const { workspaceId, projectId, deviceId } = this.adapter.scope;
    this.dbProvider()
      .prepare(
        `INSERT INTO local_sync_checkpoints (
           workspace_id, project_id, device_id, stream_id,
           cursor_sequence, status, recovery_reason, updated_at
         ) VALUES (?, ?, ?, ?, '0', 'recovery_required', ?, ?)
         ON CONFLICT (workspace_id, project_id, device_id, stream_id) DO UPDATE SET
           status = 'recovery_required',
           recovery_reason = excluded.recovery_reason,
           updated_at = excluded.updated_at`,
      )
      .run(workspaceId, projectId, deviceId, streamId, reason, updatedAt);
  }

  public stageSnapshotPage(manifest: SnapshotManifest, records: readonly SnapshotRecord[]): void {
    const db = this.dbProvider();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM local_snapshots WHERE snapshot_id<>?').run(manifest.snapshotId);
      const stmt = db.prepare(
        `INSERT INTO local_snapshots (
           snapshot_id, record_id, collection_id, payload, record_revision,
           schema_version, deleted_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (snapshot_id, record_id) DO UPDATE SET
           payload = excluded.payload,
           record_revision = excluded.record_revision,
           deleted_at = excluded.deleted_at,
           updated_at = excluded.updated_at`,
      );
      for (const r of records) {
        stmt.run(
          manifest.snapshotId,
          r.recordId,
          r.collectionId,
          JSON.stringify(r.payload),
          r.recordRevision,
          r.schemaVersion,
          r.deletedAt,
          r.updatedAt,
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }
  }

  public activateSnapshot(
    manifest: SnapshotManifest,
    executionGeneration: string,
    activatedAt: string,
  ): {
    readonly activated: boolean;
    readonly appliedCount: number;
    readonly preservedPendingCount: number;
    readonly conflictsRecorded: number;
  } {
    const db = this.dbProvider();
    const { workspaceId, projectId, deviceId } = this.adapter.scope;
    const boundary = parseScopedCursor(manifest.boundaryCursor);
    if (!boundary || boundary.workspaceId !== workspaceId || boundary.projectId !== projectId)
      throw new Error('Invalid snapshot scope.');
    const boundarySeq = boundary.sequence.toString();

    db.exec('BEGIN IMMEDIATE');
    try {
      const staged = db
        .prepare('SELECT * FROM local_snapshots WHERE snapshot_id = ?')
        .all(manifest.snapshotId) as Record<string, unknown>[];

      let appliedCount = 0;
      if (
        staged.length !== manifest.totalRecords ||
        !manifest.complete ||
        manifest.workspaceId !== workspaceId ||
        manifest.projectId !== projectId ||
        Date.parse(manifest.expiresAt) <= Date.parse(activatedAt)
      )
        throw new Error('Incomplete or expired snapshot.');
      // The authoritative feed includes tombstones. Never leave stale records visible
      // if the server omits a previously replicated ID or moves it across collections.
      const missing = db
        .prepare(
          `SELECT 1 FROM local_authoritative_records AS a
         WHERE NOT EXISTS (SELECT 1 FROM local_snapshots AS s WHERE s.snapshot_id=? AND s.record_id=a.record_id AND s.collection_id=a.collection_id) LIMIT 1`,
        )
        .get(manifest.snapshotId);
      if (missing) throw new Error('Snapshot missing authoritative record.');
      let preservedPendingCount = 0;
      let conflictsRecorded = 0;

      for (const row of staged) {
        const recordId = String(row['record_id']);
        const collectionId = String(row['collection_id']);
        const payloadJson = String(row['payload']);
        const serverRev = String(row['record_revision']);
        const schemaVersion = Number(row['schema_version']);
        const deletedAt = row['deleted_at'] ? String(row['deleted_at']) : null;

        const col = db
          .prepare('SELECT id FROM local_collections WHERE id = ? LIMIT 1')
          .get(collectionId) as { id: string } | undefined;
        if (!col) {
          db.prepare(
            `INSERT INTO local_collections (
               id, name, slug, schema_definition, schema_version, conflict_strategy, created_at, updated_at
             ) VALUES (?, ?, ?, '{}', ?, 'manual', ?, ?)`,
          ).run(
            collectionId,
            `Collection ${collectionId.slice(0, 6)}`,
            `col-${collectionId.slice(0, 12).toLowerCase()}`,
            schemaVersion,
            activatedAt,
            activatedAt,
          );
        }

        db.prepare(
          `INSERT INTO local_authoritative_records (
             record_id, collection_id, payload, server_revision, schema_version,
             last_change_sequence, deleted_at, origin, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 'snapshot_bootstrap', ?)
           ON CONFLICT (record_id) DO UPDATE SET
             payload = excluded.payload,
             server_revision = excluded.server_revision,
             last_change_sequence = excluded.last_change_sequence,
             deleted_at = excluded.deleted_at,
             schema_version = excluded.schema_version,
             origin = 'snapshot_bootstrap',
             updated_at = excluded.updated_at`,
        ).run(
          recordId,
          collectionId,
          payloadJson,
          serverRev,
          schemaVersion,
          boundarySeq,
          deletedAt,
          activatedAt,
        );

        const pending = db
          .prepare(
            `SELECT operation_id FROM local_outbox
             WHERE record_id = ? AND status IN ('pending', 'claimed', 'in_flight', 'retry_waiting', 'outcome_unknown', 'conflict')
             LIMIT 1`,
          )
          .get(recordId) as { operation_id: string } | undefined;

        if (pending) {
          preservedPendingCount += 1;
          const pendingLocal = db
            .prepare(
              'SELECT payload,local_revision,server_revision FROM local_records WHERE id=? AND collection_id=?',
            )
            .get(recordId, collectionId);
          if (!pendingLocal) throw new Error('Pending operation has no scoped record.');
          if (
            String(pendingLocal['server_revision']) !== serverRev &&
            !db
              .prepare(
                "SELECT 1 FROM local_sync_conflicts WHERE record_id=? AND server_revision=? AND status='open'",
              )
              .get(recordId, serverRev)
          ) {
            db.prepare(
              `INSERT INTO local_sync_conflicts(id,record_id,collection_id,server_revision,local_revision,conflict_type,server_payload,local_payload,change_sequence,status,detected_at) VALUES(?,?,?,?,?,?,?,?,?,'open',?)`,
            ).run(
              globalThis.crypto.randomUUID(),
              recordId,
              collectionId,
              serverRev,
              Number(pendingLocal['local_revision']),
              deletedAt ? 'delete_update' : 'concurrent_update',
              payloadJson,
              String(pendingLocal['payload']),
              boundarySeq,
              activatedAt,
            );
            conflictsRecorded += 1;
          }
          continue;
        }

        const numRev = Number.isSafeInteger(Number(serverRev)) ? Number(serverRev) : 0;
        db.prepare(
          `INSERT INTO local_records (
             id, collection_id, payload, local_revision, server_revision,
             schema_version, created_at, updated_at, deleted_at, last_operation_id
           ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT (id) DO UPDATE SET
             payload = excluded.payload,
             local_revision=local_records.local_revision+1,
             schema_version=excluded.schema_version,
             last_operation_id=NULL,
             server_revision = excluded.server_revision,
             deleted_at = excluded.deleted_at,
             updated_at = excluded.updated_at`,
        ).run(
          recordId,
          collectionId,
          payloadJson,
          numRev,
          schemaVersion,
          activatedAt,
          activatedAt,
          deletedAt,
        );
        appliedCount += 1;
      }

      db.prepare(
        `INSERT INTO local_sync_checkpoints (
           workspace_id, project_id, device_id, stream_id,
           cursor_sequence, execution_generation, status, recovery_reason, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'active', NULL, ?)
         ON CONFLICT (workspace_id, project_id, device_id, stream_id) DO UPDATE SET
           cursor_sequence = excluded.cursor_sequence,
           execution_generation = excluded.execution_generation,
           status = 'active',
           recovery_reason = NULL,
           updated_at = excluded.updated_at`,
      ).run(
        workspaceId,
        projectId,
        deviceId,
        manifest.streamId,
        boundarySeq,
        executionGeneration,
        activatedAt,
      );

      db.prepare('DELETE FROM local_snapshots WHERE snapshot_id = ?').run(manifest.snapshotId);
      db.exec('COMMIT');
      return { activated: true, appliedCount, preservedPendingCount, conflictsRecorded };
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }
  }
}
