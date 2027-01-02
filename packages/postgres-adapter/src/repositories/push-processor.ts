import { randomUUID } from 'node:crypto';
import type { OperationAcknowledgement, OperationEnvelopeV1 } from '@synclab/protocol';
import { StorageError } from '@synclab/storage-contracts';
import type { PostgresClientManager } from '../client.js';
import { nextProjectChangeSequence, withTransaction } from '../transactions.js';

export interface AuthoritativeReceiptRow {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly operationId: string;
  readonly deviceId: string | null;
  readonly actorId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly operationFingerprint: string;
  readonly outcome: 'applied' | 'conflict' | 'rejected';
  readonly resultingRevision: string | null;
  readonly changeLogSequence: string | null;
  readonly conflictId: string | null;
  readonly errorCode: string | null;
  readonly committedAt: string;
}

export interface ChangeLogEntryRow {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly sequence: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly operationId: string | null;
  readonly operationFingerprint: string | null;
  readonly changeType: 'insert' | 'update' | 'delete';
  readonly recordRevision: string;
  readonly schemaVersion: number;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly committedAt: string;
}

export interface ProcessOperationInput {
  readonly actorId: string;
  readonly envelope: OperationEnvelopeV1;
  readonly fingerprint: string;
  readonly dependsOnOperationId?: string;
}

interface ExistingReceiptDbRow {
  id: string;
  record_id: string;
  collection_id: string;
  operation_fingerprint: string;
  outcome: 'applied' | 'conflict' | 'rejected';
  resulting_revision: string | null;
  change_log_sequence: string | null;
  conflict_id: string | null;
  error_code: string | null;
}

interface ExistingRecordDbRow {
  id: string;
  revision: string;
  payload: Record<string, unknown>;
  deleted_at: Date | string | null;
}

function receiptToAck(
  operationId: OperationEnvelopeV1['operationId'],
  fingerprint: string,
  row: ExistingReceiptDbRow,
): OperationAcknowledgement {
  if (row.operation_fingerprint !== fingerprint) {
    return {
      operationId,
      status: 'rejected',
      errorCode: 'OPERATION_ID_REUSED',
      message: 'operationId was already committed with different immutable content.',
      receiptId: row.id,
    };
  }
  if (row.outcome === 'applied') {
    return {
      operationId,
      status: 'duplicate',
      originalResultRevision: row.resulting_revision ?? null,
      receiptId: row.id,
      ...(row.change_log_sequence ? { changeLogSequence: row.change_log_sequence } : {}),
      fingerprint,
    };
  }
  if (row.outcome === 'conflict') {
    return {
      operationId,
      status: 'conflict',
      conflictId: row.conflict_id ?? row.id,
      serverRevision: row.resulting_revision ?? '1',
      receiptId: row.id,
      fingerprint,
    };
  }
  return {
    operationId,
    status: 'rejected',
    errorCode: row.error_code ?? 'OPERATION_REJECTED',
    message: 'Operation was previously rejected authoritatively.',
    receiptId: row.id,
    fingerprint,
  };
}

async function recordSyncOperation(
  tx: { query: PostgresClientManager['query'] },
  input: {
    readonly envelope: OperationEnvelopeV1;
    readonly fingerprint: string;
    readonly status: 'applied' | 'conflicted' | 'rejected';
    readonly resultRevision: string | null;
    readonly errorCode: string | null;
    readonly processedAtIso: string;
  },
): Promise<void> {
  const { envelope, fingerprint, status, resultRevision, errorCode, processedAtIso } = input;
  const payloadObj = envelope.operation.type === 'delete' ? {} : envelope.operation.payload;
  const baseRevision =
    envelope.baseRevision !== null && /^\d+$/.test(envelope.baseRevision)
      ? envelope.baseRevision
      : null;
  await tx.query(
    `INSERT INTO public.sync_operations (
       operation_id, workspace_id, project_id, collection_id, record_id,
       device_id, operation_type, base_revision, payload, payload_hash,
       protocol_version, status, result_revision, received_at, processed_at, error_code
     ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
               $6::uuid, $7::public.operation_type, $8::bigint, $9::jsonb, $10,
               $11, $12::public.operation_status, $13::bigint, $14::timestamptz, $14::timestamptz, $15)
     ON CONFLICT (workspace_id, project_id, operation_id) DO NOTHING`,
    [
      envelope.operationId,
      envelope.workspaceId,
      envelope.projectId,
      envelope.collectionId,
      envelope.recordId,
      envelope.deviceId,
      envelope.operation.type,
      baseRevision,
      JSON.stringify(payloadObj),
      fingerprint,
      envelope.protocolVersion,
      status,
      resultRevision,
      processedAtIso,
      errorCode,
    ],
  );
}

