import type { ReplicaDatabase, ReplicaOwner } from '../replica.js';
import type {
  InboxEntryRecord,
  InboxStatus,
  MutationContext,
  OutboxStatus,
  PersistentQueueStore,
  QueueErrorCategory,
  QueueEventRecord,
  QueueLeaseRecord,
  QueueOperationRecord,
  QueueTx,
} from '@synclab/core';

function mapOperation(row: Record<string, unknown>): QueueOperationRecord {
  return {
    operationId: String(row['operation_id']),
    collectionId: String(row['collection_id']),
    recordId: String(row['record_id']),
    operationType: String(row['operation_type']) as QueueOperationRecord['operationType'],
    protocolVersion: Number(row['protocol_version']),
    canonicalEnvelope: String(row['canonical_envelope']),
    fingerprint: String(row['fingerprint']),
    localSequence: Number(row['local_sequence']),
    predecessorOperationId: row['predecessor_operation_id']
      ? String(row['predecessor_operation_id'])
      : null,
    resultLocalRevision: Number(row['result_local_revision']),
    createdAt: String(row['created_at']),
    status: String(row['status']) as OutboxStatus,
    priority: Number(row['priority']),
    claimOwner: row['claim_owner'] ? String(row['claim_owner']) : null,
    leaseId: row['lease_id'] ? String(row['lease_id']) : null,
    leaseExpiresAt: row['lease_expires_at'] ? String(row['lease_expires_at']) : null,
    fencingToken: Number(row['fencing_token']),
    dispatchAttemptCount: Number(row['dispatch_attempt_count']),
    nextEligibleAt: row['next_eligible_at'] ? String(row['next_eligible_at']) : null,
    lastErrorCode: row['last_error_code'] ? String(row['last_error_code']) : null,
    lastErrorCategory: row['last_error_category']
      ? (String(row['last_error_category']) as QueueErrorCategory)
      : null,
    lastTransitionAt: String(row['last_transition_at']),
    updatedAt: String(row['updated_at']),
  };
}

function mapLease(row: Record<string, unknown>): QueueLeaseRecord {
  let operationIds: string[] = [];
  try {
    const parsed: unknown = JSON.parse(String(row['operation_ids_json']));
    if (Array.isArray(parsed)) {
      operationIds = parsed.filter((v): v is string => typeof v === 'string');
    }
  } catch {
    operationIds = [];
  }
  return {
    leaseId: String(row['lease_id']),
    ownerId: String(row['owner_id']),
    fencingToken: Number(row['fencing_token']),
    operationIds,
    acquiredAt: String(row['acquired_at']),
    expiresAt: String(row['expires_at']),
    releasedAt: row['released_at'] ? String(row['released_at']) : null,
    status: String(row['status']) as QueueLeaseRecord['status'],
  };
}

function mapEvent(row: Record<string, unknown>): QueueEventRecord {
  return {
    id: String(row['id']),
    operationId: String(row['operation_id']),
    fromStatus: row['from_status'] ? (String(row['from_status']) as OutboxStatus) : null,
    toStatus: String(row['to_status']) as OutboxStatus,
    actor: String(row['actor']),
    fencingToken:
      row['fencing_token'] !== null && row['fencing_token'] !== undefined
        ? Number(row['fencing_token'])
        : null,
    reason: row['reason'] ? String(row['reason']) : null,
    createdAt: String(row['created_at']),
  };
}

function mapInbox(row: Record<string, unknown>): InboxEntryRecord {
  return {
    id: String(row['id']),
    workspaceId: String(row['workspace_id']),
    projectId: String(row['project_id']),
    streamId: String(row['stream_id']),
    changeSequence: String(row['change_sequence']),
    recordId: String(row['record_id']),
    collectionId: String(row['collection_id']),
    fingerprint: String(row['fingerprint']),
    canonicalEnvelope: String(row['canonical_envelope']),
    status: String(row['status']) as InboxStatus,
    errorCode: row['error_code'] ? String(row['error_code']) : null,
    receivedAt: String(row['received_at']),
    updatedAt: String(row['updated_at']),
  };
}

/**
 * Node.js SQLite durable `PersistentQueueStore` backed by `node:sqlite`.
 * Enforces `BEGIN IMMEDIATE` atomic claims, monotonic fencing tokens,
 * immutable envelope separation, transition audit events, and inbox deduplication.
 * Strictly server/Node/test-only — forbidden in browser bundles.
 */
