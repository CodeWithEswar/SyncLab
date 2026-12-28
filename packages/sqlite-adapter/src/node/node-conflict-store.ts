import type { DatabaseSync } from 'node:sqlite';
import {
  canTransitionConflictLifecycle,
  type ConflictClassification,
  type ConflictEvidence,
  type ConflictLifecycleState,
  type ConflictRetryDisposition,
  type EvidenceCompleteness,
} from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

export interface StoredConflictCaseRecord {
  readonly conflictId: string;
  readonly conflictFingerprint: string;
  readonly classification: ConflictClassification;
  readonly recordId: string;
  readonly collectionId: string;
  readonly localOperationId: string;
  readonly remoteOperationId: string | null;
  readonly baseRevision: string | null;
  readonly authoritativeRevision: string | null;
  readonly causalRelationship: string;
  readonly changedFieldPaths: readonly string[];
  readonly overlappingFieldPaths: readonly string[];
  readonly contributingReasons: readonly string[];
  readonly evidenceCompleteness: EvidenceCompleteness;
  readonly retryDisposition: ConflictRetryDisposition;
  readonly lifecycleState: ConflictLifecycleState;
  readonly explanation: string;
  readonly observationCount: number;
  readonly detectedAt: string;
  readonly lastObservedAt: string;
}

/**
 * Durable SQLite-backed conflict registry with transactional deduplication (`CON-011`, `CON-013`, `CON-025`).
 * Re-observing equivalent evidence increments `observation_count` and appends an observation
 * without overwriting immutable original evidence or creating duplicate logical conflict cases.
 */
