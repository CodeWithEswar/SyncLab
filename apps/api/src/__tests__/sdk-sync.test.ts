import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { temporaryPostgres } from './sdk-postgres.js';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { defineCollection } from '@synclab/sdk';
import { createNodeSyncClient } from '@synclab/sdk/node';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import { InMemorySyncPushService } from '../modules/synchronization/service.js';
import { InMemoryGovernanceRepository } from '../modules/workspaces/memory-governance-repository.js';

it('recovers lost Fastify receipts and converges two file-backed replicas without crossing tenants', async () => {
  const accountId = crypto.randomUUID(),
    outsider = crypto.randomUUID();
  const gov = new InMemoryGovernanceRepository();
  gov.seedUser(accountId, 'Owner');
  gov.seedUser(outsider, 'Outsider');
  const bin = process.env['SYNCLAB_TEST_PG_BIN'];
  const pg = bin ? await temporaryPostgres(bin) : null;
  const service = pg?.service ?? new InMemorySyncPushService();
  const app = await buildApp(
    loadApiConfig({
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '4000',
      LOG_LEVEL: 'silent',
      CORS_ORIGINS: 'http://localhost:5173',
    }),
    {
      tokenVerifier: {
        async verifyAccessToken(token) {
          const userId = token === accountId ? accountId : token === outsider ? outsider : null;
          return userId
            ? {
                ok: true,
                identity: {
                  userId,
                  identityProvider: 'google',
                  displayNameHint: 'Lab',
                  avatarUrlHint: null,
                  email: 'test@example.test',
                },
              }
            : { ok: false, reason: 'invalid_token' };
        },
      },
      governanceRepository: gov,
      syncPushService: service,
      profileRepository: null,
    },
  );
  const rootDir = mkdtempSync(join(tmpdir(), 'sdk-restart-'));
  const clients = new Set<{ dispose(): Promise<void> }>();
  try {
    const headers = { authorization: 'Bearer ' + accountId };
    const workspaceId = z.object({ workspace: z.object({ id: z.string().uuid() }) }).parse(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/workspaces',
          headers,
          payload: { name: 'SDK Lab', slug: 'sdk-lab', type: 'team' },
        })
      ).json(),
    ).workspace.id;
    const projectId = z.object({ project: z.object({ id: z.string().uuid() }) }).parse(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/workspaces/' + workspaceId + '/projects',
          headers,
          payload: { name: 'SDK Test', slug: 'sdk-test' },
        })
      ).json(),
    ).project.id;
    const collectionIds = { tasks: crypto.randomUUID() };
    const tasks = defineCollection({
      name: 'tasks',
      schema: z.object({ id: z.string(), title: z.string() }),
      schemaVersion: 1,
      conflictPolicy: 'manual',
    });
    let loseResponse = true;
    function create(replicaId: string, user: string = accountId, batchSize = 1) {
      const client = createNodeSyncClient({
        rootDir,
        workspaceId,
        projectId,
        replicaId,
        accountId: user,
        collectionIds,
        collections: [tasks],
        policy: () => ({ role: 'editor', authState: 'cached' }),
        batchSize,
        connection: {
          baseUrl: 'http://127.0.0.1',
          auth: { getAccessToken: async () => user },
          fetchImpl: async (url, init) => {
            const path = new URL(String(url)).pathname;
            const result = await app.inject({
              method: 'POST',
              url: path,
              headers: {
                authorization: new Headers(init?.headers).get('authorization') ?? '',
                'content-type': 'application/json',
              },
              payload: String(init?.body),
            });
            if (path.endsWith('/push') && loseResponse && result.statusCode === 200) {
              loseResponse = false;
              throw new Error('Response lost after commit');
            }
            return new Response(result.body, {
              status: result.statusCode,
              headers: { 'content-type': 'application/json' },
            });
          },
        },
      });
      clients.add(client);
      return client;
    }
    const deviceA = crypto.randomUUID(),
      deviceB = crypto.randomUUID(),
      id = crypto.randomUUID();
    if (pg) {
      const connection = await pg.db.connect();
      try {
        await connection.query('INSERT INTO auth.users(id) VALUES ($1),($2)', [
          accountId,
          outsider,
        ]);
        await connection.query(
          "INSERT INTO workspaces(id,name,slug,created_by) VALUES ($1,'Lab','lab',$2)",
          [workspaceId, accountId],
        );
        await connection.query(
          "INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'owner')",
          [workspaceId, accountId],
        );
        await connection.query(
          "INSERT INTO projects(id,workspace_id,name,slug,created_by) VALUES ($1,$2,'SDK','sdk',$3)",
          [projectId, workspaceId, accountId],
        );
        await connection.query(
          "INSERT INTO collections(id,workspace_id,project_id,name,slug,created_by) VALUES ($1,$2,$3,'Tasks','tasks',$4)",
          [collectionIds.tasks, workspaceId, projectId, accountId],
        );
        for (const device of [deviceA, deviceB])
          await connection.query(
            "INSERT INTO devices(id,workspace_id,project_id,name,created_by) VALUES ($1,$2,$3,'Test',$4)",
            [device, workspaceId, projectId, accountId],
          );
      } finally {
        connection.release();
      }
    }
    let a = create(deviceA),
      b = create(deviceB);
    await Promise.all([a.initialize(), b.initialize()]);
    const { operationId } = await a.collection('tasks').create({ id, title: 'Draft' });
    expect((await a.push()).unknownCount).toBe(1);
    expect(await service.listChangeLog(workspaceId, projectId)).toHaveLength(1);
    await a.dispose();
    a = create(deviceA);
    await a.initialize();
    expect(await a.getPendingOperations()).toMatchObject([
      { operationId, status: 'outcome_unknown' },
    ]);
    expect((await a.sync()).acknowledgedCount).toBe(1);
    expect(await service.listChangeLog(workspaceId, projectId)).toHaveLength(1);
    expect(await service.listReceipts(workspaceId, projectId)).toHaveLength(1);
    if (pg) {
      const conn = await pg.db.connect();
      try {
        await conn.query('BEGIN');
        await conn.query('SET LOCAL ROLE authenticated');
        for (const [user, count] of [
          [accountId, 1],
          [outsider, 0],
        ] as const) {
          await conn.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [user]);
          for (const table of ['records', 'operation_receipts', 'change_log'])
            expect((await conn.query('SELECT 1 FROM public.' + table)).rowCount).toBe(count);
        }
      } finally {
        await conn.query('ROLLBACK');
        conn.release();
      }
    }
    const seen: string[] = [];
    b.subscribe('change', (e) => seen.push(e.recordId));
    await b.pull();
    expect(seen).toEqual([id]);
    expect((await b.collection('tasks').get(id))?.data['title']).toBe('Draft');
    await b.collection('tasks').update(id, { title: 'Offline edit' });
    await b.dispose();
    b = create(deviceB);
    await b.initialize();
    expect((await b.getStatus()).checkpoint).toBe('1');
    expect((await b.collection('tasks').get(id))?.data['title']).toBe('Offline edit');
    expect((await b.sync()).acknowledgedCount).toBe(1);
    await a.pull();
    expect((await a.collection('tasks').get(id))?.data['title']).toBe('Offline edit');
    await b.collection('tasks').update(id, { title: 'Local version' });
    await a.collection('tasks').update(id, { title: 'Remote version' });
    expect((await a.sync()).acknowledgedCount).toBe(1);
    if (pg) {
      // Simulate retention overtaking the offline replica in the disposable database.
      const extra = crypto.randomUUID();
      await a.collection('tasks').create({ id: extra, title: 'From snapshot' });
      expect((await a.push()).acknowledgedCount).toBe(1);
      await pg.db.query(
        'UPDATE public.project_change_cursors SET min_retained_sequence=last_sequence WHERE workspace_id=$1 AND project_id=$2',
        [workspaceId, projectId],
      );
      const beforeRecovery = await b.getPendingOperations();
      expect((await b.getStatus()).pendingCount).toBe(1);
      const recovered = await b.pull();
      expect(recovered).toMatchObject({ checkpoint: '4', pulledCount: 1, conflictedCount: 1 });
      expect(
        (
          await pg.db.query(
            'SELECT 1 FROM public.sync_snapshots WHERE project_id=$1 AND boundary_sequence=4 AND complete',
            [projectId],
          )
        ).rowCount,
      ).toBe(1);
      expect((await b.collection('tasks').get(extra))?.data['title']).toBe('From snapshot');
      await a.collection('tasks').remove(extra);
      expect((await a.push()).acknowledgedCount).toBe(1);
      expect((await b.getStatus()).pendingCount).toBe(1);
      expect(await b.getPendingOperations()).toEqual(beforeRecovery);
    } else await b.sync();
    expect((await b.collection('tasks').get(id))?.data['title']).toBe('Local version');
    const conflict = (await b.conflicts.list()).find((item) => item.status === 'open');
    if (!conflict) throw new Error('Expected concurrent updates to require manual resolution');
    await b.conflicts.resolve({
      conflictId: conflict.conflictId,
      resolvedData: { title: 'Merged' },
    });
    expect((await b.sync()).acknowledgedCount).toBe(1);
    await a.pull();
    expect((await a.collection('tasks').get(id))?.data['title']).toBe('Merged');
    const other = create(crypto.randomUUID(), outsider);
    await other.initialize();
    await expect(other.pull()).rejects.toMatchObject({ code: 'AUTHORIZATION_DENIED' });
    expect(await other.collection('tasks').list()).toEqual([]);
    await a.collection('tasks').remove(id);
    await a.sync();
    await b.pull();
    expect(await b.collection('tasks').list()).toEqual([]);
    await b.dispose();
    b = create(deviceB);
    await b.initialize();
    expect((await b.collection('tasks').get(id))?.deleted).toBe(true);
    if (pg) {
      if (process.env['SYNCLAB_TEST_SDK_LOAD'] === '1') {
        await a.dispose();
        await b.dispose();
        a = create(deviceA, accountId, 50);
        b = create(deviceB, accountId, 50);
        await a.initialize();
        await b.initialize();
        const ids = Array.from({ length: 1000 }, () => crypto.randomUUID());
        for (const [index, recordId] of ids.entries())
          await a.collection('tasks').create({ id: recordId, title: 'Batch ' + index });
        expect((await a.getStatus()).pendingCount).toBe(1000);
        const start = performance.now();
        for (let i = 0; i < 20; i++) expect((await a.push()).acknowledgedCount).toBe(50);
        expect((await a.getStatus()).pendingCount).toBe(0);
        const pushed = performance.now();
        for (let i = 0; i < 4; i++) expect((await b.pull()).pulledCount).toBe(250);
        const pulled = performance.now();
        const log = await service.listChangeLog(workspaceId, projectId, '7', 5);
        expect(log.map((row) => row.sequence)).toEqual(['8', '9', '10', '11', '12']);
        const firstPage = await service.readSnapshotPage(
          workspaceId,
          projectId,
          'default',
          accountId,
          undefined,
          undefined,
          1,
        );
        if (!firstPage?.nextAfterRecordId) throw new Error('Missing snapshot continuation');
        const continuePage = (actor: string) =>
          service.readSnapshotPage(
            workspaceId,
            projectId,
            'default',
            actor,
            firstPage.manifest.snapshotId,
            firstPage.nextAfterRecordId ?? undefined,
            1,
          );
        expect(await continuePage(outsider)).toBeNull();
        expect((await continuePage(accountId))?.manifest).toEqual(firstPage.manifest);
        const tail = ids.at(-1);
        if (!tail) throw new Error('Missing batch record');
        expect((await b.collection('tasks').get(tail))?.data['title']).toBe('Batch 999');
        await a.collection('tasks').update(tail, { title: 'After checkpoint expiry' });
        expect((await a.push()).acknowledgedCount).toBe(1);
        expect(await continuePage(accountId)).toBeNull();
        await pg.db.query(
          'UPDATE public.project_change_cursors SET min_retained_sequence=last_sequence WHERE workspace_id=$1 AND project_id=$2',
          [workspaceId, projectId],
        );
        const restoring = performance.now();
        expect((await b.pull()).pulledCount).toBe(1002);
        expect((await b.collection('tasks').get(tail))?.data['title']).toBe(
          'After checkpoint expiry',
        );
        expect((await b.collection('tasks').get(id))?.deleted).toBe(true);
        process.stdout.write(
          JSON.stringify({
            records: ids.length,
            pushMs: Math.round(pushed - start),
            pullMs: Math.round(pulled - pushed),
            recoveryMs: Math.round(performance.now() - restoring),
          }) + '\n',
        );
      }
      const connection = await pg.db.connect();
      try {
        await connection.query("UPDATE devices SET status='decommissioned' WHERE id=$1", [deviceB]);
      } finally {
        connection.release();
      }
      await expect(b.pull()).rejects.toMatchObject({ code: 'AUTHORIZATION_DENIED' });
      await b.collection('tasks').create({ id: crypto.randomUUID(), title: 'Unsent' });
      // Inspect the full fixture ledger, including rows outside the 50-item API page.
      const allReceipts = async () =>
        (
          await pg.db.query(
            'SELECT * FROM public.operation_receipts WHERE workspace_id=$1 AND project_id=$2 ORDER BY id',
            [workspaceId, projectId],
          )
        ).rows;
      const changes = async () =>
        (
          await pg.db.query(
            'SELECT sequence FROM public.change_log WHERE workspace_id=$1 AND project_id=$2',
            [workspaceId, projectId],
          )
        ).rows;
      const receipts = await allReceipts();
      await expect(b.push()).rejects.toMatchObject({ code: 'AUTHORIZATION_DENIED' });
      expect(await allReceipts()).toEqual(receipts);
      await a.dispose();
      const baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
      const recordId = crypto.randomUUID();
      const before = (await changes()).length;
      let interrupted = false;
      await new Promise<void>((resolve, reject) => {
        const child = spawn(
          process.execPath,
          [fileURLToPath(new URL('./sdk-interrupted.mjs', import.meta.url))],
          { windowsHide: true, timeout: 30000, stdio: ['pipe', 'ignore', 'inherit', 'ipc'] },
        );
        child.on('error', reject);
        child.once('message', (message) => {
          if (message === 'committed') interrupted = child.kill('SIGKILL');
        });
        child.once('close', () => resolve());
        if (!child.stdin) throw new Error('Missing child input pipe');
        child.stdin.on('error', reject);
        child.stdin.end(
          JSON.stringify({
            baseUrl,
            recordId,
            accountId,
            workspaceId,
            projectId,
            replicaId: deviceA,
            collectionIds,
            rootDir,
          }),
        );
      });
      expect(interrupted).toBe(true);
      const committed = await allReceipts();
      expect(committed).toHaveLength(receipts.length + 1);
      a = create(deviceA);
      await a.initialize();
      expect((await a.getStatus()).pendingCount).toBe(1);
      expect((await a.collection('tasks').get(recordId))?.data['title']).toBe('Interrupted');
      await delay(30500); // Allow the real in-flight lease to expire without modifying storage.
      expect((await a.sync()).acknowledgedCount).toBe(1);
      expect((await a.getStatus()).pendingCount).toBe(0);
      expect(await allReceipts()).toEqual(committed);
      expect(await changes()).toHaveLength(before + 1);
    }
  } finally {
    await Promise.all([...clients].map((c) => c.dispose()));
    await app.close();
    await pg?.close();
    rmSync(rootDir, { recursive: true, force: true });
  }
}, 120000);
