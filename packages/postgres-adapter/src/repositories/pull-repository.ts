import { randomUUID } from 'node:crypto';
import {
  formatScopedCursor,
  type ChangeEnvelopeV1,
  type SnapshotManifest,
  type SnapshotRecord,
} from '@synclab/protocol';
import type { PostgresClientManager } from '../client.js';
import { withTransaction } from '../transactions.js';

export interface PullChangesResult {
  readonly status: 'ok' | 'resync_required';
  readonly reason?: 'CURSOR_EXPIRED' | 'CHECKPOINT_INVALID';
  readonly changes: readonly ChangeEnvelopeV1[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface SnapshotPageResult {
  readonly manifest: SnapshotManifest;
  readonly records: readonly SnapshotRecord[];
  readonly nextAfterRecordId: SnapshotRecord['recordId'] | null;
  readonly hasMore: boolean;
}

/**
 * Bounded, tenant-scoped PostgreSQL incremental change-stream and snapshot bootstrap repository.
 * Uses `limit + 1` cursor pagination — NEVER `OFFSET` (`PULL-005`).
 */
export class PostgresPullRepository {
  constructor(private readonly clientManager: PostgresClientManager) {}

  public async isActiveDevice(
    workspaceId: string,
    projectId: string,
    deviceId: string,
  ): Promise<boolean> {
    const conn = await this.clientManager.connect();
    try {
      const result = await conn.query(
        "SELECT 1 FROM public.devices WHERE workspace_id=$1 AND project_id=$2 AND id=$3 AND status='active'",
        [workspaceId, projectId, deviceId],
      );
      return result.rowCount === 1;
    } finally {
      conn.release();
    }
  }

  public async pullChanges(
    workspaceId: string,
    projectId: string,
    afterSequence: bigint,
    limit: number,
  ): Promise<PullChangesResult> {
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));

    return withTransaction(
      this.clientManager,
      { isolation: 'repeatable read', readOnly: true, statementTimeoutMs: 10_000 },
      async (tx) => {
        const cursorState = await tx.query<{
          last_sequence: string;
          min_retained_sequence: string;
        }>(
          `SELECT last_sequence::text, min_retained_sequence::text
           FROM public.project_change_cursors
           WHERE workspace_id = $1::uuid AND project_id = $2::uuid
           LIMIT 1`,
          [workspaceId, projectId],
        );

        const highWater = cursorState.rows[0] ? BigInt(cursorState.rows[0].last_sequence) : 0n;
        const minRetained = cursorState.rows[0]
          ? BigInt(cursorState.rows[0].min_retained_sequence)
          : 0n;

        if (afterSequence > highWater) {
          return {
            status: 'resync_required',
            reason: 'CHECKPOINT_INVALID',
            changes: [],
            nextCursor: null,
            hasMore: false,
          };
        }

        if (minRetained > 0n && afterSequence < minRetained) {
          return {
            status: 'resync_required',
            reason: 'CURSOR_EXPIRED',
            changes: [],
            nextCursor: null,
            hasMore: false,
          };
        }

        const res = await tx.query<Record<string, unknown>>(
          `SELECT sequence::text, collection_id, record_id, operation_id,
                  change_type, record_revision::text, schema_version, payload, committed_at
           FROM public.change_log
           WHERE workspace_id = $1::uuid AND project_id = $2::uuid
             AND sequence > $3::bigint
           ORDER BY change_log.sequence ASC
           LIMIT $4`,
          [workspaceId, projectId, afterSequence.toString(10), safeLimit + 1],
        );

        const hasMore = res.rows.length > safeLimit;
        const slice = hasMore ? res.rows.slice(0, safeLimit) : res.rows;

        const changes: ChangeEnvelopeV1[] = slice.map((r) => {
          const rawType = String(r['change_type']);
          const changeType: ChangeEnvelopeV1['changeType'] =
            rawType === 'insert' ? 'create' : rawType === 'delete' ? 'delete' : 'update';
          return {
            sequence: String(r['sequence']),
            collectionId: String(r['collection_id']) as ChangeEnvelopeV1['collectionId'],
            recordId: String(r['record_id']) as ChangeEnvelopeV1['recordId'],
            operationId: String(
              r['operation_id'] ?? randomUUID(),
            ) as ChangeEnvelopeV1['operationId'],
            changeType,
            recordRevision: String(r['record_revision']),
            schemaVersion: Number(r['schema_version']),
            payload:
              changeType === 'delete'
                ? null
                : typeof r['payload'] === 'object' &&
                    r['payload'] !== null &&
                    !Array.isArray(r['payload'])
                  ? (r['payload'] as Record<string, unknown>)
                  : {},
            committedAt:
              r['committed_at'] instanceof Date
                ? r['committed_at'].toISOString()
                : String(r['committed_at']),
          };
        });

        const lastSeq =
          changes.length > 0
            ? (changes[changes.length - 1]?.sequence ?? afterSequence.toString(10))
            : highWater.toString(10);

        return {
          status: 'ok',
          changes,
          nextCursor: formatScopedCursor(workspaceId, projectId, lastSeq),
          hasMore,
        };
      },
    );
  }

