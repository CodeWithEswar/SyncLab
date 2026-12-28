import type { DatabaseSync } from 'node:sqlite';
import type { ResolutionPlan } from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

export interface StoredResolutionRecord {
  readonly resolutionId: string;
  readonly resolutionRequestId: string;
  readonly conflictId: string;
  readonly planFingerprint: string;
  readonly strategyId: string;
  readonly strategyVersion: number;
  readonly policyVersion: number;
  readonly actorId: string;
  readonly outcome: 'applied' | 'no_change';
  readonly previousRevision: string | null;
  readonly resultRevision: string | null;
  readonly proposedPayload: Readonly<Record<string, unknown>> | null;
  readonly proposedDeleted: boolean;
  readonly supersededOperationIds: readonly string[];
  readonly reason: string;
  readonly committedAt: string;
}

export type CommitResolutionResult =
  | {
      readonly status: 'committed';
      readonly record: StoredResolutionRecord;
      readonly replayed: false;
    }
  | {
      readonly status: 'replayed';
      readonly record: StoredResolutionRecord;
      readonly replayed: true;
    }
  | {
      readonly status: 'rejected';
      readonly code: 'CONFLICT_NOT_FOUND' | 'ALREADY_RESOLVED' | 'IDEMPOTENCY_FINGERPRINT_MISMATCH';
      readonly message: string;
    };

/**
 * Transactional SQLite-backed resolution ledger with idempotency receipts and
 * concurrent-resolution conflict protection (`RES-013`–`RES-017`).
 */
export class NodeSqliteResolutionStore {
  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly getDb: () => DatabaseSync,
  ) {}

  public commitResolution(input: {
    readonly resolutionRequestId: string;
    readonly actorId: string;
    readonly plan: ResolutionPlan;
    readonly resultRevision: string | null;
    readonly reason: string;
    readonly nowIso?: string;
  }): CommitResolutionResult {
    const nowIso = input.nowIso ?? new Date().toISOString();

    return this.adapter.transaction(() => {
      const db = this.getDb();

      // Idempotency check (`RES-013`, `RES-014`).
      const dup = db
        .prepare('SELECT * FROM local_conflict_resolutions WHERE resolution_request_id = ? LIMIT 1')
        .get(input.resolutionRequestId) as Record<string, unknown> | undefined;
      if (dup) {
        if (String(dup['plan_fingerprint']) !== input.plan.planFingerprint) {
          return {
            status: 'rejected',
            code: 'IDEMPOTENCY_FINGERPRINT_MISMATCH',
            message: 'Resolution request identity reused with incompatible plan fingerprint.',
          };
        }
        return { status: 'replayed', record: this.mapRow(dup), replayed: true };
      }

      const conflict = db
        .prepare(
          'SELECT lifecycle_state, authoritative_revision FROM local_conflict_cases WHERE conflict_id = ? LIMIT 1',
        )
        .get(input.plan.conflictId) as
        { lifecycle_state: string; authoritative_revision: string | null } | undefined;

      if (!conflict) {
        return {
          status: 'rejected',
          code: 'CONFLICT_NOT_FOUND',
          message: `Conflict "${input.plan.conflictId}" not found.`,
        };
      }

      if (conflict.lifecycle_state === 'resolved') {
        return {
          status: 'rejected',
          code: 'ALREADY_RESOLVED',
          message: 'Conflict was already resolved by another plan.',
        };
      }

      const resolutionId = globalThis.crypto.randomUUID();
      const outcome: 'applied' | 'no_change' = input.plan.isNoChange ? 'no_change' : 'applied';
      const finalResultRev = input.plan.isNoChange
        ? conflict.authoritative_revision
        : input.resultRevision;

      db.prepare(
        `INSERT INTO local_conflict_resolutions (
           resolution_id, resolution_request_id, conflict_id, plan_fingerprint,
           strategy_id, strategy_version, policy_version, actor_id, outcome,
           previous_revision, result_revision, proposed_payload_json, proposed_deleted,
           superseded_operation_ids_json, reason, committed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        resolutionId,
        input.resolutionRequestId,
        input.plan.conflictId,
        input.plan.planFingerprint,
        input.plan.strategyId,
        input.plan.strategyVersion,
        input.plan.policyVersion,
        input.actorId,
        outcome,
        conflict.authoritative_revision,
        finalResultRev,
        input.plan.proposedPayload ? JSON.stringify(input.plan.proposedPayload) : null,
        input.plan.proposedDeleted ? 1 : 0,
        JSON.stringify(input.plan.supersededOperationIds),
        input.reason,
        nowIso,
      );

      db.prepare(
        `UPDATE local_conflict_cases
         SET lifecycle_state = 'resolved'
         WHERE conflict_id = ?`,
      ).run(input.plan.conflictId);

      const record: StoredResolutionRecord = {
        resolutionId,
        resolutionRequestId: input.resolutionRequestId,
        conflictId: input.plan.conflictId,
        planFingerprint: input.plan.planFingerprint,
        strategyId: input.plan.strategyId,
        strategyVersion: input.plan.strategyVersion,
        policyVersion: input.plan.policyVersion,
        actorId: input.actorId,
        outcome,
        previousRevision: conflict.authoritative_revision,
        resultRevision: finalResultRev,
        proposedPayload: input.plan.proposedPayload,
        proposedDeleted: input.plan.proposedDeleted,
        supersededOperationIds: input.plan.supersededOperationIds,
        reason: input.reason,
        committedAt: nowIso,
      };
      return { status: 'committed', record, replayed: false };
    });
  }

  public listByConflict(conflictId: string): StoredResolutionRecord[] {
    const rows = this.getDb()
      .prepare(
        `SELECT * FROM local_conflict_resolutions
         WHERE conflict_id = ?
         ORDER BY committed_at DESC`,
      )
      .all(conflictId) as Record<string, unknown>[];
    return rows.map((r) => this.mapRow(r));
  }

  private mapRow(r: Record<string, unknown>): StoredResolutionRecord {
    return {
      resolutionId: String(r['resolution_id']),
      resolutionRequestId: String(r['resolution_request_id']),
      conflictId: String(r['conflict_id']),
      planFingerprint: String(r['plan_fingerprint']),
      strategyId: String(r['strategy_id']),
      strategyVersion: Number(r['strategy_version']),
      policyVersion: Number(r['policy_version']),
      actorId: String(r['actor_id']),
      outcome: String(r['outcome']) as 'applied' | 'no_change',
      previousRevision: r['previous_revision'] ? String(r['previous_revision']) : null,
      resultRevision: r['result_revision'] ? String(r['result_revision']) : null,
      proposedPayload: r['proposed_payload_json']
        ? (JSON.parse(String(r['proposed_payload_json'])) as Record<string, unknown>)
        : null,
      proposedDeleted: Number(r['proposed_deleted']) === 1,
      supersededOperationIds: JSON.parse(String(r['superseded_operation_ids_json'])) as string[],
      reason: String(r['reason']),
      committedAt: String(r['committed_at']),
    };
  }
}
