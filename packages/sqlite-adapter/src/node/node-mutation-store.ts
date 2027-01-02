import type { ReplicaDatabase, ReplicaOwner } from '../replica.js';
import type {
  AtomicMutationTx,
  FaultInjectionPoint,
  LocalMutationStore,
  MutationContext,
  OutboxEntry,
  RecordVersionEntry,
} from '@synclab/core';
import type { JsonObject, LocalCollection, LocalRecord } from '@synclab/storage-contracts';

function parseJsonObject(raw: unknown): JsonObject {
  if (typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as JsonObject)
      : {};
  } catch {
    return {};
  }
}

function mapRecord(row: Record<string, unknown>): LocalRecord {
  return {
    id: String(row['id']),
    collectionId: String(row['collection_id']),
    payload: parseJsonObject(row['payload']),
    localRevision: Number(row['local_revision']),
    serverRevision: Number(row['server_revision']),
    schemaVersion: Number(row['schema_version']),
    createdAt: String(row['created_at']),
    updatedAt: String(row['updated_at']),
    deletedAt: row['deleted_at'] ? String(row['deleted_at']) : null,
    lastOperationId: row['last_operation_id'] ? String(row['last_operation_id']) : null,
  };
}

function mapOutbox(row: Record<string, unknown>): OutboxEntry {
  return {
    operationId: String(row['operation_id']),
    collectionId: String(row['collection_id']),
    recordId: String(row['record_id']),
    operationType: String(row['operation_type']) as OutboxEntry['operationType'],
    protocolVersion: Number(row['protocol_version']),
    canonicalEnvelope: String(row['canonical_envelope']),
    fingerprint: String(row['fingerprint']),
    localSequence: Number(row['local_sequence']),
    predecessorOperationId: row['predecessor_operation_id']
      ? String(row['predecessor_operation_id'])
      : null,
    status: String(row['status']) as OutboxEntry['status'],
    resultLocalRevision: Number(row['result_local_revision']),
    createdAt: String(row['created_at']),
  };
}

export class NodeSqliteMutationStore implements LocalMutationStore {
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

