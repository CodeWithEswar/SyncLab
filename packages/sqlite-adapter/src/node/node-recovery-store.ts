import type { DatabaseSync } from 'node:sqlite';
import {
  JOURNAL_EVENT_DURABILITY,
  JOURNAL_METADATA_VERSION,
  isJournalEntryEligibleForPruning,
  redactSafeMetadata,
  type CheckpointEvidence,
  type DiagnosticStatus,
  type ExecutionJournalEntry,
  type ExecutionSessionRecord,
  type JournalEventType,
  type JournalRetentionPolicy,
  type OperationRecoveryEvidence,
  type RecoveryScope,
  type RecoverySessionRecord,
} from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

export interface AppendJournalInput {
  readonly executionSessionId: string;
  readonly executionGeneration: number;
  readonly operationId?: string | null;
  readonly operationFingerprint?: string | null;
  readonly eventType: JournalEventType;
  readonly previousState?: string | null;
  readonly nextState?: string | null;
  readonly executionOwner?: string | null;
  readonly fencingToken?: number | null;
  readonly correlationId?: string | null;
  readonly recordedAt?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface SqliteIntegrityDiagnostic {
  readonly checkId: string;
  readonly name: string;
  readonly status: DiagnosticStatus;
  readonly durationMs: number;
  readonly detail: string;
}

function parseJsonRecord(raw: unknown): Readonly<Record<string, string | number | boolean | null>> {
  if (typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const out: Record<string, string | number | boolean | null> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Real SQLite-backed durable execution journal, session tracker, recovery session store,
 * abandoned-lease recovery engine, and integrity diagnostic runner (`REC-001`–`REC-030`).
 *
 * Strictly Node/server/test-only — never imported into browser bundles.
 */
export class NodeSqliteRecoveryStore {
  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly getDb: () => DatabaseSync,
  ) {}

  public startExecutionSession(options: {
    readonly sessionId: string;
    readonly executionGeneration: number;
    readonly runtimeType: ExecutionSessionRecord['runtimeType'];
    readonly nowIso?: string;
  }): ExecutionSessionRecord {
    const nowIso = options.nowIso ?? new Date().toISOString();
    const record: ExecutionSessionRecord = {
      sessionId: options.sessionId,
      executionGeneration: options.executionGeneration,
      databaseScope: this.adapter.databaseId,
      runtimeType: options.runtimeType,
      startedAt: nowIso,
      lastHeartbeatAt: nowIso,
      shutdownState: 'active',
      lastDurableTransition: null,
      endedAt: null,
    };

    this.adapter.transaction(() => {
      this.getDb()
        .prepare(
          `INSERT INTO local_execution_sessions
             (session_id, execution_generation, database_scope, runtime_type, started_at, last_heartbeat_at, shutdown_state, last_durable_transition, ended_at)
           VALUES (?, ?, ?, ?, ?, ?, 'active', NULL, NULL)`,
        )
        .run(
          record.sessionId,
          record.executionGeneration,
          record.databaseScope,
          record.runtimeType,
          record.startedAt,
          record.lastHeartbeatAt,
        );
      this.appendJournalEntryInternal({
        executionSessionId: record.sessionId,
        executionGeneration: record.executionGeneration,
        eventType: 'session_started',
        nextState: 'active',
        recordedAt: nowIso,
        metadata: { runtimeType: record.runtimeType },
      });
    });

    return record;
  }

  public closeExecutionSessionCleanly(sessionId: string, nowIso = new Date().toISOString()): void {
    this.adapter.transaction(() => {
      const row = this.getDb()
        .prepare(
          'SELECT execution_generation FROM local_execution_sessions WHERE session_id = ? LIMIT 1',
        )
        .get(sessionId) as { execution_generation: number } | undefined;
      if (!row) return;
      this.getDb()
        .prepare(
          `UPDATE local_execution_sessions
           SET shutdown_state = 'clean', last_heartbeat_at = ?, ended_at = ?
           WHERE session_id = ?`,
        )
        .run(nowIso, nowIso, sessionId);
      this.appendJournalEntryInternal({
        executionSessionId: sessionId,
        executionGeneration: Number(row.execution_generation),
        eventType: 'session_stopped',
        previousState: 'active',
        nextState: 'clean',
        recordedAt: nowIso,
      });
    });
  }

  public detectInterruptedSessions(currentSessionId?: string): ExecutionSessionRecord[] {
    const rows = (
      currentSessionId
        ? this.getDb()
            .prepare(
              `SELECT * FROM local_execution_sessions
               WHERE shutdown_state IN ('active', 'interrupted_detected') AND session_id != ?
               ORDER BY started_at ASC`,
            )
            .all(currentSessionId)
        : this.getDb()
            .prepare(
              `SELECT * FROM local_execution_sessions
               WHERE shutdown_state IN ('active', 'interrupted_detected')
               ORDER BY started_at ASC`,
            )
            .all()
    ) as Record<string, unknown>[];

    return rows.map((r) => ({
      sessionId: String(r['session_id']),
      executionGeneration: Number(r['execution_generation']),
      databaseScope: String(r['database_scope']),
      runtimeType: String(r['runtime_type']) as ExecutionSessionRecord['runtimeType'],
      startedAt: String(r['started_at']),
      lastHeartbeatAt: String(r['last_heartbeat_at']),
      shutdownState: String(r['shutdown_state']) as ExecutionSessionRecord['shutdownState'],
      lastDurableTransition: r['last_durable_transition']
        ? String(r['last_durable_transition'])
        : null,
      endedAt: r['ended_at'] ? String(r['ended_at']) : null,
    }));
  }

  /**
   * Appends a journal entry using the active DB handle so callers inside an existing
   * `adapter.transaction(...)` get strict atomicity with mutations, claims, and checkpoints.
   */
  public appendJournalEntryInTx(input: AppendJournalInput): ExecutionJournalEntry {
    return this.appendJournalEntryInternal(input);
  }

  public appendJournalEntry(input: AppendJournalInput): ExecutionJournalEntry {
    return this.adapter.transaction(() => this.appendJournalEntryInternal(input));
  }

  private appendJournalEntryInternal(input: AppendJournalInput): ExecutionJournalEntry {
    const db = this.getDb();
    const seqRow = db
      .prepare(
        `SELECT coalesce(max(event_sequence), 0) AS max_seq
         FROM local_execution_journal
         WHERE execution_session_id = ?`,
      )
      .get(input.executionSessionId) as { max_seq: number };
    const nextSeq = Number(seqRow.max_seq) + 1;
    const entryId = globalThis.crypto.randomUUID();
    const recordedAt = input.recordedAt ?? new Date().toISOString();
    const durabilityClass = JOURNAL_EVENT_DURABILITY[input.eventType];
    const safeMetadata = redactSafeMetadata(input.metadata);

    db.prepare(
      `INSERT INTO local_execution_journal (
         journal_entry_id, execution_session_id, execution_generation,
         workspace_id, project_id, device_id,
         operation_id, operation_fingerprint, event_type, durability_class,
         previous_state, next_state, execution_owner, fencing_token, correlation_id,
         event_sequence, recorded_at, metadata_version, safe_metadata
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      entryId,
      input.executionSessionId,
      input.executionGeneration,
      this.adapter.scope.workspaceId,
      this.adapter.scope.projectId,
      this.adapter.scope.deviceId,
      input.operationId ?? null,
      input.operationFingerprint ?? null,
      input.eventType,
      durabilityClass,
      input.previousState ?? null,
      input.nextState ?? null,
      input.executionOwner ?? null,
      input.fencingToken ?? null,
      input.correlationId ?? null,
      nextSeq,
      recordedAt,
      JOURNAL_METADATA_VERSION,
      JSON.stringify(safeMetadata),
    );

    if (durabilityClass === 'authoritative_durable') {
      db.prepare(
        `UPDATE local_execution_sessions
         SET last_heartbeat_at = ?, last_durable_transition = ?
         WHERE session_id = ?`,
      ).run(recordedAt, input.eventType, input.executionSessionId);
    }

    return {
      journalEntryId: entryId,
      executionSessionId: input.executionSessionId,
      executionGeneration: input.executionGeneration,
      workspaceId: this.adapter.scope.workspaceId,
      projectId: this.adapter.scope.projectId,
      deviceId: this.adapter.scope.deviceId,
      operationId: input.operationId ?? null,
      operationFingerprint: input.operationFingerprint ?? null,
      eventType: input.eventType,
      durabilityClass,
      previousState: input.previousState ?? null,
      nextState: input.nextState ?? null,
      executionOwner: input.executionOwner ?? null,
      fencingToken: input.fencingToken ?? null,
      correlationId: input.correlationId ?? null,
      eventSequence: nextSeq,
      recordedAt,
      metadataVersion: JOURNAL_METADATA_VERSION,
      safeMetadata,
    };
  }

  public listJournalEntries(options?: {
    readonly operationId?: string;
    readonly sessionId?: string;
    readonly limit?: number;
  }): ExecutionJournalEntry[] {
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(options?.limit ?? 100)));
    const db = this.getDb();
    let rows: Record<string, unknown>[];
    if (options?.operationId) {
      rows = db
        .prepare(
          `SELECT * FROM local_execution_journal
           WHERE operation_id = ?
           ORDER BY recorded_at ASC, event_sequence ASC
           LIMIT ?`,
        )
        .all(options.operationId, safeLimit) as Record<string, unknown>[];
    } else if (options?.sessionId) {
      rows = db
        .prepare(
          `SELECT * FROM local_execution_journal
           WHERE execution_session_id = ?
           ORDER BY event_sequence ASC
           LIMIT ?`,
        )
        .all(options.sessionId, safeLimit) as Record<string, unknown>[];
    } else {
      rows = db
        .prepare(
          `SELECT * FROM local_execution_journal
           ORDER BY recorded_at DESC, event_sequence DESC
           LIMIT ?`,
        )
        .all(safeLimit) as Record<string, unknown>[];
    }

    return rows.map((r) => ({
      journalEntryId: String(r['journal_entry_id']),
      executionSessionId: String(r['execution_session_id']),
      executionGeneration: Number(r['execution_generation']),
      workspaceId: String(r['workspace_id']),
      projectId: String(r['project_id']),
      deviceId: String(r['device_id']),
      operationId: r['operation_id'] ? String(r['operation_id']) : null,
      operationFingerprint: r['operation_fingerprint'] ? String(r['operation_fingerprint']) : null,
      eventType: String(r['event_type']) as JournalEventType,
      durabilityClass: String(r['durability_class']) as ExecutionJournalEntry['durabilityClass'],
      previousState: r['previous_state'] ? String(r['previous_state']) : null,
      nextState: r['next_state'] ? String(r['next_state']) : null,
      executionOwner: r['execution_owner'] ? String(r['execution_owner']) : null,
      fencingToken: r['fencing_token'] !== null ? Number(r['fencing_token']) : null,
      correlationId: r['correlation_id'] ? String(r['correlation_id']) : null,
      eventSequence: Number(r['event_sequence']),
      recordedAt: String(r['recorded_at']),
      metadataVersion: Number(r['metadata_version']),
      safeMetadata: parseJsonRecord(r['safe_metadata']),
    }));
  }

  public saveRecoverySession(session: RecoverySessionRecord): void {
    this.adapter.transaction(() => {
      this.getDb()
        .prepare(
          `INSERT INTO local_recovery_sessions (
             recovery_session_id, execution_session_id, scope_json, recovery_generation,
             trigger_reason, status, started_at, completed_at, current_step,
             completed_steps_json, blocking_reason, verification_summary_json
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (recovery_session_id) DO UPDATE SET
             status = excluded.status,
             completed_at = excluded.completed_at,
             current_step = excluded.current_step,
             completed_steps_json = excluded.completed_steps_json,
             blocking_reason = excluded.blocking_reason,
             verification_summary_json = excluded.verification_summary_json`,
        )
        .run(
          session.recoverySessionId,
          session.executionSessionId,
          JSON.stringify(session.scope),
          session.recoveryGeneration,
          session.triggerReason,
          session.status,
          session.startedAt,
          session.completedAt,
          session.currentStep,
          JSON.stringify(session.completedStepReferences),
          session.blockingReason,
          JSON.stringify(session.verificationSummary),
        );
    });
  }

  public listRecoverySessions(limit = 50): RecoverySessionRecord[] {
    const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
    const rows = this.getDb()
      .prepare('SELECT * FROM local_recovery_sessions ORDER BY started_at DESC LIMIT ?')
      .all(safeLimit) as Record<string, unknown>[];

    return rows.map((r) => ({
      recoverySessionId: String(r['recovery_session_id']),
      executionSessionId: String(r['execution_session_id']),
      scope: JSON.parse(String(r['scope_json'])) as RecoveryScope,
      recoveryGeneration: Number(r['recovery_generation']),
      triggerReason: String(r['trigger_reason']),
      status: String(r['status']) as RecoverySessionRecord['status'],
      startedAt: String(r['started_at']),
      completedAt: r['completed_at'] ? String(r['completed_at']) : null,
      currentStep: r['current_step'] ? String(r['current_step']) : null,
      completedStepReferences: JSON.parse(String(r['completed_steps_json'])) as string[],
      blockingReason: r['blocking_reason'] ? String(r['blocking_reason']) : null,
      verificationSummary: parseJsonRecord(r['verification_summary_json']),
    }));
  }

  public loadOperationRecoveryEvidence(nowMs = Date.now()): OperationRecoveryEvidence[] {
    const db = this.getDb();
    const rows = db
      .prepare(
        `SELECT o.operation_id, o.fingerprint, o.status, o.predecessor_operation_id,
                o.claim_owner, o.lease_expires_at, o.fencing_token,
                p.status AS pred_status,
                r.receipt_id, r.outcome AS receipt_outcome, r.fingerprint AS receipt_fp,
                r.applied_to_queue
         FROM local_outbox o
         LEFT JOIN local_outbox p ON p.operation_id = o.predecessor_operation_id
         LEFT JOIN local_operation_receipts r ON r.operation_id = o.operation_id
         ORDER BY o.local_sequence ASC`,
      )
      .all() as Record<string, unknown>[];

    return rows.map((r) => {
      const opId = String(r['operation_id']);
      const fp = String(r['fingerprint']);
      const expiresRaw = r['lease_expires_at'] ? String(r['lease_expires_at']) : null;
      const leaseExpired =
        expiresRaw !== null && Number.isFinite(Date.parse(expiresRaw))
          ? Date.parse(expiresRaw) <= nowMs
          : false;
      const journalEntries = this.listJournalEntries({ operationId: opId, limit: 50 });

      return {
        operationId: opId,
        fingerprint: fp,
        outboxStatus: String(r['status']) as OperationRecoveryEvidence['outboxStatus'],
        predecessorOperationId: r['predecessor_operation_id']
          ? String(r['predecessor_operation_id'])
          : null,
        predecessorAcknowledged:
          r['predecessor_operation_id'] === null || String(r['pred_status']) === 'acknowledged',
        claimOwner: r['claim_owner'] ? String(r['claim_owner']) : null,
        leaseExpired,
        fencingToken: Number(r['fencing_token']),
        localReceipt:
          r['receipt_outcome'] !== null && r['receipt_outcome'] !== undefined
            ? {
                receiptId: r['receipt_id'] ? String(r['receipt_id']) : null,
                outcome: String(r['receipt_outcome']) as NonNullable<
                  OperationRecoveryEvidence['localReceipt']
                >['outcome'],
                fingerprintMatches: String(r['receipt_fp']) === fp,
                appliedToQueue: Number(r['applied_to_queue']) === 1,
              }
            : null,
        journalEntries,
      };
    });
  }

  public loadCheckpointEvidence(streamId = 'default'): CheckpointEvidence | null {
    const db = this.getDb();
    const row = db
      .prepare(
        `SELECT workspace_id, project_id, device_id, stream_id, cursor_sequence,
                last_reported_sequence, status, recovery_reason
         FROM local_sync_checkpoints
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

    const appliedRows = db
      .prepare(
        `SELECT change_sequence FROM local_inbox
         WHERE workspace_id = ? AND project_id = ? AND stream_id = ? AND status = 'applied'`,
      )
      .all(this.adapter.scope.workspaceId, this.adapter.scope.projectId, streamId) as {
      change_sequence: string;
    }[];

    let maxApplied: bigint | null = null;
    for (const item of appliedRows) {
      if (/^(?:0|[1-9][0-9]*)$/.test(item.change_sequence)) {
        const val = BigInt(item.change_sequence);
        if (maxApplied === null || val > maxApplied) maxApplied = val;
      }
    }

    return {
      workspaceId: String(row['workspace_id']),
      projectId: String(row['project_id']),
      deviceId: String(row['device_id']),
      streamId: String(row['stream_id']),
      cursorSequence: String(row['cursor_sequence']),
      lastAppliedInboxSequence: maxApplied !== null ? maxApplied.toString() : null,
      lastReportedSequence: row['last_reported_sequence']
        ? String(row['last_reported_sequence'])
        : null,
      status: String(row['status']) as CheckpointEvidence['status'],
      recoveryReason: row['recovery_reason'] ? String(row['recovery_reason']) : null,
    };
  }

  /**
   * Atomically recovers abandoned leases by incrementing `local_fencing_state` and
   * invalidating the previous owner's fencing generation (`REC-011`–`REC-013`).
   */
  public recoverAbandonedLeases(
    operationIds: readonly string[],
    actor: string,
    nowIso = new Date().toISOString(),
  ): { readonly recoveredCount: number; readonly newFencingToken: number } {
    if (operationIds.length === 0) return { recoveredCount: 0, newFencingToken: 0 };

    return this.adapter.transaction(() => {
      const db = this.getDb();
      db.prepare('UPDATE local_fencing_state SET last_token = last_token + 1 WHERE id = 1').run();
      const nextToken = Number(
        (
          db.prepare('SELECT last_token FROM local_fencing_state WHERE id = 1').get() as {
            last_token: number;
          }
        ).last_token,
      );

      let recoveredCount = 0;
      for (const opId of operationIds) {
        const row = db
          .prepare('SELECT status, lease_id FROM local_outbox WHERE operation_id = ? LIMIT 1')
          .get(opId) as { status: string; lease_id: string | null } | undefined;
        if (!row) continue;

        if (row.lease_id) {
          db.prepare(
            `UPDATE local_leases
             SET status = 'recovered', released_at = ?
             WHERE lease_id = ? AND status = 'active'`,
          ).run(nowIso, row.lease_id);
        }

        const nextStatus = row.status === 'claimed' ? 'pending' : row.status;
        db.prepare(
          `UPDATE local_outbox
           SET status = ?, claim_owner = NULL, lease_id = NULL, lease_expires_at = NULL,
               fencing_token = ?, last_transition_at = ?, updated_at = ?
           WHERE operation_id = ?`,
        ).run(nextStatus, nextToken, nowIso, nowIso, opId);

        db.prepare(
          `INSERT INTO local_queue_events
             (id, operation_id, from_status, to_status, actor, fencing_token, reason, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'abandoned_lease_recovered', ?)`,
        ).run(
          globalThis.crypto.randomUUID(),
          opId,
          row.status,
          nextStatus,
          actor,
          nextToken,
          nowIso,
        );

        recoveredCount += 1;
      }

      return { recoveredCount, newFencingToken: nextToken };
    });
  }

  /**
   * Commits local acknowledgements strictly from already-verified durable receipts (`REC-008`).
   */
  public commitPendingReceiptAcknowledgements(
    operationIds: readonly string[],
    nowIso = new Date().toISOString(),
  ): number {
    if (operationIds.length === 0) return 0;
    return this.adapter.transaction(() => {
      const db = this.getDb();
      let committed = 0;
      for (const opId of operationIds) {
        const receipt = db
          .prepare(
            `SELECT outcome, applied_to_queue FROM local_operation_receipts
             WHERE operation_id = ? LIMIT 1`,
          )
          .get(opId) as { outcome: string; applied_to_queue: number } | undefined;
        if (!receipt) continue;
        if (receipt.outcome !== 'applied' && receipt.outcome !== 'duplicate') continue;
        db.prepare(
          `UPDATE local_outbox
           SET status = 'acknowledged', claim_owner = NULL, lease_id = NULL,
               lease_expires_at = NULL, last_transition_at = ?, updated_at = ?
           WHERE operation_id = ? AND status != 'acknowledged'`,
        ).run(nowIso, nowIso, opId);
        db.prepare(
          `UPDATE local_operation_receipts SET applied_to_queue = 1 WHERE operation_id = ?`,
        ).run(opId);
        committed += 1;
      }
      return committed;
    });
  }

  public runIntegrityDiagnostics(mode: 'quick' | 'full' = 'quick'): SqliteIntegrityDiagnostic[] {
    const t0 = performance.now();
    const res = this.adapter.verifyIntegrity(mode);
    const totalMs = Math.round((performance.now() - t0) * 100) / 100;
    return [
      {
        checkId: `sqlite-${mode}-check`,
        name: mode === 'full' ? 'PRAGMA integrity_check' : 'PRAGMA quick_check',
        status: res.ok ? 'verified' : 'failed',
        durationMs: totalMs,
        detail: res.detail,
      },
      {
        checkId: 'sqlite-foreign-key-check',
        name: 'PRAGMA foreign_key_check',
        status: res.foreignKeyIssues === 0 ? 'verified' : 'failed',
        durationMs: 0,
        detail:
          res.foreignKeyIssues === 0
            ? 'Zero foreign-key violations.'
            : `${res.foreignKeyIssues} foreign-key violation(s) detected.`,
      },
    ];
  }

  public countPrunableJournalEntries(policy: JournalRetentionPolicy, nowMs = Date.now()): number {
    const db = this.getDb();
    const unresolvedRows = db
      .prepare(
        `SELECT operation_id FROM local_outbox
         WHERE status NOT IN ('acknowledged', 'rejected')`,
      )
      .all() as { operation_id: string }[];
    const unresolvedIds = new Set(unresolvedRows.map((r) => r.operation_id));
    const activeRows = db
      .prepare(`SELECT session_id FROM local_execution_sessions WHERE shutdown_state = 'active'`)
      .all() as { session_id: string }[];
    const activeSessionIds = new Set(activeRows.map((r) => r.session_id));

    return this.listJournalEntries({ limit: 500 }).filter((entry) =>
      isJournalEntryEligibleForPruning(entry, {
        nowMs,
        policy,
        unresolvedOperationIds: unresolvedIds,
        activeSessionIds,
      }),
    ).length;
  }
}
