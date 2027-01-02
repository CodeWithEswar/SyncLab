import { evaluateQueueCapacity, type MutationContext } from '@synclab/core';
import { NodeSqliteMutationStore } from './node/node-mutation-store.js';
import { NodeSqlitePullStore } from './node/node-pull-store.js';
import { NodeSqliteQueueStore } from './node/node-queue-store.js';
import { NodeSqliteReconciliationStore } from './node/node-reconciliation-store.js';
type Param = string | number | null;
export interface ReplicaDatabase {
  exec(sql: string): unknown;
  prepare(sql: string): {
    run(...values: Param[]): unknown;
    all(...values: Param[]): Record<string, unknown>[];
    get(...values: Param[]): Record<string, unknown> | undefined;
  };
}
export interface ReplicaOwner {
  readonly scope: MutationContext;
}
export function openReplicaStores(scope: MutationContext, db: ReplicaDatabase) {
  const owner = { scope };
  const provider = () => db;
  // Connection-local aggregates participate in the same transactions and rollbacks
  // as the outbox. Recount on reopen or after another connection commits.
  const active =
    "IN ('pending','claimed','in_flight','retry_waiting','outcome_unknown','conflict')";
  db.exec(`CREATE TEMP TABLE IF NOT EXISTS replica_capacity(n INTEGER, total INTEGER);
    CREATE TEMP TRIGGER IF NOT EXISTS replica_add AFTER INSERT ON main.local_outbox WHEN NEW.status ${active}
      BEGIN UPDATE replica_capacity SET n=n+1,total=total+length(CAST(NEW.canonical_envelope AS BLOB)); END;
    CREATE TEMP TRIGGER IF NOT EXISTS replica_remove AFTER DELETE ON main.local_outbox WHEN OLD.status ${active}
      BEGIN UPDATE replica_capacity SET n=n-1,total=total-length(CAST(OLD.canonical_envelope AS BLOB)); END;
    CREATE TEMP TRIGGER IF NOT EXISTS replica_change AFTER UPDATE OF status,canonical_envelope ON main.local_outbox
      BEGIN
        UPDATE replica_capacity SET n=n-1,total=total-length(CAST(OLD.canonical_envelope AS BLOB)) WHERE OLD.status ${active};
        UPDATE replica_capacity SET n=n+1,total=total+length(CAST(NEW.canonical_envelope AS BLOB)) WHERE NEW.status ${active};
      END;`);
  // Store the version inside the aggregate so that a rolled-back recount cannot
  // leave a stale version in JavaScript.
  db.exec('CREATE TEMP TABLE IF NOT EXISTS replica_version(version INTEGER)');
  function capacity() {
    const version = Number(db.prepare('PRAGMA main.data_version').get()?.['data_version']);
    if (!Number.isSafeInteger(version)) throw new Error('Missing SQLite data version.');
    if (db.prepare('SELECT version FROM temp.replica_version').get()?.['version'] !== version) {
      db.exec(`DELETE FROM temp.replica_version; DELETE FROM temp.replica_capacity;
        INSERT INTO temp.replica_capacity SELECT COUNT(*),COALESCE(SUM(length(CAST(canonical_envelope AS BLOB))),0) FROM main.local_outbox WHERE status ${active};`);
      db.prepare('INSERT INTO temp.replica_version VALUES (?)').run(version);
    }
    const row = db.prepare('SELECT n,total FROM temp.replica_capacity').get();
    const n = Number(row?.['n']),
      total = Number(row?.['total']);
    if (!Number.isSafeInteger(n) || !Number.isSafeInteger(total) || n < 0 || total < 0)
      throw new Error('Invalid outbox capacity.');
    return { n, total };
  }
  return {
    mutation: new NodeSqliteMutationStore(owner, provider),
    queue: new NodeSqliteQueueStore(owner, provider, true),
    reconciliation: new NodeSqliteReconciliationStore(owner, provider),
    pull: new NodeSqlitePullStore(owner, provider),
    canAccept(bytes: number) {
      const { n, total } = capacity();
      return evaluateQueueCapacity(n, total, bytes).canAccept;
    },
    pendingCount() {
      return capacity().n;
    },
    register(id: string, name: string, version: number) {
      const now = new Date().toISOString();
      db.prepare(
        "INSERT INTO local_collections (id,name,slug,schema_definition,schema_version,conflict_strategy,created_at,updated_at) VALUES (?,?,?,'{}',?,'manual',?,?) ON CONFLICT(id) DO NOTHING",
      ).run(id, name, name.replaceAll('_', '-'), version, now, now);
      const row = db
        .prepare('SELECT name,schema_version FROM local_collections WHERE id=?')
        .get(id);
      if (row?.['schema_version'] !== version || row['name'] !== name)
        throw new Error('Local schema version mismatch.');
    },
  };
}
export type ReplicaStores = ReturnType<typeof openReplicaStores>;
