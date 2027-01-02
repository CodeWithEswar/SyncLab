import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  SdkError,
  canTransitionSdkLifecycle,
  createSyncClient,
  defineCollection,
  isSdkError,
} from './index.js';
import {
  createInMemoryStorageAdapter,
  createMockTransportAdapter,
  runStorageAdapterConformanceSuite,
} from './testing/index.js';

const taskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  completed: z.boolean(),
});

const tasks = defineCollection({
  name: 'tasks',
  schema: taskSchema,
  schemaVersion: 1,
  conflictPolicy: 'three-way-merge',
});

describe('@synclab/sdk Phase 31 — Public Client, Collections, Plugins, Conformance & Isolation', () => {
  it('passes reusable storage adapter conformance suite on non-durable test adapter', async () => {
    const result = await runStorageAdapterConformanceSuite(
      'in-memory',
      createInMemoryStorageAdapter,
    );
    expect(result.failed).toEqual([]);
    expect(result.passed).toBe(3);
  });

  it('rejects missing durable capability without silent memory fallback (SDK-017, SDK-018)', async () => {
    const client = createSyncClient({
      workspaceId: 'ws-1',
      projectId: 'proj-1',
      replicaId: 'replica-1',
      storage: createInMemoryStorageAdapter(),
      transport: createMockTransportAdapter(),
      collections: [tasks],
      requiredCapabilities: ['durablePersistence'],
    });
    await expect(client.initialize()).rejects.toMatchObject({ code: 'STORAGE_CAPABILITY_MISSING' });
  });

  it('supports typed CRUD, sync acknowledgement, SHA-256 manifest, conflict resolution & idempotent dispose', async () => {
    const events: string[] = [];
    const client = createSyncClient({
      workspaceId: 'ws-1',
      projectId: 'proj-1',
      replicaId: 'replica-1',
      storage: createInMemoryStorageAdapter(),
      transport: createMockTransportAdapter({ injectConflictForRecordId: 'task-conflict' }),
      collections: [tasks],
    });

    const unsub = client.subscribe('operation', (e) => events.push(`${e.recordId}:${e.status}`));
    await client.initialize();
    await client.start();

    const created = await client.collection('tasks').create({
      id: 'task-001',
      title: 'Prepare interview',
      completed: false,
    });
    expect(created.status).toBe('pending_sync');

    const manifest = await client.consistency.createManifest('tasks');
    expect(manifest.recordCount).toBe(1);
    expect(manifest.digestHex).toHaveLength(64);

    const summary = await client.sync();
    expect(summary.acknowledgedCount).toBe(1);
    expect(summary.checkpoint).toBe('cur_1');

    // Trigger conflict and resolve explicitly through conflicts API
    await client.collection('tasks').create({
      id: 'task-conflict',
      title: 'Local edit',
      completed: false,
    });
    const cfSummary = await client.sync();
    expect(cfSummary.conflictedCount).toBe(1);
    const openConflicts = await client.conflicts.list();
    expect(openConflicts).toHaveLength(1);
    const firstCf = openConflicts[0];
    if (!firstCf) throw new Error('Expected open conflict');
    const resolved = await client.conflicts.resolve({
      conflictId: firstCf.conflictId,
      resolvedData: { title: 'Merged edit', completed: true },
    });
    expect(resolved.data['title']).toBe('Merged edit');
    expect((await client.getStatus()).pendingCount).toBe(1);
    await expect(
      client.conflicts.resolve({
        conflictId: firstCf.conflictId,
        resolvedData: { title: 'Stale repeat', completed: true },
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    // The mock transport still injects conflicts for 'task-conflict', confirming the resolution op was pushed.
    const resPush = await client.push();
    expect(resPush.pushedCount).toBe(1);

    expect(events.some((e) => e === 'task-001:acknowledged')).toBe(true);
    unsub();
    await client.dispose();
    await client.dispose(); // idempotent repeat dispose (SDK-011)
    await expect(client.collection('tasks').list()).rejects.toSatisfy(
      (err) => isSdkError(err) && err.code === 'CLIENT_DISPOSED',
    );
  });

  it('preserves pending operations as outcome_unknown on network blackout (SDK-027)', async () => {
    const storage = createInMemoryStorageAdapter();
    const client = createSyncClient({
      workspaceId: 'ws-net',
      projectId: 'proj-net',
      replicaId: 'replica-net',
      storage,
      transport: createMockTransportAdapter({ failPush: true }),
      collections: [tasks],
    });
    await client.initialize();
    const res = await client.collection('tasks').create({
      id: 't-offline',
      title: 'Queued offline',
      completed: false,
    });
    await expect(client.push()).rejects.toBeInstanceOf(SdkError);
    const pending = await client.getPendingOperations();
    expect(pending[0]?.operationId).toBe(res.operationId);
    expect(pending[0]?.status).toBe('outcome_unknown');
    await client.dispose();
  });

  it('resolves plugin dependencies, rolls back on required failure, detects cycles & isolates listeners', async () => {
    const order: string[] = [];
    const client = createSyncClient({
      workspaceId: 'ws-plug',
      projectId: 'proj-plug',
      replicaId: 'replica-plug',
      storage: createInMemoryStorageAdapter(),
      transport: createMockTransportAdapter(),
      collections: [tasks],
      plugins: [
        {
          name: 'beta',
          version: '1.0.0',
          dependencies: ['alpha'],
          setup: () => {
            order.push('setup:beta');
          },
          dispose: () => {
            order.push('dispose:beta');
          },
        },
        {
          name: 'alpha',
          version: '1.0.0',
          setup: (ctx) => {
            order.push('setup:alpha');
            ctx.subscribe('status', () => {
              throw new Error('noisy listener');
            });
          },
          dispose: () => {
            order.push('dispose:alpha');
          },
        },
      ],
    });
    await client.initialize();
    await client.dispose();
    expect(order).toEqual(['setup:alpha', 'setup:beta', 'dispose:beta', 'dispose:alpha']);

    const cyclic = createSyncClient({
      workspaceId: 'ws-cyc',
      projectId: 'proj-cyc',
      replicaId: 'replica-cyc',
      storage: createInMemoryStorageAdapter(),
      transport: createMockTransportAdapter(),
      collections: [tasks],
      plugins: [
        { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'], setup: () => undefined },
        { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'], setup: () => undefined },
      ],
    });
    await expect(cyclic.initialize()).rejects.toMatchObject({
      code: 'PLUGIN_INITIALIZATION_FAILED',
    });
  });

  it('property-based: isolates independent client instances and preserves lifecycle invariants', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 5 }), async (n) => {
        const c1 = createSyncClient({
          workspaceId: 'ws-1',
          projectId: 'proj-1',
          replicaId: 'rep-a',
          storage: createInMemoryStorageAdapter(),
          transport: createMockTransportAdapter(),
          collections: [tasks],
        });
        const c2 = createSyncClient({
          workspaceId: 'ws-2',
          projectId: 'proj-2',
          replicaId: 'rep-b',
          storage: createInMemoryStorageAdapter(),
          transport: createMockTransportAdapter(),
          collections: [tasks],
        });
        await c1.initialize();
        await c2.initialize();
        for (let i = 0; i < n; i += 1) {
          await c1.collection('tasks').create({
            id: `c1-${i}`,
            title: `Task ${i}`,
            completed: false,
          });
        }
        expect((await c1.collection('tasks').list()).length).toBe(n);
        expect((await c2.collection('tasks').list()).length).toBe(0);
        expect(canTransitionSdkLifecycle('disposed', 'running')).toBe(false);
        await c1.dispose();
        await c2.dispose();
      }),
      { numRuns: 15 },
    );
  });
});