/**
 * Authoritative PostgreSQL push processor (`PUSH-006`, `PUSH-010`, `PUSH-016`–`PUSH-020`).
 * Every operation executes inside ONE PostgreSQL transaction with row-level locking
 * (`SELECT ... FOR UPDATE`), commit-safe `change_log` sequencing, durable receipt
 * creation, and baseline concurrent duplicate protection.
 */
export class PostgresPushProcessor {
  constructor(private readonly clientManager: PostgresClientManager) {}

  public async processOperation(input: ProcessOperationInput): Promise<OperationAcknowledgement> {
    const { actorId, envelope, fingerprint, dependsOnOperationId } = input;
    const { workspaceId, projectId, collectionId, recordId, operationId, deviceId } = envelope;

    try {
      return await withTransaction(
        this.clientManager,
        { isolation: 'read committed', statementTimeoutMs: 10_000 },
        async (tx) => {
          // 1. Check durable receipt first (baseline authoritative idempotency, PUSH-010).
          const existingReceipt = await tx.query<ExistingReceiptDbRow>(
            `SELECT id, record_id, collection_id, operation_fingerprint, outcome,
                    resulting_revision::text, change_log_sequence::text, conflict_id, error_code
             FROM public.operation_receipts
             WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND operation_id = $3::uuid
             LIMIT 1`,
            [workspaceId, projectId, operationId],
          );
          if (existingReceipt.rows[0]) {
            return receiptToAck(operationId, fingerprint, existingReceipt.rows[0]);
          }

          // 2. Verify collection belongs strictly to (workspaceId, projectId) (PUSH-030).
          const colRes = await tx.query<{ id: string; schema_version: number }>(
            `SELECT id, schema_version
             FROM public.collections
             WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND id = $3::uuid
               AND archived_at IS NULL
             LIMIT 1`,
            [workspaceId, projectId, collectionId],
          );
          if (!colRes.rows[0]) {
            return {
              operationId,
              status: 'rejected',
              errorCode: 'COLLECTION_NOT_FOUND',
              message: 'Target collection does not exist or is archived in this project.',
            };
          }

          if (colRes.rows[0].schema_version !== envelope.schemaVersion) {
            return {
              operationId,
              status: 'rejected',
              errorCode: 'SCHEMA_VERSION_UNSUPPORTED',
              message: 'Collection schema version mismatch.',
            };
          }

          // 2.5. Verify device belongs strictly to (workspaceId, projectId) so
          // unregistered client UUIDs fail honestly instead of throwing a 23503 FK error
          // disguised as a retryable outage.
          const devRes = await tx.query<{ id: string }>(
            `SELECT id
             FROM public.devices
             WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND id = $3::uuid
               AND status = 'active'
             LIMIT 1 FOR SHARE`,
            [workspaceId, projectId, deviceId],
          );
          if (!devRes.rows[0]) {
            return {
              operationId,
              status: 'rejected',
              errorCode: 'DEVICE_NOT_REGISTERED',
              message:
                'Device is not registered in this project. Register a device in Device Studio before pushing.',
            };
          }

          // 3. Verify sequential offline dependency receipt if bound (PUSH-018).
          let effectiveBaseRevision: bigint | null =
            envelope.baseRevision !== null ? BigInt(envelope.baseRevision) : null;

          if (dependsOnOperationId) {
            const predRes = await tx.query<ExistingReceiptDbRow>(
              `SELECT id, record_id, collection_id, operation_fingerprint, outcome,
                      resulting_revision::text, change_log_sequence::text, conflict_id, error_code
               FROM public.operation_receipts
               WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND operation_id = $3::uuid
               LIMIT 1`,
              [workspaceId, projectId, dependsOnOperationId],
            );
            const pred = predRes.rows[0];
            if (!pred || pred.outcome !== 'applied') {
              return {
                operationId,
                status: 'dependency_blocked',
                predecessorOperationId: dependsOnOperationId as OperationEnvelopeV1['operationId'],
                reason: 'Predecessor operation has not been applied authoritatively.',
              };
            }
            if (pred.collection_id !== collectionId || pred.record_id !== recordId) {
              return {
                operationId,
                status: 'rejected',
                errorCode: 'DEPENDENCY_SCOPE_MISMATCH',
                message: 'Predecessor operation targets a different collection or record.',
              };
            }
            if (effectiveBaseRevision === null && pred.resulting_revision) {
              effectiveBaseRevision = BigInt(pred.resulting_revision);
            }
          }

          // 4. Lock target record row if it exists (`FOR UPDATE`).
          const recRes = await tx.query<ExistingRecordDbRow>(
            `SELECT id, revision::text, payload, deleted_at
             FROM public.records
             WHERE workspace_id = $1::uuid AND project_id = $2::uuid
               AND collection_id = $3::uuid AND id = $4::uuid
             FOR UPDATE`,
            [workspaceId, projectId, collectionId, recordId],
          );
          const current = recRes.rows[0] ?? null;

          const receiptId = randomUUID();
          const nowIso = new Date().toISOString();

          // 5. Execute authoritative create / update / delete tombstone.
          if (envelope.operation.type === 'create') {
            if (current) {
              const conflictId = randomUUID();
              await tx.query(
                `INSERT INTO public.sync_conflicts (
                   id, workspace_id, project_id, collection_id, record_id,
                   operation_id, device_id, conflict_type, base_revision, server_revision,
                   local_payload, remote_payload, status
                 ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
                           $6::uuid, $7::uuid, 'concurrent_update', NULL, $8::bigint,
                           $9::jsonb, $10::jsonb, 'open')`,
                [
                  conflictId,
                  workspaceId,
                  projectId,
                  collectionId,
                  recordId,
                  operationId,
                  deviceId,
                  current.revision,
                  JSON.stringify(envelope.operation.payload),
                  JSON.stringify(current.payload),
                ],
              );
              await tx.query(
                `INSERT INTO public.operation_receipts (
                   id, workspace_id, project_id, operation_id, device_id, actor_id,
                   collection_id, record_id, operation_fingerprint, outcome,
                   resulting_revision, conflict_id, committed_at
                 ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
                           $7::uuid, $8::uuid, $9, 'conflict', $10::bigint, $11::uuid, $12::timestamptz)`,
                [
                  receiptId,
                  workspaceId,
                  projectId,
                  operationId,
                  deviceId,
                  actorId,
                  collectionId,
                  recordId,
                  fingerprint,
                  current.revision,
                  conflictId,
                  nowIso,
                ],
              );
              await recordSyncOperation(tx, {
                envelope,
                fingerprint,
                status: 'conflicted',
                resultRevision: current.revision,
                errorCode: null,
                processedAtIso: nowIso,
              });
              return {
                operationId,
                status: 'conflict',
                conflictId,
                serverRevision: current.revision,
                receiptId,
                fingerprint,
              };
            }

            const newRev = '1';
            const payloadJson = JSON.stringify(envelope.operation.payload);
            await tx.query(
              `INSERT INTO public.records (
                 id, workspace_id, project_id, collection_id, payload,
                 revision, schema_version, created_by_device_id, updated_by_device_id,
                 last_operation_id, created_at, updated_at
               ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::jsonb,
                         $6::bigint, $7, $8::uuid, $8::uuid, $9::uuid, $10::timestamptz, $10::timestamptz)`,
              [
                recordId,
                workspaceId,
                projectId,
                collectionId,
                payloadJson,
                newRev,
                envelope.schemaVersion,
                deviceId,
                operationId,
                nowIso,
              ],
            );
            await tx.query(
              `INSERT INTO public.record_versions (
                 id, workspace_id, project_id, collection_id, record_id,
                 revision, payload_snapshot, operation_id, device_id, schema_version, change_type, created_at
               ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
                         $6::bigint, $7::jsonb, $8::uuid, $9::uuid, $10, 'insert', $11::timestamptz)`,
              [
                randomUUID(),
                workspaceId,
                projectId,
                collectionId,
                recordId,
                newRev,
                payloadJson,
                operationId,
                deviceId,
                envelope.schemaVersion,
                nowIso,
              ],
            );
            const changeSeq = await nextProjectChangeSequence(tx, workspaceId, projectId);
            await tx.query(
              `INSERT INTO public.change_log (
                 workspace_id, project_id, sequence, collection_id, record_id,
                 operation_id, operation_fingerprint, change_type, record_revision,
                 payload, schema_version, committed_at
               ) VALUES ($1::uuid, $2::uuid, $3::bigint, $4::uuid, $5::uuid,
                         $6::uuid, $7, 'insert', $8::bigint, $9::jsonb, $10, $11::timestamptz)`,
              [
                workspaceId,
                projectId,
                changeSeq,
                collectionId,
                recordId,
                operationId,
                fingerprint,
                newRev,
                payloadJson,
                envelope.schemaVersion,
                nowIso,
              ],
            );
            await tx.query(
              `INSERT INTO public.operation_receipts (
                 id, workspace_id, project_id, operation_id, device_id, actor_id,
                 collection_id, record_id, operation_fingerprint, outcome,
                 resulting_revision, change_log_sequence, committed_at
               ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
                         $7::uuid, $8::uuid, $9, 'applied', $10::bigint, $11::bigint, $12::timestamptz)`,
              [
                receiptId,
                workspaceId,
                projectId,
                operationId,
                deviceId,
                actorId,
                collectionId,
                recordId,
                fingerprint,
                newRev,
                changeSeq,
                nowIso,
              ],
            );
            await recordSyncOperation(tx, {
              envelope,
              fingerprint,
              status: 'applied',
              resultRevision: newRev,
              errorCode: null,
              processedAtIso: nowIso,
            });
            return {
              operationId,
              status: 'applied',
              resultRevision: newRev,
              receiptId,
              changeLogSequence: changeSeq,
              fingerprint,
            };
          }

          // Update or Delete require existing record.
          if (!current) {
            await recordSyncOperation(tx, {
              envelope,
              fingerprint,
              status: 'rejected',
              resultRevision: null,
              errorCode: 'RECORD_NOT_FOUND',
              processedAtIso: nowIso,
            });
            return {
              operationId,
              status: 'rejected',
              errorCode: 'RECORD_NOT_FOUND',
              message: 'Target record does not exist.',
            };
          }

          const currentRev = BigInt(current.revision);
          const expectedMismatch =
            effectiveBaseRevision !== null && effectiveBaseRevision !== currentRev;
          const isTombstoned = current.deleted_at !== null;

          if (expectedMismatch || isTombstoned) {
            const conflictId = randomUUID();
            const conflictType = isTombstoned ? 'delete_update' : 'concurrent_update';
            const localPayload =
              envelope.operation.type === 'update' ? envelope.operation.payload : null;
            await tx.query(
              `INSERT INTO public.sync_conflicts (
                 id, workspace_id, project_id, collection_id, record_id,
                 operation_id, device_id, conflict_type, base_revision, server_revision,
                 local_payload, remote_payload, status
               ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
                         $6::uuid, $7::uuid, $8::public.conflict_type, $9::bigint, $10::bigint,
                         $11::jsonb, $12::jsonb, 'open')`,
              [
                conflictId,
                workspaceId,
                projectId,
                collectionId,
                recordId,
                operationId,
                deviceId,
                conflictType,
                effectiveBaseRevision !== null ? effectiveBaseRevision.toString(10) : null,
                current.revision,
                localPayload ? JSON.stringify(localPayload) : null,
                JSON.stringify(current.payload),
              ],
            );
            await tx.query(
              `INSERT INTO public.operation_receipts (
                 id, workspace_id, project_id, operation_id, device_id, actor_id,
                 collection_id, record_id, operation_fingerprint, outcome,
                 resulting_revision, conflict_id, committed_at
               ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
                         $7::uuid, $8::uuid, $9, 'conflict', $10::bigint, $11::uuid, $12::timestamptz)`,
              [
                receiptId,
                workspaceId,
                projectId,
                operationId,
                deviceId,
                actorId,
                collectionId,
                recordId,
                fingerprint,
                current.revision,
                conflictId,
                nowIso,
              ],
            );
            await recordSyncOperation(tx, {
              envelope,
              fingerprint,
              status: 'conflicted',
              resultRevision: current.revision,
              errorCode: null,
              processedAtIso: nowIso,
            });
            return {
              operationId,
              status: 'conflict',
              conflictId,
              serverRevision: current.revision,
              receiptId,
              fingerprint,
            };
          }

          const nextRev = (currentRev + 1n).toString(10);
          const isDelete = envelope.operation.type === 'delete';
          const payloadObj =
            envelope.operation.type === 'update' ? envelope.operation.payload : current.payload;
          const payloadJson = JSON.stringify(payloadObj);
          const changeType = isDelete ? 'delete' : 'update';

          await tx.query(
            `UPDATE public.records SET
               payload = $5::jsonb,
               revision = $6::bigint,
               schema_version = $7,
               updated_by_device_id = $8::uuid,
               last_operation_id = $9::uuid,
               deleted_at = CASE WHEN $10 THEN $11::timestamptz ELSE NULL END,
               updated_at = $11::timestamptz
             WHERE workspace_id = $1::uuid AND project_id = $2::uuid
               AND collection_id = $3::uuid AND id = $4::uuid`,
            [
              workspaceId,
              projectId,
              collectionId,
              recordId,
              payloadJson,
              nextRev,
              envelope.schemaVersion,
              deviceId,
              operationId,
              isDelete,
              nowIso,
            ],
          );
          await tx.query(
            `INSERT INTO public.record_versions (
               id, workspace_id, project_id, collection_id, record_id,
               revision, payload_snapshot, operation_id, device_id, schema_version, change_type, created_at
             ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
                       $6::bigint, $7::jsonb, $8::uuid, $9::uuid, $10, $11::public.change_type, $12::timestamptz)`,
            [
              randomUUID(),
              workspaceId,
              projectId,
              collectionId,
              recordId,
              nextRev,
              payloadJson,
              operationId,
              deviceId,
              envelope.schemaVersion,
              changeType,
              nowIso,
            ],
          );
          const changeSeq = await nextProjectChangeSequence(tx, workspaceId, projectId);
          await tx.query(
            `INSERT INTO public.change_log (
               workspace_id, project_id, sequence, collection_id, record_id,
               operation_id, operation_fingerprint, change_type, record_revision,
               payload, schema_version, committed_at
             ) VALUES ($1::uuid, $2::uuid, $3::bigint, $4::uuid, $5::uuid,
                       $6::uuid, $7, $8::public.change_type, $9::bigint, $10::jsonb, $11, $12::timestamptz)`,
            [
              workspaceId,
              projectId,
              changeSeq,
              collectionId,
              recordId,
              operationId,
              fingerprint,
              changeType,
              nextRev,
              payloadJson,
              envelope.schemaVersion,
              nowIso,
            ],
          );
          await tx.query(
            `INSERT INTO public.operation_receipts (
               id, workspace_id, project_id, operation_id, device_id, actor_id,
               collection_id, record_id, operation_fingerprint, outcome,
               resulting_revision, change_log_sequence, committed_at
             ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
                       $7::uuid, $8::uuid, $9, 'applied', $10::bigint, $11::bigint, $12::timestamptz)`,
            [
              receiptId,
              workspaceId,
              projectId,
              operationId,
              deviceId,
              actorId,
              collectionId,
              recordId,
              fingerprint,
              nextRev,
              changeSeq,
              nowIso,
            ],
          );
          await recordSyncOperation(tx, {
            envelope,
            fingerprint,
            status: 'applied',
            resultRevision: nextRev,
            errorCode: null,
            processedAtIso: nowIso,
          });

          return {
            operationId,
            status: 'applied',
            resultRevision: nextRev,
            receiptId,
            changeLogSequence: changeSeq,
            fingerprint,
          };
        },
      );
    } catch (err) {
      if (err instanceof StorageError && err.code === 'UNIQUE_CONFLICT') {
        // Concurrent duplicate beat us to committing the receipt — read and return safely.
        const retryRead = await this.clientManager.query<ExistingReceiptDbRow>(
          `SELECT id, record_id, collection_id, operation_fingerprint, outcome,
                  resulting_revision::text, change_log_sequence::text, conflict_id, error_code
           FROM public.operation_receipts
           WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND operation_id = $3::uuid
           LIMIT 1`,
          [workspaceId, projectId, operationId],
        );
        if (retryRead.rows[0]) {
          return receiptToAck(operationId, fingerprint, retryRead.rows[0]);
        }
      }
      if (
        err instanceof StorageError &&
        (err.code === 'FOREIGN_KEY_VIOLATION' ||
          err.code === 'CONSTRAINT_VIOLATION' ||
          err.code === 'AUTHORIZATION_DENIED' ||
          err.code === 'RESOURCE_NOT_FOUND' ||
          err.code === 'SCHEMA_INCOMPATIBLE')
      ) {
        return {
          operationId,
          status: 'rejected',
          errorCode: err.code,
          message: err.message,
        };
      }
      return {
        operationId,
        status: 'retryable',
        errorCode: err instanceof StorageError ? err.code : 'SERVER_UNAVAILABLE',
        retryAfterMs: 1000,
      };
    }
  }