  public async readSnapshotPage(
    workspaceId: string,
    projectId: string,
    streamId: string,
    actorId: string,
    snapshotId: string | undefined,
    afterRecordId: string | undefined,
    limit: number,
  ): Promise<SnapshotPageResult | null> {
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
    return withTransaction(
      this.clientManager,
      { isolation: 'repeatable read', readOnly: false, statementTimeoutMs: 15_000 },
      async (tx) => {
        const cursorRow = await tx.query<{ last_sequence: string }>(
          `SELECT last_sequence::text
           FROM public.project_change_cursors
           WHERE workspace_id = $1::uuid AND project_id = $2::uuid
           LIMIT 1`,
          [workspaceId, projectId],
        );
        const boundarySeq = cursorRow.rows[0]?.last_sequence ?? '0';

        let manifestRow:
          | {
              snapshot_id: string;
              boundary_sequence: string;
              total_records: number;
              created_at: Date | string;
              expires_at: Date | string;
            }
          | undefined;

        if (snapshotId) {
          const existing = await tx.query<{
            snapshot_id: string;
            boundary_sequence: string;
            total_records: number;
            created_at: Date | string;
            expires_at: Date | string;
          }>(
            `SELECT snapshot_id, boundary_sequence::text, total_records, created_at, expires_at
             FROM public.sync_snapshots
             WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND snapshot_id = $3::uuid
               AND expires_at > now() AND stream_id=$4 AND created_by=$5::uuid AND complete
             LIMIT 1`,
            [workspaceId, projectId, snapshotId, streamId, actorId],
          );
          manifestRow = existing.rows[0];
          // Each page runs in its own consistent transaction. Never mix pages across commits.
          if (!manifestRow || manifestRow.boundary_sequence !== boundarySeq) return null;
        }

        if (!manifestRow) {
          const countRes = await tx.query<{ cnt: string }>(
            `SELECT count(*)::text AS cnt
             FROM public.records
             WHERE workspace_id = $1::uuid AND project_id = $2::uuid`,
            [workspaceId, projectId],
          );
          const total = Number(countRes.rows[0]?.cnt ?? 0);
          const newId = randomUUID();
          const inserted = await tx.query<{
            snapshot_id: string;
            boundary_sequence: string;
            total_records: number;
            created_at: Date | string;
            expires_at: Date | string;
          }>(
            `INSERT INTO public.sync_snapshots (
               snapshot_id, workspace_id, project_id, stream_id,
               boundary_sequence, total_records, created_by, complete
             ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::bigint, $6, $7::uuid, true)
             RETURNING snapshot_id, boundary_sequence::text, total_records, created_at, expires_at`,
            [newId, workspaceId, projectId, streamId, boundarySeq, total, actorId],
          );
          manifestRow = inserted.rows[0];
          if (!manifestRow) throw new Error('Snapshot could not be created.');
        }

        const recRes = await tx.query<Record<string, unknown>>(
          `SELECT collection_id, id, revision::text, schema_version, payload, deleted_at, updated_at
           FROM public.records
           WHERE workspace_id = $1::uuid AND project_id = $2::uuid
             AND ($3::uuid IS NULL OR id > $3::uuid)
           ORDER BY id ASC
           LIMIT $4`,
          [workspaceId, projectId, afterRecordId ?? null, safeLimit + 1],
        );

        const hasMore = recRes.rows.length > safeLimit;
        const slice = hasMore ? recRes.rows.slice(0, safeLimit) : recRes.rows;

        const records: SnapshotRecord[] = slice.map((r) => ({
          collectionId: String(r['collection_id']) as SnapshotRecord['collectionId'],
          recordId: String(r['id']) as SnapshotRecord['recordId'],
          recordRevision: String(r['revision']),
          schemaVersion: Number(r['schema_version']),
          payload:
            typeof r['payload'] === 'object' &&
            r['payload'] !== null &&
            !Array.isArray(r['payload'])
              ? (r['payload'] as Record<string, unknown>)
              : {},
          deletedAt: r['deleted_at']
            ? r['deleted_at'] instanceof Date
              ? r['deleted_at'].toISOString()
              : String(r['deleted_at'])
            : null,
          updatedAt:
            r['updated_at'] instanceof Date
              ? r['updated_at'].toISOString()
              : String(r['updated_at']),
        }));

        const manifest: SnapshotManifest = {
          snapshotId: manifestRow.snapshot_id,
          workspaceId: workspaceId as SnapshotManifest['workspaceId'],
          projectId: projectId as SnapshotManifest['projectId'],
          streamId: streamId as SnapshotManifest['streamId'],
          boundaryCursor: formatScopedCursor(workspaceId, projectId, manifestRow.boundary_sequence),
          totalRecords: Number(manifestRow.total_records),
          createdAt:
            manifestRow.created_at instanceof Date
              ? manifestRow.created_at.toISOString()
              : String(manifestRow.created_at),
          expiresAt:
            manifestRow.expires_at instanceof Date
              ? manifestRow.expires_at.toISOString()
              : String(manifestRow.expires_at),
          complete: true,
        };

        return {
          manifest,
          records,
          nextAfterRecordId:
            hasMore && records.length > 0 ? (records[records.length - 1]?.recordId ?? null) : null,
          hasMore,
        };
      },
    );
  }

  public async acknowledgeCheckpoint(
    workspaceId: string,
    projectId: string,
    deviceId: string,
    streamId: string,
    sequence: bigint,
  ): Promise<void> {
    await this.clientManager.query(
      `INSERT INTO public.sync_checkpoints (
         workspace_id, project_id, device_id, stream_id,
         last_acknowledged_sequence, protocol_version, updated_at, last_successful_sync_at
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::bigint, 1, now(), now())
       ON CONFLICT (workspace_id, project_id, device_id, stream_id) DO UPDATE SET
         last_acknowledged_sequence = GREATEST(
           public.sync_checkpoints.last_acknowledged_sequence,
           excluded.last_acknowledged_sequence
         ),
         updated_at = now(),
         last_successful_sync_at = now()`,
      [workspaceId, projectId, deviceId, streamId, sequence.toString(10)],
    );
  }
}
