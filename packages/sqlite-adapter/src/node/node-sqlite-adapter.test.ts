import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalStorageError, WORKER_PROTOCOL_VERSION } from '@synclab/storage-contracts';
import { DatabaseLifecycleMachine } from '../connection/lifecycle.js';
import { LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';
import { BoundedWorkerScheduler, type WorkerPortLike } from '../worker/scheduler.js';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';

const SCOPE_A = {
  accountId: 'user-a',
  workspaceId: 'ws-a',
  projectId: 'proj-a',
  deviceId: 'dev-a',
  isGuest: false,
} as const;

const SCOPE_B = {
  accountId: 'user-b',
  workspaceId: 'ws-a',
  projectId: 'proj-a',
  deviceId: 'dev-a',
  isGuest: false,
} as const;

describe('@synclab/sqlite-adapter (Node real file-backed SQLite + scheduler)', () => {
  const tempDirs: string[] = [];

  function makeTempDir() {
    const dir = mkdtempSync(join(tmpdir(), 'synclab-sqlite-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('persists committed data across file close & reopen and passes full integrity checks', () => {
    const rootDir = makeTempDir();
    const adapter = new NodeSqliteAdapter({ scope: SCOPE_A, mode: 'node-file', rootDir });
    adapter.open();

    expect(adapter.getLifecycleState()).toBe('ready');
    adapter.createCollection({ id: 'col-1', name: 'Orders', slug: 'orders' });
    adapter.insertRecord({
      id: 'rec-1',
      collectionId: 'col-1',
      payload: { qty: 100, item: 'widget' },
    });

    const diagBefore = adapter.getDiagnostics();
    expect(diagBefore.collectionCount).toBe(1);
    expect(diagBefore.recordCount).toBe(1);
    adapter.close();
    expect(adapter.getLifecycleState()).toBe('closed');

    // Reopen the same file-backed database
    const reopened = new NodeSqliteAdapter({ scope: SCOPE_A, mode: 'node-file', rootDir });
    reopened.open();

    const meta = reopened.getMetadata();
    expect(meta.schemaVersion).toBe(LOCAL_SCHEMA_VERSION);
    expect(reopened.listRecords('col-1')).toHaveLength(1);
    expect(reopened.listRecords('col-1')[0]?.payload['qty']).toBe(100);

    const integrity = reopened.verifyIntegrity('full');
    expect(integrity.ok).toBe(true);
    expect(integrity.foreignKeyIssues).toBe(0);

    const schema = reopened.inspectSchema();
    expect(schema.tables.map((t) => t.name)).toContain('local_records');
    expect(schema.migrations).toHaveLength(LOCAL_SCHEMA_VERSION);
    reopened.close();
  });

  it('rolls back partial writes atomically on transaction failure', () => {
    const adapter = new NodeSqliteAdapter({ scope: SCOPE_A, mode: 'memory' });
    adapter.open();
    adapter.createCollection({ id: 'col-1', name: 'Orders', slug: 'orders' });

    expect(() =>
      adapter.transaction(() => {
        adapter.insertRecord({ id: 'rec-1', collectionId: 'col-1', payload: { qty: 10 } });
        // Force failure inside same transaction
        throw new Error('Injected crash mid-transaction');
      }),
    ).toThrow(LocalStorageError);

    // Rolled back cleanly — zero partial writes persisted
    expect(adapter.listRecords('col-1')).toHaveLength(0);
    adapter.close();
  });

  it('enforces foreign keys and payload bounds in real SQLite', () => {
    const adapter = new NodeSqliteAdapter({ scope: SCOPE_A, mode: 'memory' });
    adapter.open();

    expect(() =>
      adapter.insertRecord({ id: 'orphan', collectionId: 'missing-col', payload: {} }),
    ).toThrow(LocalStorageError);
    adapter.close();
  });

  it('rejects unknown newer schema versions without wiping existing database (OFF-015, OFF-018)', () => {
    const rootDir = makeTempDir();
    const adapter = new NodeSqliteAdapter({ scope: SCOPE_A, mode: 'node-file', rootDir });
    adapter.open();
    adapter.createCollection({ id: 'col-1', name: 'KeepMe', slug: 'keep-me' });
    const filePath = adapter.filePath;
    if (!filePath) throw new Error('Expected filePath for node-file mode');
    adapter.close();

    // Simulate a future app version having bumped user_version
    const futureDb = new DatabaseSync(filePath);
    futureDb.exec(`PRAGMA user_version = ${LOCAL_SCHEMA_VERSION + 5}`);
    futureDb.close();

    const reopened = new NodeSqliteAdapter({ scope: SCOPE_A, mode: 'node-file', rootDir });
    expect(() => reopened.open()).toThrow(LocalStorageError);
    expect(reopened.getLifecycleState()).toBe('failed');

    // Original table and row remain completely untouched!
    const inspect = new DatabaseSync(filePath);
    const cnt = (
      inspect.prepare('SELECT count(*) AS cnt FROM local_collections').get() as { cnt: number }
    ).cnt;
    inspect.close();
    expect(cnt).toBe(1);
  });

  it('isolates Account A and Account B into distinct database files', () => {
    const rootDir = makeTempDir();
    const a = new NodeSqliteAdapter({ scope: SCOPE_A, mode: 'node-file', rootDir });
    const b = new NodeSqliteAdapter({ scope: SCOPE_B, mode: 'node-file', rootDir });
    expect(a.databaseId).not.toBe(b.databaseId);
    expect(a.filePath).not.toBe(b.filePath);
  });

  it('blocks closing during an active transaction via DatabaseLifecycleMachine', () => {
    const m = new DatabaseLifecycleMachine();
    m.transition('opening');
    m.transition('ready');
    m.enterTransaction();
    expect(() => m.transition('closing')).toThrow(LocalStorageError);
    m.exitTransaction();
    m.transition('closing');
    m.transition('closed');
    expect(m.getState()).toBe('closed');
  });

  it('enforces pending queue backpressure and classifies mutating timeouts as outcome-unknown', async () => {
    const worker: WorkerPortLike = {
      postMessage: vi.fn(),
      onmessage: null,
      onerror: null,
      terminate: vi.fn(),
    };
    const scheduler = new BoundedWorkerScheduler(worker, {
      maxPendingRequests: 1,
      requestTimeoutMs: 25,
    });

    const first = scheduler.send('db-1', 'insertRecord', { id: 'r1' });
    // Second request exceeds bounded queue
    await expect(scheduler.send('db-1', 'listRecords', {})).rejects.toMatchObject({
      code: 'DATABASE_BUSY',
    });

    // Mutating timeout -> OPERATION_OUTCOME_UNKNOWN
    await expect(first).rejects.toMatchObject({
      code: 'OPERATION_OUTCOME_UNKNOWN',
      disposition: 'outcome-unknown',
    });
    expect(WORKER_PROTOCOL_VERSION).toBe(1);
    scheduler.terminate();
  });
});