  public async listReceipts(
    workspaceId: string,
    projectId: string,
    limit = 50,
  ): Promise<readonly AuthoritativeReceiptRow[]> {
    const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
    const res = await this.clientManager.query<Record<string, unknown>>(
      `SELECT id, workspace_id, project_id, operation_id, device_id, actor_id,
              collection_id, record_id, operation_fingerprint, outcome,
              resulting_revision::text, change_log_sequence::text, conflict_id,
              error_code, committed_at
       FROM public.operation_receipts
       WHERE workspace_id = $1::uuid AND project_id = $2::uuid
       ORDER BY committed_at DESC
       LIMIT $3`,
      [workspaceId, projectId, safeLimit],
    );
    return res.rows.map((r) => ({
      id: String(r['id']),
      workspaceId: String(r['workspace_id']),
      projectId: String(r['project_id']),
      operationId: String(r['operation_id']),
      deviceId: r['device_id'] ? String(r['device_id']) : null,
      actorId: String(r['actor_id']),
      collectionId: String(r['collection_id']),
      recordId: String(r['record_id']),
      operationFingerprint: String(r['operation_fingerprint']),
      outcome: String(r['outcome']) as AuthoritativeReceiptRow['outcome'],
      resultingRevision: r['resulting_revision'] ? String(r['resulting_revision']) : null,
      changeLogSequence: r['change_log_sequence'] ? String(r['change_log_sequence']) : null,
      conflictId: r['conflict_id'] ? String(r['conflict_id']) : null,
      errorCode: r['error_code'] ? String(r['error_code']) : null,
      committedAt:
        r['committed_at'] instanceof Date
          ? r['committed_at'].toISOString()
          : String(r['committed_at']),
    }));
  }

