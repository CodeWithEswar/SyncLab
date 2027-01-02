import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { NodeSqliteAdapter } from '@synclab/sqlite-adapter/node';
import { openReplicaStores } from '@synclab/sqlite-adapter';
import { defineCollection } from './index.js';
import { createSqliteClient } from './sqlite.js';
import { createNodeSyncClient } from './node.js';

it('rolls back when SQLite runs out of pages and keeps previously queued edits across reopen', async () => {
  const id = () => crypto.randomUUID();
  const rootDir = mkdtempSync(join(tmpdir(), 'sdk-quota-'));
  const options = {
    rootDir,
    accountId: id(),
    workspaceId: id(),
    projectId: id(),
    replicaId: id(),
    collections: [
      defineCollection({
        name: 'tasks',
        schema: z.strictObject({ id: z.uuid(), title: z.string() }),
        schemaVersion: 1,
        conflictPolicy: 'manual',
      }),
    ],
    collectionIds: { tasks: id() },
    policy: () => ({ role: null, authState: 'guest-local' as const }),
  };
  const original = id(),
    next = id();
  const adapter = new NodeSqliteAdapter({
    rootDir,
    mode: 'node-file',
    scope: {
      accountId: options.accountId,
      workspaceId: options.workspaceId,
      projectId: options.projectId,
      deviceId: options.replicaId,
      isGuest: true,
    },
  });
  const client = createSqliteClient(options, async (scope) => {
    adapter.open();
    return {
      stores: openReplicaStores(scope, adapter.createMutationStore()),
      close: () => adapter.close(),
    };
  });
  const reopened = createNodeSyncClient(options);
  try {
    await client.initialize();
    await client.collection('tasks').create({ id: original, title: 'Already saved' });
    const queue = await client.getPendingOperations();
    expect(queue).toHaveLength(1);
    const db = adapter.createMutationStore();
    const pages = Number(db.prepare('PRAGMA page_count').get()?.['page_count']);
    expect(pages).toBeGreaterThan(0);
    // Limit just this test connection. No free space is consumed outside the small fixture.
    expect(db.prepare('PRAGMA max_page_count=' + pages).get()?.['max_page_count']).toBe(pages);
    const payload = { id: next, title: 'a'.repeat(16000) };
    await expect(client.collection('tasks').create(payload)).rejects.toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
    });
    expect(await client.getPendingOperations()).toEqual(queue);
    expect(await client.collection('tasks').get(next)).toBeNull();
    expect(adapter.verifyIntegrity().ok).toBe(true);
    await client.dispose();
    // Model a disconnected replica left closed for a month without waiting in real time.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await reopened.initialize();
    expect(await reopened.getPendingOperations()).toEqual(queue);
    expect((await reopened.collection('tasks').get(original))?.data['title']).toBe('Already saved');
    expect(await reopened.collection('tasks').get(next)).toBeNull();
    await reopened.collection('tasks').create(payload);
    expect((await reopened.getStatus()).pendingCount).toBe(2);
  } finally {
    vi.useRealTimers();
    await Promise.all([client.dispose(), reopened.dispose()]);
    rmSync(rootDir, { recursive: true, force: true, maxRetries: 3 });
  }
});