export class NodeSqliteConflictStore {
  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly getDb: () => DatabaseSync,
  ) {}

  public persistConflictEvidence(
    evidence: ConflictEvidence,
    options: {
      readonly observedBy: string;
      readonly nowIso?: string;
      readonly note?: string;
    },
  ): { readonly conflictId: string; readonly deduplicated: boolean } {
    const nowIso = options.nowIso ?? new Date().toISOString();
    return this.adapter.transaction(() => {
      const db = this.getDb();
      const existing = db
        .prepare(
          'SELECT conflict_id FROM local_conflict_cases WHERE conflict_fingerprint = ? LIMIT 1',
        )
        .get(evidence.conflictFingerprint) as { conflict_id: string } | undefined;

      if (existing) {
        db.prepare(
          `UPDATE local_conflict_cases
           SET observation_count = observation_count + 1,
               last_observed_at = ?
           WHERE conflict_id = ?`,
        ).run(nowIso, existing.conflict_id);
        db.prepare(
          `INSERT INTO local_conflict_observations (observation_id, conflict_id, observed_by, observed_at, note)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(
          globalThis.crypto.randomUUID(),
          existing.conflict_id,
          options.observedBy,
          nowIso,
          options.note ?? 'duplicate_observation',
        );
        return { conflictId: existing.conflict_id, deduplicated: true };
      }

      const conflictId = globalThis.crypto.randomUUID();
      const initialLifecycle: ConflictLifecycleState =
        evidence.evidenceCompleteness === 'missing_base' ||
        evidence.evidenceCompleteness === 'missing_causality'
          ? 'awaiting_evidence'
          : 'open';

      db.prepare(
        `INSERT INTO local_conflict_cases (
           conflict_id, conflict_fingerprint, classification, classification_version, detector_version,
           workspace_id, project_id, collection_id, record_id,
           local_operation_id, remote_operation_id, local_fingerprint, remote_fingerprint,
           base_revision, authoritative_revision, causal_relationship,
           changed_field_paths_json, overlapping_field_paths_json, contributing_reasons_json,
           evidence_completeness, retry_disposition, lifecycle_state, explanation,
           observation_count, detected_at, last_observed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(
        conflictId,
        evidence.conflictFingerprint,
        evidence.contributingReasons[0] ?? 'overlapping_field_changes',
        evidence.classificationVersion,
        evidence.detectorVersion,
        evidence.workspaceId,
        evidence.projectId,
        evidence.collectionId,
        evidence.recordId,
        evidence.localOperationId,
        evidence.remoteOperationId,
        evidence.localFingerprint,
        evidence.remoteFingerprint,
        evidence.baseRevision,
        evidence.authoritativeRevision,
        evidence.causalRelationship,
        JSON.stringify(evidence.changedFieldPaths),
        JSON.stringify(evidence.overlappingFieldPaths),
        JSON.stringify(evidence.contributingReasons),
        evidence.evidenceCompleteness,
        evidence.retryDisposition,
        initialLifecycle,
        evidence.explanation,
        nowIso,
        nowIso,
      );

      db.prepare(
        `INSERT INTO local_conflict_observations (observation_id, conflict_id, observed_by, observed_at, note)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(
        globalThis.crypto.randomUUID(),
        conflictId,
        options.observedBy,
        nowIso,
        options.note ?? 'initial_detection',
      );

      return { conflictId, deduplicated: false };
    });
  }

  public transitionLifecycle(
    conflictId: string,
    next: ConflictLifecycleState,
    options?: { readonly hasVerifiedResolution?: boolean },
  ): boolean {
    return this.adapter.transaction(() => {
      const db = this.getDb();
      const row = db
        .prepare('SELECT lifecycle_state FROM local_conflict_cases WHERE conflict_id = ? LIMIT 1')
        .get(conflictId) as { lifecycle_state: ConflictLifecycleState } | undefined;
      if (!row) return false;
      if (!canTransitionConflictLifecycle(row.lifecycle_state, next, options)) return false;
      db.prepare('UPDATE local_conflict_cases SET lifecycle_state = ? WHERE conflict_id = ?').run(
        next,
        conflictId,
      );
      return true;
    });
  }

  public listConflicts(recordId?: string, limit = 100): StoredConflictCaseRecord[] {
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
    const db = this.getDb();
    const rows = (
      recordId
        ? db
            .prepare(
              `SELECT * FROM local_conflict_cases
               WHERE record_id = ?
               ORDER BY detected_at DESC
               LIMIT ?`,
            )
            .all(recordId, safeLimit)
        : db
            .prepare(
              `SELECT * FROM local_conflict_cases
               ORDER BY detected_at DESC
               LIMIT ?`,
            )
            .all(safeLimit)
    ) as Record<string, unknown>[];

    return rows.map((r) => ({
      conflictId: String(r['conflict_id']),
      conflictFingerprint: String(r['conflict_fingerprint']),
      classification: String(r['classification']) as ConflictClassification,
      recordId: String(r['record_id']),
      collectionId: String(r['collection_id']),
      localOperationId: String(r['local_operation_id']),
      remoteOperationId: r['remote_operation_id'] ? String(r['remote_operation_id']) : null,
      baseRevision: r['base_revision'] ? String(r['base_revision']) : null,
      authoritativeRevision: r['authoritative_revision']
        ? String(r['authoritative_revision'])
        : null,
      causalRelationship: String(r['causal_relationship']),
      changedFieldPaths: JSON.parse(String(r['changed_field_paths_json'])) as string[],
      overlappingFieldPaths: JSON.parse(String(r['overlapping_field_paths_json'])) as string[],
      contributingReasons: JSON.parse(String(r['contributing_reasons_json'])) as string[],
      evidenceCompleteness: String(r['evidence_completeness']) as EvidenceCompleteness,
      retryDisposition: String(r['retry_disposition']) as ConflictRetryDisposition,
      lifecycleState: String(r['lifecycle_state']) as ConflictLifecycleState,
      explanation: String(r['explanation']),
      observationCount: Number(r['observation_count']),
      detectedAt: String(r['detected_at']),
      lastObservedAt: String(r['last_observed_at']),
    }));
  }
}