  public async listChangeLog(
    workspaceId: string,
    projectId: string,
    afterSequence = '0',
    limit = 50,
  ): Promise<readonly ChangeLogEntryRow[]> {
    const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
    const safeAfter = /^\d+$/.test(afterSequence) ? afterSequence : '0';
    const res = await this.clientManager.query<Record<string, unknown>>(
      `SELECT workspace_id, project_id, sequence::text, collection_id, record_id,
              operation_id, operation_fingerprint, change_type, record_revision::text,
              schema_version, payload, committed_at
       FROM public.change_log
       WHERE workspace_id = $1::uuid AND project_id = $2::uuid
         AND sequence > $3::bigint
       ORDER BY change_log.sequence ASC
       LIMIT $4`,
      [workspaceId, projectId, safeAfter, safeLimit],
    );
    return res.rows.map((r) => ({
      workspaceId: String(r['workspace_id']),
      projectId: String(r['project_id']),
      sequence: String(r['sequence']),
      collectionId: String(r['collection_id']),
      recordId: String(r['record_id']),
      operationId: r['operation_id'] ? String(r['operation_id']) : null,
      operationFingerprint: r['operation_fingerprint'] ? String(r['operation_fingerprint']) : null,
      changeType: String(r['change_type']) as ChangeLogEntryRow['changeType'],
      recordRevision: String(r['record_revision']),
      schemaVersion: Number(r['schema_version']),
      payload:
        typeof r['payload'] === 'object' && r['payload'] !== null && !Array.isArray(r['payload'])
          ? (r['payload'] as Record<string, unknown>)
          : {},
      committedAt:
        r['committed_at'] instanceof Date
          ? r['committed_at'].toISOString()
          : String(r['committed_at']),
    }));
  }
}
