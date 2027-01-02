import { createHash } from 'node:crypto';
import { canonicalizeStateValue, DEFAULT_CRDT_BOUNDS } from '@synclab/algorithms';
import type { DatabaseSync } from 'node:sqlite';
import { LocalStorageError } from '@synclab/storage-contracts';
import { CrdtTypeRegistry, type CrdtStateEnvelopeV1, type CrdtTypeId } from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

function jsonReplacer(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value;
}

function serializeState(state: unknown) {
  const text = JSON.stringify(state, jsonReplacer);
  if (Buffer.byteLength(text) > DEFAULT_CRDT_BOUNDS.maxSerializedBytes)
    throw new LocalStorageError('CONSTRAINT_VIOLATION', 'CRDT state exceeds the payload limit.');
  return text;
}

/**
 * Durable SQLite-backed CRDT store (`CRDT-009`–`CRDT-011`, `CRDT-023`, `CRDT-029`).
 * Keeps command idempotency (`command_id UNIQUE`) strictly separate from merge idempotency.
 */
export class NodeSqliteCrdtStore {
  private readonly registry = new CrdtTypeRegistry();

  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly getDb: () => DatabaseSync,
  ) {}

  public applyLocalCommand(input: {
    readonly commandId: string;
    readonly recordId: string;
    readonly recordIncarnation: string;
    readonly crdtType: CrdtTypeId;
    readonly replicaId: string;
    readonly eventId: string;
    readonly command: unknown;
    readonly nowIso?: string;
  }): {
    readonly duplicateCommand: boolean;
    readonly envelope: CrdtStateEnvelopeV1;
    readonly projectedValue: unknown;
  } {
    for (const key of [
      input.commandId,
      input.recordId,
      input.eventId,
      input.replicaId,
      input.recordIncarnation,
    ]) {
      if (typeof key !== 'string' || !key.trim()) throw new Error('Missing CRDT command identity.');
    }
    const fingerprint = createHash('sha256')
      .update(canonicalizeStateValue(input.command))
      .digest('hex');
    const nowIso = input.nowIso ?? new Date().toISOString();
    const crdt = this.registry.get(input.crdtType, 1);
    if (!crdt) throw new Error(`Unsupported CRDT type "${input.crdtType}@1".`);

    return this.adapter.transaction(() => {
      const db = this.getDb();
      const dup = db
        .prepare(
          'SELECT record_id, replica_id, event_id, command_sha256 FROM local_crdt_commands WHERE command_id = ? LIMIT 1',
        )
        .get(input.commandId);

      const existing = this.loadEnvelopeInternal(input.recordId);
      if (
        dup &&
        ((dup['command_sha256'] !== null && dup['command_sha256'] !== fingerprint) ||
          !existing ||
          dup['record_id'] !== input.recordId ||
          dup['replica_id'] !== input.replicaId ||
          dup['event_id'] !== input.eventId)
      ) {
        throw new LocalStorageError(
          'TRANSACTION_FAILED',
          'CRDT command identity conflicts with its persisted receipt.',
        );
      }

      if (existing) {
        this.registry.assertCompatible(existing, {
          crdtType: input.crdtType,
          crdtVersion: 1,
          stateFormatVersion: 1,
          workspaceId: this.adapter.scope.workspaceId,
          projectId: this.adapter.scope.projectId,
          recordId: input.recordId,
          recordIncarnation: input.recordIncarnation,
          state: null,
        });
      }

      const currentState = existing ? crdt.validate(existing.state) : crdt.initial();
      if (dup && existing) {
        return {
          duplicateCommand: true,
          envelope: existing,
          projectedValue: crdt.value(currentState),
        };
      }
      const nextState = crdt.validate(
        crdt.apply(currentState, input.command, {
          replicaId: input.replicaId,
          eventId: input.eventId,
        }),
      );
      const projected = crdt.value(nextState);
      const nextRev = existing ? this.getRevision(input.recordId) + 1 : 1;

      db.prepare(
        `INSERT INTO local_crdt_states (
           record_id, workspace_id, project_id, crdt_type, crdt_version,
           record_incarnation, state_json, projected_json, local_revision, updated_at
         ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
         ON CONFLICT (record_id) DO UPDATE SET
           state_json = excluded.state_json,
           projected_json = excluded.projected_json,
           local_revision = excluded.local_revision,
           updated_at = excluded.updated_at`,
      ).run(
        input.recordId,
        this.adapter.scope.workspaceId,
        this.adapter.scope.projectId,
        input.crdtType,
        input.recordIncarnation,
        serializeState(nextState),
        JSON.stringify(projected, jsonReplacer),
        nextRev,
        nowIso,
      );

      db.prepare(
        `INSERT INTO local_crdt_commands (command_id, record_id, replica_id, event_id, applied_at, command_sha256)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(input.commandId, input.recordId, input.replicaId, input.eventId, nowIso, fingerprint);

      return {
        duplicateCommand: false,
        envelope: {
          crdtType: input.crdtType,
          crdtVersion: 1,
          stateFormatVersion: 1,
          workspaceId: this.adapter.scope.workspaceId,
          projectId: this.adapter.scope.projectId,
          recordId: input.recordId,
          recordIncarnation: input.recordIncarnation,
          state: nextState,
        },
        projectedValue: projected,
      };
    });
  }

  public mergeRemoteEnvelope(
    remote: CrdtStateEnvelopeV1,
    nowIso = new Date().toISOString(),
  ): {
    readonly changed: boolean;
    readonly envelope: CrdtStateEnvelopeV1;
    readonly projectedValue: unknown;
  } {
    const crdt = this.registry.get(remote.crdtType, remote.crdtVersion);
    if (!crdt) throw new Error(`Unsupported CRDT "${remote.crdtType}@${remote.crdtVersion}".`);

    return this.adapter.transaction(() => {
      const db = this.getDb();
      const localExpected: CrdtStateEnvelopeV1 = {
        ...remote,
        workspaceId: this.adapter.scope.workspaceId,
        projectId: this.adapter.scope.projectId,
      };
      this.registry.assertCompatible(localExpected, remote);

      const existing = this.loadEnvelopeInternal(remote.recordId);
      if (existing) this.registry.assertCompatible(existing, remote);

      const currentState = existing ? crdt.validate(existing.state) : crdt.initial();
      const remoteState = crdt.validate(remote.state);
      const merged = crdt.merge(currentState, remoteState);
      const changed = !existing || !crdt.equals(currentState, merged);
      const projected = crdt.value(merged);

      if (changed) {
        const nextRev = existing ? this.getRevision(remote.recordId) + 1 : 1;
        db.prepare(
          `INSERT INTO local_crdt_states (
             record_id, workspace_id, project_id, crdt_type, crdt_version,
             record_incarnation, state_json, projected_json, local_revision, updated_at
           ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
           ON CONFLICT (record_id) DO UPDATE SET
             state_json = excluded.state_json,
             projected_json = excluded.projected_json,
             local_revision = excluded.local_revision,
             updated_at = excluded.updated_at`,
        ).run(
          remote.recordId,
          this.adapter.scope.workspaceId,
          this.adapter.scope.projectId,
          remote.crdtType,
          remote.recordIncarnation,
          serializeState(merged),
          JSON.stringify(projected, jsonReplacer),
          nextRev,
          nowIso,
        );
      }

      return {
        changed,
        envelope: {
          crdtType: remote.crdtType,
          crdtVersion: 1,
          stateFormatVersion: 1,
          workspaceId: this.adapter.scope.workspaceId,
          projectId: this.adapter.scope.projectId,
          recordId: remote.recordId,
          recordIncarnation: remote.recordIncarnation,
          state: merged,
        },
        projectedValue: projected,
      };
    });
  }

  public loadEnvelope(recordId: string): CrdtStateEnvelopeV1 | null {
    return this.loadEnvelopeInternal(recordId);
  }

  private getRevision(recordId: string): number {
    const row = this.getDb()
      .prepare('SELECT local_revision FROM local_crdt_states WHERE record_id = ? LIMIT 1')
      .get(recordId) as { local_revision: number } | undefined;
    return Number(row?.local_revision ?? 0);
  }

  private loadEnvelopeInternal(recordId: string): CrdtStateEnvelopeV1 | null {
    const row = this.getDb()
      .prepare('SELECT * FROM local_crdt_states WHERE record_id = ? LIMIT 1')
      .get(recordId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const meta = this.registry
      .list()
      .find((item) => item.typeId === row['crdt_type'] && item.version === row['crdt_version']);
    if (
      !meta ||
      row['workspace_id'] !== this.adapter.scope.workspaceId ||
      row['project_id'] !== this.adapter.scope.projectId
    ) {
      throw new Error('Incompatible CRDT state version or scope.');
    }
    const crdt = this.registry.get(meta.typeId, 1);
    if (!crdt) throw new Error('Unsupported persisted CRDT.');
    return {
      crdtType: meta.typeId,
      crdtVersion: 1,
      stateFormatVersion: 1,
      workspaceId: String(row['workspace_id']),
      projectId: String(row['project_id']),
      recordId: String(row['record_id']),
      recordIncarnation: String(row['record_incarnation']),
      state: crdt.validate(JSON.parse(String(row['state_json']))),
    };
  }
}
