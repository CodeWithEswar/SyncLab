import type { DatabaseSync } from 'node:sqlite';
import type {
  LocalReceiptEvidence,
  MutationContext,
  PushReconciliationStore,
  ReconcileOperationOutcomeInput,
  ReconcileOperationOutcomeResult,
} from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

/**
 * Node.js SQLite durable `PushReconciliationStore` (`PUSH-015`, `PUSH-021`).
 * Runs reconciliation inside ONE `BEGIN IMMEDIATE` transaction:
 * - Saves validated authoritative receipt evidence even when a stale worker lost ownership.
 * - Updates `local_records.server_revision` monotonically without overwriting newer local edits.
 * - Never advances pull synchronization checkpoints (`PUSH-026`).
 */
export class NodeSqliteReconciliationStore implements PushReconciliationStore {
  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly dbProvider: () => DatabaseSync,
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

  public recordReceiptAndReconcile(
    inputs: readonly ReconcileOperationOutcomeInput[],
  ): readonly ReconcileOperationOutcomeResult[] {
    const db = this.dbProvider();
    db.exec('BEGIN IMMEDIATE');
    try {
      const results: ReconcileOperationOutcomeResult[] = [];

      for (const input of inputs) {
        const ack = input.ack;
        const resultRevision =
          ack.status === 'applied'
            ? ack.resultRevision
            : ack.status === 'duplicate'
              ? ack.originalResultRevision
              : ack.status === 'conflict'
                ? ack.serverRevision
                : null;
        const receiptId = 'receiptId' in ack && ack.receiptId ? ack.receiptId : null;
        const changeLogSequence =
          'changeLogSequence' in ack && ack.changeLogSequence ? ack.changeLogSequence : null;

        const opRow = db
          .prepare(
            `SELECT operation_id, record_id, status, claim_owner, fencing_token, result_local_revision
             FROM local_outbox WHERE operation_id = ? LIMIT 1`,
          )
          .get(input.operationId) as
          | {
              operation_id: string;
              record_id: string;
              status: string;
              claim_owner: string | null;
              fencing_token: number;
              result_local_revision: number;
            }
          | undefined;

        const saveReceipt = (appliedToQueue: 0 | 1) => {
          db.prepare(
            `INSERT INTO local_operation_receipts (
               operation_id, fingerprint, receipt_id, outcome,
               result_revision, change_log_sequence, applied_to_queue, recorded_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (operation_id) DO UPDATE SET
               receipt_id = COALESCE(excluded.receipt_id, local_operation_receipts.receipt_id),
               outcome = excluded.outcome,
               result_revision = COALESCE(excluded.result_revision, local_operation_receipts.result_revision),
               change_log_sequence = COALESCE(excluded.change_log_sequence, local_operation_receipts.change_log_sequence),
               applied_to_queue = MAX(local_operation_receipts.applied_to_queue, excluded.applied_to_queue),
               recorded_at = excluded.recorded_at`,
          ).run(
            input.operationId,
            input.expectedFingerprint,
            receiptId,
            ack.status,
            resultRevision,
            changeLogSequence,
            appliedToQueue,
            input.recordedAt,
          );
        };

        if (
          !opRow ||
          opRow.claim_owner !== input.leaseOwnerId ||
          Number(opRow.fencing_token) !== input.fencingToken
        ) {
          saveReceipt(0);
          results.push({
            applied: false,
            staleWorkerPreservedEvidence: true,
            preservedNewerLocalEdit: false,
            finalStatus: 'unchanged',
          });
          continue;
        }

        let targetStatus: ReconcileOperationOutcomeResult['finalStatus'];
        let errorCode: string | null = null;
        let errorCategory: 'validation' | 'transport' | 'conflict' | 'unknown' | null = null;

        switch (ack.status) {
          case 'applied':
          case 'duplicate':
            targetStatus = 'acknowledged';
            break;
          case 'conflict':
            targetStatus = 'conflict';
            errorCode = 'REVISION_CONFLICT';
            errorCategory = 'conflict';
            break;
          case 'rejected':
            targetStatus = 'rejected';
            errorCode = ack.errorCode;
            errorCategory = 'validation';
            break;
          case 'retryable':
            targetStatus = 'retry_waiting';
            errorCode = ack.errorCode;
            errorCategory = 'transport';
            break;
          case 'dependency_blocked':
            targetStatus = 'pending';
            errorCode = 'DEPENDENCY_BLOCKED';
            errorCategory = 'validation';
            break;
          case 'unknown':
          default:
            targetStatus = 'outcome_unknown';
            errorCode = 'OUTCOME_UNKNOWN';
            errorCategory = 'unknown';
            break;
        }

        db.prepare(
          `UPDATE local_outbox SET
             status = ?,
             claim_owner = NULL,
             lease_id = NULL,
             lease_expires_at = NULL,
             next_eligible_at = NULL,
             last_error_code = ?,
             last_error_category = ?,
             last_transition_at = ?,
             updated_at = ?
           WHERE operation_id = ?`,
        ).run(
          targetStatus,
          errorCode,
          errorCategory,
          input.recordedAt,
          input.recordedAt,
          opRow.operation_id,
        );

        db.prepare(
          `INSERT INTO local_queue_events (
             id, operation_id, from_status, to_status, actor, fencing_token, reason, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          globalThis.crypto.randomUUID(),
          opRow.operation_id,
          opRow.status,
          targetStatus,
          input.leaseOwnerId,
          Number(opRow.fencing_token),
          receiptId ? `ack:${ack.status} receipt:${receiptId}` : `ack:${ack.status}`,
          input.recordedAt,
        );

        saveReceipt(1);

        let preservedNewerLocalEdit = false;
        if ((ack.status === 'applied' || ack.status === 'duplicate') && resultRevision !== null) {
          const recRow = db
            .prepare(
              'SELECT local_revision, server_revision FROM local_records WHERE id = ? LIMIT 1',
            )
            .get(opRow.record_id) as
            { local_revision: number; server_revision: number } | undefined;

          if (recRow) {
            if (Number(recRow.local_revision) > Number(opRow.result_local_revision)) {
              preservedNewerLocalEdit = true;
            }
            const parsedServerRev = Number(resultRevision);
            if (
              Number.isSafeInteger(parsedServerRev) &&
              parsedServerRev > Number(recRow.server_revision)
            ) {
              // Strictly updates server_revision metadata — never touches local payload or local_revision!
              db.prepare('UPDATE local_records SET server_revision = ? WHERE id = ?').run(
                parsedServerRev,
                opRow.record_id,
              );
            }
          }
        }

        results.push({
          applied: true,
          staleWorkerPreservedEvidence: false,
          preservedNewerLocalEdit,
          finalStatus: targetStatus,
        });
      }

      db.exec('COMMIT');
      return results;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore secondary rollback error
      }
      throw err;
    }
  }

  public listReceipts(): readonly LocalReceiptEvidence[] {
    const rows = this.dbProvider()
      .prepare('SELECT * FROM local_operation_receipts ORDER BY recorded_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      operationId: String(r['operation_id']),
      fingerprint: String(r['fingerprint']),
      receiptId: r['receipt_id'] ? String(r['receipt_id']) : null,
      outcome: String(r['outcome']) as LocalReceiptEvidence['outcome'],
      resultRevision: r['result_revision'] ? String(r['result_revision']) : null,
      changeLogSequence: r['change_log_sequence'] ? String(r['change_log_sequence']) : null,
      recordedAt: String(r['recorded_at']),
      appliedToQueue: Number(r['applied_to_queue']) === 1,
    }));
  }
}