export class NodeSqliteQueueStore implements PersistentQueueStore {
  constructor(
    private readonly adapter: ReplicaOwner,
    private readonly dbProvider: () => ReplicaDatabase,
    private readonly activeBatchesOnly = false,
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

  public runAtomic<T>(fn: (tx: QueueTx) => T): T {
    const db = this.dbProvider();
    db.exec('BEGIN IMMEDIATE');
    try {
      const tx: QueueTx = {
        listOperations: () => {
          // Include direct receipt dependencies so topological selection can
          // distinguish a committed predecessor from a missing operation.
          if (this.activeBatchesOnly)
            return db
              .prepare(
                `WITH active AS (
            SELECT * FROM local_outbox WHERE status IN ('pending','claimed','in_flight','retry_waiting','outcome_unknown','conflict'))
            SELECT * FROM active UNION ALL SELECT * FROM local_outbox
            WHERE status IN ('acknowledged','rejected','dead_letter')
              AND operation_id IN (SELECT predecessor_operation_id FROM active)
            ORDER BY local_sequence`,
              )
              .all()
              .map(mapOperation);
          const rows = db
            .prepare('SELECT * FROM local_outbox ORDER BY local_sequence ASC')
            .all() as Record<string, unknown>[];
          return rows.map(mapOperation);
        },
        getOperation: (operationId) => {
          const row = db
            .prepare('SELECT * FROM local_outbox WHERE operation_id = ? LIMIT 1')
            .get(operationId) as Record<string, unknown> | undefined;
          return row ? mapOperation(row) : null;
        },
        updateOperationDelivery: (operationId, patch) => {
          // Deliberately updates ONLY mutable delivery columns — never immutable envelope fields (QUE-003).
          const existing = db
            .prepare('SELECT priority FROM local_outbox WHERE operation_id = ? LIMIT 1')
            .get(operationId) as { priority: number } | undefined;
          if (!existing) throw new Error(`Operation not found: ${operationId}`);
          const nextPriority = patch.priority ?? Number(existing.priority);

          db.prepare(
            `UPDATE local_outbox SET
               status = ?,
               priority = ?,
               claim_owner = ?,
               lease_id = ?,
               lease_expires_at = ?,
               fencing_token = ?,
               dispatch_attempt_count = ?,
               next_eligible_at = ?,
               last_error_code = ?,
               last_error_category = ?,
               last_transition_at = ?,
               updated_at = ?
             WHERE operation_id = ?`,
          ).run(
            patch.status,
            nextPriority,
            patch.claimOwner,
            patch.leaseId,
            patch.leaseExpiresAt,
            patch.fencingToken,
            patch.dispatchAttemptCount,
            patch.nextEligibleAt,
            patch.lastErrorCode,
            patch.lastErrorCategory,
            patch.lastTransitionAt,
            patch.updatedAt,
            operationId,
          );

          const updated = db
            .prepare('SELECT * FROM local_outbox WHERE operation_id = ? LIMIT 1')
            .get(operationId) as Record<string, unknown> | undefined;
          if (!updated) throw new Error(`Operation disappeared: ${operationId}`);
          return mapOperation(updated);
        },
        insertQueueEvent: (event) => {
          db.prepare(
            `INSERT INTO local_queue_events (
               id, operation_id, from_status, to_status, actor, fencing_token, reason, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            event.id,
            event.operationId,
            event.fromStatus,
            event.toStatus,
            event.actor,
            event.fencingToken,
            event.reason,
            event.createdAt,
          );
        },
        nextFencingToken: () => {
          db.prepare(
            'UPDATE local_fencing_state SET last_token = last_token + 1 WHERE id = 1',
          ).run();
          const row = db
            .prepare('SELECT last_token FROM local_fencing_state WHERE id = 1')
            .get() as { last_token: number };
          return Number(row.last_token);
        },
        insertLease: (lease) => {
          db.prepare(
            `INSERT INTO local_leases (
               lease_id, owner_id, fencing_token, operation_ids_json,
               acquired_at, expires_at, released_at, status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            lease.leaseId,
            lease.ownerId,
            lease.fencingToken,
            JSON.stringify(lease.operationIds),
            lease.acquiredAt,
            lease.expiresAt,
            lease.releasedAt,
            lease.status,
          );
        },
        getLease: (leaseId) => {
          const row = db
            .prepare('SELECT * FROM local_leases WHERE lease_id = ? LIMIT 1')
            .get(leaseId) as Record<string, unknown> | undefined;
          return row ? mapLease(row) : null;
        },
        listActiveLeases: () => {
          const rows = db
            .prepare(
              `SELECT * FROM local_leases WHERE status = 'active' ORDER BY fencing_token ASC`,
            )
            .all() as Record<string, unknown>[];
          return rows.map(mapLease);
        },
        updateLease: (leaseId, patch) => {
          const current = db
            .prepare('SELECT * FROM local_leases WHERE lease_id = ? LIMIT 1')
            .get(leaseId) as Record<string, unknown> | undefined;
          if (!current) throw new Error(`Lease not found: ${leaseId}`);

          const nextExpires = patch.expiresAt ?? String(current['expires_at']);
          const nextReleased =
            patch.releasedAt !== undefined
              ? patch.releasedAt
              : current['released_at']
                ? String(current['released_at'])
                : null;
          const nextStatus = patch.status ?? String(current['status']);

          db.prepare(
            `UPDATE local_leases SET expires_at = ?, released_at = ?, status = ?
             WHERE lease_id = ?`,
          ).run(nextExpires, nextReleased, nextStatus, leaseId);

          const updated = db
            .prepare('SELECT * FROM local_leases WHERE lease_id = ? LIMIT 1')
            .get(leaseId) as Record<string, unknown> | undefined;
          if (!updated) throw new Error(`Lease disappeared: ${leaseId}`);
          return mapLease(updated);
        },
        findInboxByStreamSeq: (workspaceId, projectId, streamId, changeSequence) => {
          const row = db
            .prepare(
              `SELECT * FROM local_inbox
               WHERE workspace_id = ? AND project_id = ? AND stream_id = ? AND change_sequence = ?
               LIMIT 1`,
            )
            .get(workspaceId, projectId, streamId, changeSequence) as
            Record<string, unknown> | undefined;
          return row ? mapInbox(row) : null;
        },
        getInboxEntry: (id) => {
          const row = db.prepare('SELECT * FROM local_inbox WHERE id = ? LIMIT 1').get(id) as
            Record<string, unknown> | undefined;
          return row ? mapInbox(row) : null;
        },
        insertInboxEntry: (entry) => {
          db.prepare(
            `INSERT INTO local_inbox (
               id, workspace_id, project_id, stream_id, change_sequence,
               record_id, collection_id, fingerprint, canonical_envelope,
               status, error_code, received_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            entry.id,
            entry.workspaceId,
            entry.projectId,
            entry.streamId,
            entry.changeSequence,
            entry.recordId,
            entry.collectionId,
            entry.fingerprint,
            entry.canonicalEnvelope,
            entry.status,
            entry.errorCode,
            entry.receivedAt,
            entry.updatedAt,
          );
        },
        updateInboxStatus: (id, status, errorCode, updatedAt) => {
          db.prepare(
            `UPDATE local_inbox SET status = ?, error_code = ?, updated_at = ? WHERE id = ?`,
          ).run(status, errorCode, updatedAt, id);
          const row = db.prepare('SELECT * FROM local_inbox WHERE id = ? LIMIT 1').get(id) as
            Record<string, unknown> | undefined;
          if (!row) throw new Error(`Inbox entry disappeared: ${id}`);
          return mapInbox(row);
        },
        listInboxEntries: () => {
          const rows = db
            .prepare('SELECT * FROM local_inbox ORDER BY received_at ASC')
            .all() as Record<string, unknown>[];
          return rows.map(mapInbox);
        },
      };

      const result = fn(tx);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore secondary rollback failure
      }
      throw err;
    }
  }

  public listPage(limit: number, offset: number): QueueOperationRecord[] {
    return this.dbProvider()
      .prepare('SELECT * FROM local_outbox ORDER BY local_sequence LIMIT ? OFFSET ?')
      .all(limit, offset)
      .map(mapOperation);
  }
  public listActiveOperations(): QueueOperationRecord[] {
    return this.dbProvider()
      .prepare(
        "SELECT * FROM local_outbox WHERE status IN ('pending','claimed','in_flight','retry_waiting','outcome_unknown','conflict') ORDER BY local_sequence",
      )
      .all()
      .map(mapOperation);
  }
  public listOperations(): QueueOperationRecord[] {
    const rows = this.dbProvider()
      .prepare('SELECT * FROM local_outbox ORDER BY local_sequence ASC')
      .all() as Record<string, unknown>[];
    return rows.map(mapOperation);
  }

  public getOperation(operationId: string): QueueOperationRecord | null {
    const row = this.dbProvider()
      .prepare('SELECT * FROM local_outbox WHERE operation_id = ? LIMIT 1')
      .get(operationId) as Record<string, unknown> | undefined;
    return row ? mapOperation(row) : null;
  }

  public listLeases(): QueueLeaseRecord[] {
    const rows = this.dbProvider()
      .prepare('SELECT * FROM local_leases ORDER BY fencing_token DESC')
      .all() as Record<string, unknown>[];
    return rows.map(mapLease);
  }

  public listEvents(limit = 100): QueueEventRecord[] {
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
    const rows = this.dbProvider()
      .prepare('SELECT * FROM local_queue_events ORDER BY created_at DESC LIMIT ?')
      .all(safeLimit) as Record<string, unknown>[];
    return rows.map(mapEvent);
  }

  public listInboxEntries(): InboxEntryRecord[] {
    const rows = this.dbProvider()
      .prepare('SELECT * FROM local_inbox ORDER BY received_at ASC')
      .all() as Record<string, unknown>[];
    return rows.map(mapInbox);
  }
}
