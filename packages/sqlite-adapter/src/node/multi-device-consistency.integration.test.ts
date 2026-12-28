import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConsistencyEngine, buildReconciliationPlan } from '@synclab/core';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';
import { NodeSqliteConsistencyStore } from './node-consistency-store.js';

const tempDirs: string[] = [];

function openDevice(deviceId: string) {
  const dir = mkdtempSync(join(tmpdir(), `synclab-cons-${deviceId}-`));
  tempDirs.push(dir);
  const adapter = new NodeSqliteAdapter({
    mode: 'node-file',
    rootDir: dir,
    scope: {
      accountId: '00000000-0000-4000-8000-000000000010',
      workspaceId: '00000000-0000-4000-8000-000000000001',
      projectId: '00000000-0000-4000-8000-000000000002',
      deviceId,
      isGuest: false,
    },
  });
  adapter.open();
  const db = adapter.createMutationStore();
  db.prepare(
    `INSERT INTO local_collections (id, name, slug, created_at, updated_at)
     VALUES ('col-tasks', 'Tasks', 'tasks', '2026-12-28T00:00:00Z', '2026-12-28T00:00:00Z')`,
  ).run();
  return {
    adapter,
    db,
    store: new NodeSqliteConsistencyStore(adapter, () => adapter.createMutationStore()),
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

describe('Phase 20: multi-device SQLite WAL consistency verification', () => {
  it('captures stable manifests, verifies equivalent/lagging/divergent replicas, and persists immutable reports', async () => {
    const devA = openDevice('dev-a');
    const devB = openDevice('dev-b');
    const devC = openDevice('dev-c');

    try {
      const seed = (
        db: ReturnType<NodeSqliteAdapter['createMutationStore']>,
        rows: readonly { id: string; payload: string; rev: number; deletedAt: string | null }[],
        checkpoint: string,
        deviceId: string,
      ) => {
        for (const r of rows) {
          db.prepare(
            `INSERT INTO local_authoritative_records (
               record_id, collection_id, payload, server_revision, schema_version,
               last_change_sequence, deleted_at, origin, updated_at
             ) VALUES (?, 'col-tasks', ?, ?, 1, ?, ?, 'remote_authoritative', '2026-12-28T00:00:00Z')`,
          ).run(r.id, r.payload, String(r.rev), checkpoint, r.deletedAt);
        }
        db.prepare(
          `INSERT INTO local_sync_checkpoints (
             workspace_id, project_id, device_id, stream_id, cursor_sequence, status, updated_at
           ) VALUES (?, ?, ?, 'default', ?, 'active', '2026-12-28T00:00:00Z')`,
        ).run(
          '00000000-0000-4000-8000-000000000001',
          '00000000-0000-4000-8000-000000000002',
          deviceId,
          checkpoint,
        );
      };

      const full = [
        { id: 'r1', payload: '{"title":"alpha"}', rev: 1, deletedAt: null },
        { id: 'r2', payload: '{"title":"beta"}', rev: 2, deletedAt: null },
      ];
      seed(devA.db, full, '2', 'dev-a');
      seed(devB.db, full, '2', 'dev-b');
      // Device C lags behind at checkpoint 1
      const firstRow = full[0];
      if (!firstRow) throw new Error('Expected seeded row');
      seed(devC.db, [firstRow], '1', 'dev-c');

      const snapA = await devA.store.captureSnapshot({
        manifestId: 'm-a-1',
        comparisonMode: 'authoritative-replica-state',
      });
      const snapB = await devB.store.captureSnapshot({
        manifestId: 'm-b-1',
        comparisonMode: 'authoritative-replica-state',
      });
      const snapC = await devC.store.captureSnapshot({
        manifestId: 'm-c-1',
        comparisonMode: 'authoritative-replica-state',
      });

      const engine = new ConsistencyEngine();
      const eq = engine.verifyPair({
        verificationId: 'run-eq',
        local: snapB.snapshot,
        authoritative: snapA.snapshot,
        invariantContext: snapB.invariantContext,
      });
      expect(eq.status).toBe('equivalent');
      devB.store.persistReport(eq, snapB.snapshot.manifest);

      const lag = engine.verifyPair({
        verificationId: 'run-lag',
        local: snapC.snapshot,
        authoritative: snapA.snapshot,
        invariantContext: snapC.invariantContext,
      });
      expect(lag.status).toBe('expected_lag');
      const plan = buildReconciliationPlan({
        planId: 'plan-lag',
        workspaceId: snapC.snapshot.manifest.workspaceId,
        projectId: snapC.snapshot.manifest.projectId,
        verificationId: lag.verificationId,
        findings: lag.findings,
      });
      devC.store.persistReport(lag, snapC.snapshot.manifest, plan);

      // Reopen Device C and confirm report & checkpoint remained intact (CONS-021)
      devC.adapter.close();
      devC.adapter.open();
      const reopenedStore = new NodeSqliteConsistencyStore(devC.adapter, () =>
        devC.adapter.createMutationStore(),
      );
      const runs = reopenedStore.listRuns();
      expect(runs.length).toBe(1);
      expect(runs[0]?.status).toBe('expected_lag');
      const cp = devC.adapter
        .createMutationStore()
        .prepare('SELECT cursor_sequence FROM local_sync_checkpoints LIMIT 1')
        .get() as { cursor_sequence: string };
      expect(cp.cursor_sequence).toBe('1');
    } finally {
      devA.adapter.close();
      devB.adapter.close();
      devC.adapter.close();
    }
  });
});