  public runAtomic<T>(
    fn: (tx: AtomicMutationTx) => T,
    options?: { readonly faultInjection?: FaultInjectionPoint },
  ): T {
    const db = this.dbProvider();
    const fault = options?.faultInjection;

    db.exec('BEGIN IMMEDIATE');
    try {
      const tx: AtomicMutationTx = {
        getCollection: (id) => {
          const row = db.prepare('SELECT * FROM local_collections WHERE id = ? LIMIT 1').get(id) as
            Record<string, unknown> | undefined;
          if (!row) return null;
          return {
            id: String(row['id']),
            name: String(row['name']),
            slug: String(row['slug']),
            schemaDefinition: parseJsonObject(row['schema_definition']),
            schemaVersion: Number(row['schema_version']),
            conflictStrategy: String(
              row['conflict_strategy'],
            ) as LocalCollection['conflictStrategy'],
            createdAt: String(row['created_at']),
            updatedAt: String(row['updated_at']),
            archivedAt: row['archived_at'] ? String(row['archived_at']) : null,
          };
        },
        getRecord: (id) => {
          const row = db.prepare('SELECT * FROM local_records WHERE id = ? LIMIT 1').get(id) as
            Record<string, unknown> | undefined;
          return row ? mapRecord(row) : null;
        },
        getOutboxEntry: (operationId) => {
          const row = db
            .prepare('SELECT * FROM local_outbox WHERE operation_id = ? LIMIT 1')
            .get(operationId) as Record<string, unknown> | undefined;
          return row ? mapOutbox(row) : null;
        },
        nextLocalSequence: () => {
          db.prepare(
            'UPDATE local_sequence_state SET last_sequence = last_sequence + 1 WHERE id = 1',
          ).run();
          const row = db
            .prepare('SELECT last_sequence FROM local_sequence_state WHERE id = 1')
            .get() as { last_sequence: number };
          return Number(row.last_sequence);
        },
        resolveConcurrentUpdate: (conflictId, record, revision, now) => {
          const match = db
            .prepare(
              `SELECT c.id FROM local_sync_conflicts c
            JOIN local_authoritative_records s ON c.record_id=s.record_id AND c.collection_id=s.collection_id
            WHERE c.id=? AND c.status='open' AND c.conflict_type='concurrent_update'
            AND c.record_id=? AND c.collection_id=? AND c.local_revision=? AND c.server_revision=?
            AND s.server_revision=c.server_revision AND s.deleted_at IS NULL`,
            )
            .get(
              conflictId,
              record.id,
              record.collectionId,
              record.localRevision,
              String(revision),
            );
          const active = db
            .prepare(
              `SELECT operation_id,status FROM local_outbox WHERE record_id=? AND status NOT IN ('acknowledged','rejected','dead_letter') LIMIT 2`,
            )
            .all(record.id);
          const op = active[0];
          if (
            !match ||
            active.length !== 1 ||
            !op ||
            !record.lastOperationId ||
            op['operation_id'] !== record.lastOperationId ||
            (op['status'] !== 'conflict' && op['status'] !== 'pending')
          )
            return false;
          db.prepare(
            "UPDATE local_outbox SET status='rejected',last_error_code='SUPERSEDED_BY_RESOLUTION',last_transition_at=?,updated_at=? WHERE operation_id=?",
          ).run(now, now, record.lastOperationId);
          db.prepare(
            `INSERT INTO local_queue_events(id,operation_id,from_status,to_status,actor,reason,created_at)
            VALUES (?,?,?,'rejected','resolution','Superseded by manual resolution',?)`,
          ).run(crypto.randomUUID(), record.lastOperationId, op['status'], now);
          db.prepare(
            "UPDATE local_sync_conflicts SET status='resolved' WHERE record_id=? AND local_revision=? AND status='open'",
          ).run(record.id, record.localRevision);
          return true;
        },
        upsertRecord: (record) => {
          if (fault === 'before-record') throw new Error('Injected fault: before-record');
          db.prepare(
            `INSERT INTO local_records (
               id, collection_id, payload, local_revision, server_revision,
               schema_version, created_at, updated_at, deleted_at, last_operation_id
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET
               payload = excluded.payload,
               local_revision = excluded.local_revision,
               server_revision = excluded.server_revision,
               schema_version = excluded.schema_version,
               updated_at = excluded.updated_at,
               deleted_at = excluded.deleted_at,
               last_operation_id = excluded.last_operation_id`,
          ).run(
            record.id,
            record.collectionId,
            JSON.stringify(record.payload),
            record.localRevision,
            record.serverRevision,
            record.schemaVersion,
            record.createdAt,
            record.updatedAt,
            record.deletedAt,
            record.lastOperationId,
          );
          if (fault === 'after-record') throw new Error('Injected fault: after-record');
        },
        insertVersion: (version) => {
          db.prepare(
            `INSERT INTO local_record_versions (
               id, record_id, local_revision, payload_snapshot,
               schema_version, change_type, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            version.id,
            version.recordId,
            version.localRevision,
            JSON.stringify(version.payloadSnapshot),
            version.schemaVersion,
            version.changeType,
            version.createdAt,
          );
          if (fault === 'after-version') throw new Error('Injected fault: after-version');
        },
        insertOutbox: (entry) => {
          if (fault === 'before-outbox') throw new Error('Injected fault: before-outbox');
          db.prepare(
            `INSERT INTO local_outbox (
               operation_id, collection_id, record_id, operation_type, protocol_version,
               canonical_envelope, fingerprint, local_sequence, predecessor_operation_id,
               status, result_local_revision, created_at,
               priority, fencing_token, dispatch_attempt_count, last_transition_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, 10, 0, 0, ?, ?)`,
          ).run(
            entry.operationId,
            entry.collectionId,
            entry.recordId,
            entry.operationType,
            entry.protocolVersion,
            entry.canonicalEnvelope,
            entry.fingerprint,
            entry.localSequence,
            entry.predecessorOperationId,
            entry.resultLocalRevision,
            entry.createdAt,
            entry.createdAt,
            entry.createdAt,
          );
          if (fault === 'after-outbox') throw new Error('Injected fault: after-outbox');
        },
      };

      const result = fn(tx);
      if (fault === 'before-commit') throw new Error('Injected fault: before-commit');
      db.exec('COMMIT');

      if (fault === 'after-commit-lost-response') {
        throw new Error('Injected fault: after-commit-lost-response');
      }
      return result;
    } catch (err) {
      if (fault !== 'after-commit-lost-response') {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Ignore secondary rollback failure
        }
      }
      throw err;
    }
  }

  public getOutboxEntry(operationId: string): OutboxEntry | null {
    const row = this.dbProvider()
      .prepare('SELECT * FROM local_outbox WHERE operation_id = ? LIMIT 1')
      .get(operationId) as Record<string, unknown> | undefined;
    return row ? mapOutbox(row) : null;
  }

  public getRecord(recordId: string): LocalRecord | null {
    const row = this.dbProvider()
      .prepare('SELECT * FROM local_records WHERE id = ? LIMIT 1')
      .get(recordId) as Record<string, unknown> | undefined;
    return row ? mapRecord(row) : null;
  }

  public listOutbox(): OutboxEntry[] {
    const rows = this.dbProvider()
      .prepare('SELECT * FROM local_outbox ORDER BY local_sequence ASC')
      .all() as Record<string, unknown>[];
    return rows.map(mapOutbox);
  }

  public listRecordHistory(recordId: string): RecordVersionEntry[] {
    const rows = this.dbProvider()
      .prepare(
        'SELECT * FROM local_record_versions WHERE record_id = ? ORDER BY local_revision ASC',
      )
      .all(recordId) as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row['id']),
      recordId: String(row['record_id']),
      localRevision: Number(row['local_revision']),
      payloadSnapshot: parseJsonObject(row['payload_snapshot']),
      schemaVersion: Number(row['schema_version']),
      changeType: String(row['change_type']) as RecordVersionEntry['changeType'],
      createdAt: String(row['created_at']),
    }));
  }

  public listRecords(
    collectionId: string,
    options?: { readonly includeDeleted?: boolean; limit?: number; offset?: number },
  ): LocalRecord[] {
    const includeDeleted = options?.includeDeleted ?? false;
    const sql = includeDeleted
      ? 'SELECT * FROM local_records WHERE collection_id = ? ORDER BY updated_at DESC'
      : 'SELECT * FROM local_records WHERE collection_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC';
    const rows = this.dbProvider()
      .prepare(sql + ', id ASC LIMIT ? OFFSET ?')
      .all(collectionId, options?.limit ?? -1, options?.offset ?? 0);
    return rows.map(mapRecord);
  }
}
