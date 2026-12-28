import type { DatabaseSync } from 'node:sqlite';
import {
  deserializeVectorClock,
  serializeVectorClock,
  type SerializedCausalClockV1,
} from '@synclab/algorithms';
import { CausalityEngine, type ReplicaClockState } from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

export interface StoredCausalEventRecord {
  readonly eventId: string;
  readonly causalDomainId: string;
  readonly replicaId: string;
  readonly operationId: string | null;
  readonly recordId: string | null;
  readonly eventKind: 'local_mutation' | 'remote_applied' | 'message_sent' | 'message_received';
  readonly clock: SerializedCausalClockV1;
  readonly recordedAt: string;
}

/**
 * Real SQLite-backed durable logical clock & causal event store (`CLK-009`–`CLK-012`).
 * All clock advancements persist atomically with associated domain mutations or remote applies.
 */
export class NodeSqliteClockStore {
  private readonly engine = new CausalityEngine();

  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly getDb: () => DatabaseSync,
  ) {}

  public getCausalDomainId(): string {
    return `${this.adapter.scope.workspaceId}:${this.adapter.scope.projectId}`;
  }

  public getOrCreateClockState(
    replicaId: string,
    nowIso = new Date().toISOString(),
  ): ReplicaClockState {
    const db = this.getDb();
    const row = db
      .prepare('SELECT * FROM local_replica_clocks WHERE replica_id = ? LIMIT 1')
      .get(replicaId) as Record<string, unknown> | undefined;

    if (!row) {
      const initial = this.engine.createInitialClockState(
        replicaId,
        this.getCausalDomainId(),
        nowIso,
      );
      this.saveClockStateInTx(initial);
      return initial;
    }

    return {
      replicaId: String(row['replica_id']),
      causalDomainId: String(row['causal_domain_id']),
      clockSchemaVersion: 1,
      lamport: BigInt(String(row['lamport_counter'])),
      vector: deserializeVectorClock(JSON.parse(String(row['vector_context']))),
      hlc: {
        physical: BigInt(String(row['hlc_physical'])),
        logical: BigInt(String(row['hlc_logical'])),
      },
      stateRevision: Number(row['state_revision']),
      updatedAtIso: String(row['updated_at']),
    };
  }

  public advanceLocalMutation(options: {
    readonly replicaId: string;
    readonly eventId: string;
    readonly operationId: string;
    readonly recordId: string;
    readonly physicalNowMs: bigint;
    readonly nowIso?: string;
  }): {
    readonly state: ReplicaClockState;
    readonly eventClock: SerializedCausalClockV1;
  } {
    const nowIso = options.nowIso ?? new Date().toISOString();
    return this.adapter.transaction(() => {
      const current = this.getOrCreateClockState(options.replicaId, nowIso);
      const { nextState, serializedEventClock } = this.engine.advanceLocalMutation(
        current,
        options.physicalNowMs,
        nowIso,
      );
      this.saveClockStateInTx(nextState);
      this.recordCausalEventInTx({
        eventId: options.eventId,
        causalDomainId: nextState.causalDomainId,
        replicaId: nextState.replicaId,
        operationId: options.operationId,
        recordId: options.recordId,
        eventKind: 'local_mutation',
        clock: serializedEventClock,
        recordedAt: nowIso,
      });
      return { state: nextState, eventClock: serializedEventClock };
    });
  }

  public observeRemoteEvent(options: {
    readonly replicaId: string;
    readonly eventId: string;
    readonly operationId: string | null;
    readonly recordId: string | null;
    readonly remoteClock: SerializedCausalClockV1;
    readonly physicalNowMs: bigint;
    readonly nowIso?: string;
  }): {
    readonly state: ReplicaClockState;
    readonly duplicate: boolean;
  } {
    const nowIso = options.nowIso ?? new Date().toISOString();
    return this.adapter.transaction(() => {
      const existing = this.getDb()
        .prepare('SELECT event_id FROM local_causal_events WHERE event_id = ? LIMIT 1')
        .get(options.eventId);
      if (existing) {
        return {
          state: this.getOrCreateClockState(options.replicaId, nowIso),
          duplicate: true,
        };
      }

      const current = this.getOrCreateClockState(options.replicaId, nowIso);
      const { nextState, serializedStateClock } = this.engine.observeRemoteEvent(
        current,
        options.remoteClock,
        options.physicalNowMs,
        nowIso,
      );
      this.saveClockStateInTx(nextState);
      this.recordCausalEventInTx({
        eventId: options.eventId,
        causalDomainId: nextState.causalDomainId,
        replicaId: nextState.replicaId,
        operationId: options.operationId,
        recordId: options.recordId,
        eventKind: 'remote_applied',
        clock: serializedStateClock,
        recordedAt: nowIso,
      });
      return { state: nextState, duplicate: false };
    });
  }

  public listCausalEvents(recordId?: string, limit = 100): StoredCausalEventRecord[] {
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
    const db = this.getDb();
    const rows = (
      recordId
        ? db
            .prepare(
              `SELECT * FROM local_causal_events
               WHERE record_id = ?
               ORDER BY recorded_at ASC
               LIMIT ?`,
            )
            .all(recordId, safeLimit)
        : db
            .prepare(
              `SELECT * FROM local_causal_events
               ORDER BY recorded_at ASC
               LIMIT ?`,
            )
            .all(safeLimit)
    ) as Record<string, unknown>[];

    return rows.map((r) => ({
      eventId: String(r['event_id']),
      causalDomainId: String(r['causal_domain_id']),
      replicaId: String(r['replica_id']),
      operationId: r['operation_id'] ? String(r['operation_id']) : null,
      recordId: r['record_id'] ? String(r['record_id']) : null,
      eventKind: String(r['event_kind']) as StoredCausalEventRecord['eventKind'],
      clock: {
        clockVersion: 1,
        lamport: String(r['lamport_counter']),
        vector: JSON.parse(String(r['vector_context'])) as Record<string, string>,
        hlc: {
          physical: String(r['hlc_physical']),
          logical: String(r['hlc_logical']),
        },
      },
      recordedAt: String(r['recorded_at']),
    }));
  }

  private saveClockStateInTx(state: ReplicaClockState): void {
    this.getDb()
      .prepare(
        `INSERT INTO local_replica_clocks (
           replica_id, causal_domain_id, clock_schema_version,
           lamport_counter, vector_context, hlc_physical, hlc_logical,
           state_revision, updated_at
         ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (replica_id) DO UPDATE SET
           lamport_counter = excluded.lamport_counter,
           vector_context = excluded.vector_context,
           hlc_physical = excluded.hlc_physical,
           hlc_logical = excluded.hlc_logical,
           state_revision = excluded.state_revision,
           updated_at = excluded.updated_at`,
      )
      .run(
        state.replicaId,
        state.causalDomainId,
        state.lamport.toString(),
        JSON.stringify(serializeVectorClock(state.vector)),
        state.hlc.physical.toString(),
        state.hlc.logical.toString(),
        state.stateRevision,
        state.updatedAtIso,
      );
  }

  private recordCausalEventInTx(event: StoredCausalEventRecord): void {
    this.getDb()
      .prepare(
        `INSERT INTO local_causal_events (
           event_id, causal_domain_id, replica_id, operation_id, record_id,
           event_kind, clock_version, lamport_counter, vector_context,
           hlc_physical, hlc_logical, recorded_at
         ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
      )
      .run(
        event.eventId,
        event.causalDomainId,
        event.replicaId,
        event.operationId,
        event.recordId,
        event.eventKind,
        event.clock.lamport,
        JSON.stringify(event.clock.vector),
        event.clock.hlc.physical,
        event.clock.hlc.logical,
        event.recordedAt,
      );
  }
}
