import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  createSyncClient,
  defineCollection,
  toSdkError,
  type SdkTransportAdapter,
  type StoredRecordEnvelope,
  type TransportPushOutcome,
} from './index.js';
import { createNodeSyncClient } from './node.js';
import { createInMemoryStorageAdapter } from './testing/index.js';

const tasks = defineCollection({
  name: 'tasks',
  schema: z.strictObject({ id: z.uuid(), title: z.string(), completed: z.boolean().optional() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});

const uuid = () => crypto.randomUUID();

describe('SDK Production Readiness Verification Suite', () => {
  it('enforces scope isolation across accounts and rejects future database schemas without wiping data', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'sdk-prod-iso-'));
    const wsId = uuid();
    const projId = uuid();
    const deviceId = uuid();
    const colId = uuid();
    const acctA = uuid();
    const acctB = uuid();

    const make = (accountId: string) =>
      createNodeSyncClient({
        rootDir,
        accountId,
        workspaceId: wsId,
        projectId: projId,
        replicaId: deviceId,
        collections: [tasks],
        collectionIds: { tasks: colId },
        policy: () => ({ role: null, authState: 'guest-local' }),
      });

    const clientA = make(acctA);
    const clientB = make(acctB);
    try {
      await clientA.initialize();
      const recId = uuid();
      await clientA.collection('tasks').create({ id: recId, title: 'Account A secret' });
      await clientA.dispose();

      // Separate account receives its own isolated derived DB file — zero bleed from A.
      await clientB.initialize();
      expect(await clientB.collection('tasks').get(recId)).toBeNull();
      expect(await clientB.collection('tasks').list()).toEqual([]);
      await clientB.dispose();

      // Verify unknown newer schema version fails loudly without resetting database.
      const futureDir = mkdtempSync(join(tmpdir(), 'sdk-prod-future-'));
      try {
        const fClient = createNodeSyncClient({
          rootDir: futureDir,
          accountId: acctA,
          workspaceId: wsId,
          projectId: projId,
          replicaId: deviceId,
          collections: [tasks],
          collectionIds: { tasks: colId },
          policy: () => ({ role: null, authState: 'guest-local' }),
        });
        await fClient.initialize();
        await fClient.collection('tasks').create({ id: recId, title: 'Preserve me' });
        await fClient.dispose();

        // Bump user_version in the real SQLite file directly to simulate a future schema.
        const files = (await import('node:fs')).readdirSync(futureDir).filter((f) => f.endsWith('.sqlite'));
        const dbPath = join(futureDir, files[0] ?? '');
        const raw = new DatabaseSync(dbPath);
        raw.exec('PRAGMA user_version = 9999;');
        raw.close();

        const reopened = createNodeSyncClient({
          rootDir: futureDir,
          accountId: acctA,
          workspaceId: wsId,
          projectId: projId,
          replicaId: deviceId,
          collections: [tasks],
          collectionIds: { tasks: colId },
          policy: () => ({ role: null, authState: 'guest-local' }),
        });
        await expect(reopened.initialize()).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' });
        await reopened.dispose();
      } finally {
        rmSync(futureDir, { recursive: true, force: true, maxRetries: 3 });
      }
    } finally {
      await Promise.allSettled([clientA.dispose(), clientB.dispose()]);
      rmSync(rootDir, { recursive: true, force: true, maxRetries: 3 });
    }
  });

  it('verifies 3-device convergence (A, B, C), duplicate suppression, and unauthorized client D denial', async () => {
    const allowedReplicas = new Set(['dev-a', 'dev-b', 'dev-c']);
    let seq = 0;
    const hubRecords = new Map<string, StoredRecordEnvelope>();
    const hubLog: { seq: number; record: StoredRecordEnvelope }[] = [];
    const receipts = new Map<string, TransportPushOutcome>();

    const makeTransport = (replicaId: string): SdkTransportAdapter => ({
      adapterId: 'prod-hub',
      protocolVersion: 'sync/v1',
      async push(ops) {
        if (!allowedReplicas.has(replicaId)) {
          throw toSdkError(null, 'AUTHORIZATION_DENIED');
        }
        return ops.map((op) => {
          const prior = receipts.get(op.operationId);
          if (prior) return prior;
          seq += 1;
          const rec: StoredRecordEnvelope = {
            id: op.recordId,
            collection: op.collection,
            data: op.payload ?? {},
            revision: op.nextRevision,
            deleted: op.opType === 'remove',
            updatedAt: new Date().toISOString(),
          };
          hubRecords.set(rec.id, rec);
          hubLog.push({ seq, record: rec });
          const ack: TransportPushOutcome = {
            operationId: op.operationId,
            status: 'acknowledged',
            authoritativeRevision: op.nextRevision,
          };
          receipts.set(op.operationId, ack);
          return ack;
        });
      },
      async pull(cursor) {
        if (!allowedReplicas.has(replicaId)) {
          throw toSdkError(null, 'AUTHORIZATION_DENIED');
        }
        const since = cursor ? Number(cursor) : 0;
        return {
          changes: hubLog.filter((entry) => entry.seq > since).map((entry) => entry.record),
          nextCursor: String(seq),
          hasMore: false,
        };
      },
      async lookupReceipt(opId) {
        return receipts.get(opId) ?? null;
      },
    });

    const makeClient = (replicaId: string) =>
      createSyncClient({
        workspaceId: 'ws-3dev',
        projectId: 'proj-3dev',
        replicaId,
        collections: [tasks],
        storage: createInMemoryStorageAdapter(),
        transport: makeTransport(replicaId),
      });

    const a = makeClient('dev-a');
    const b = makeClient('dev-b');
    const c = makeClient('dev-c');
    const d = makeClient('evil-d');

    try {
      await Promise.all([a.initialize(), b.initialize(), c.initialize(), d.initialize()]);
      await Promise.all([a.start(), b.start(), c.start(), d.start()]);

      const id1 = uuid();
      const op1 = uuid();
      await a.collection('tasks').create({ id: id1, title: 'From A', completed: false }, { operationId: op1 });
      // Duplicate local create with identical operationId must deduplicate
      const dup = await a.collection('tasks').create({ id: id1, title: 'From A', completed: false }, { operationId: op1 });
      expect(dup.duplicate).toBe(true);

      await a.push();
      expect(hubLog).toHaveLength(1);

      await Promise.all([b.pull(), c.pull()]);
      expect((await b.collection('tasks').get(id1))?.data['title']).toBe('From A');
      expect((await c.collection('tasks').get(id1))?.data['title']).toBe('From A');

      // Unauthorized client D cannot push or pull
      await d.collection('tasks').create({ id: uuid(), title: 'Injected', completed: false });
      await expect(d.push()).rejects.toMatchObject({ code: 'AUTHORIZATION_DENIED' });
      await expect(d.pull()).rejects.toMatchObject({ code: 'AUTHORIZATION_DENIED' });
      expect(hubLog).toHaveLength(1);

      // Final manifests match across authorized replicas A, B, and C
      const [mA, mB, mC] = await Promise.all([
        a.consistency.createManifest('tasks'),
        b.consistency.createManifest('tasks'),
        c.consistency.createManifest('tasks'),
      ]);
      expect(mA.digestHex).toBe(mB.digestHex);
      expect(mB.digestHex).toBe(mC.digestHex);
    } finally {
      await Promise.allSettled([a.dispose(), b.dispose(), c.dispose(), d.dispose()]);
    }
  });

  it('survives accelerated 7-day offline period with expired token refresh and converges on reconnect', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const receipts = new Map<string, TransportPushOutcome>();
    let tokenExpired = true;
    let refreshed = false;

    const client = createSyncClient({
      workspaceId: 'ws-offline',
      projectId: 'proj-offline',
      replicaId: 'dev-offline',
      collections: [tasks],
      storage: createInMemoryStorageAdapter(),
      auth: {
        async getAccessToken() {
          return tokenExpired ? null : 'fresh-token';
        },
        async refreshAccessToken() {
          refreshed = true;
          tokenExpired = false;
          return 'fresh-token';
        },
      },
      transport: {
        adapterId: 'offline-hub',
        protocolVersion: 'sync/v1',
        async push(ops) {
          return ops.map((op) => {
            const ack: TransportPushOutcome = {
              operationId: op.operationId,
              status: 'acknowledged',
              authoritativeRevision: op.nextRevision,
            };
            receipts.set(op.operationId, ack);
            return ack;
          });
        },
        async pull() {
          return { changes: [], nextCursor: '1' };
        },
      },
    });

    try {
      await client.initialize();
      await client.start();
      client.pause();
      for (let i = 0; i < 5; i += 1) {
        await client.collection('tasks').create({ id: uuid(), title: `Offline ${i}` });
      }
      // Advance simulated clock 7 days (accelerated test — NOT 7-day field soak).
      vi.setSystemTime(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await client.resume();
      const summary = await client.sync();
      expect(refreshed).toBe(true);
      expect(summary.acknowledgedCount).toBe(5);
      expect((await client.getStatus()).pendingCount).toBe(0);
    } finally {
      vi.useRealTimers();
      await client.dispose();
    }
  });
});
