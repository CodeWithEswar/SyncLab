import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import {
  createSyncClient,
  defineCollection,
  toSdkError,
  SdkError,
  type AuthStateListener,
  type StoredRecordEnvelope,
} from './index.js';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from './testing/index.js';

const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({ id: z.string(), title: z.string() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});
const config = () => ({
  accountId: 'alice',
  workspaceId: 'lab',
  projectId: 'alpha',
  replicaId: 'device',
  storage: createInMemoryStorageAdapter(),
  transport: createMockTransportAdapter(),
  collections: [tasks],
});
const row = (id: string): StoredRecordEnvelope => ({
  collection: 'tasks',
  id,
  revision: 1,
  deleted: false,
  updatedAt: '2026-11-01T00:00:00Z',
  data: { id, title: 'Local' },
});
describe('SDK execution boundaries', () => {
  it('coalesces 10,000 wakeups into one pull and cancels pending work on disposal', async () => {
    vi.useFakeTimers();
    const pull = vi.fn(async () => ({ changes: [], nextCursor: '1' }));
    const unsubscribe = vi.fn();
    let notify: () => void = () => {
      throw new Error('Missing wakeup subscription');
    };
    const client = createSyncClient({
      ...config(),
      transport: { ...createMockTransportAdapter(), pull },
      subscribeWakeups(fn) {
        notify = fn;
        return unsubscribe;
      },
    });
    try {
      await client.initialize();
      await client.start();
      await vi.advanceTimersByTimeAsync(200);
      expect(pull).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 10000; i++) notify();
      await vi.advanceTimersByTimeAsync(200);
      expect(pull).toHaveBeenCalledTimes(2);
      notify();
      await client.dispose();
      notify();
      await vi.advanceTimersByTimeAsync(500);
      expect(pull).toHaveBeenCalledTimes(2);
      expect(unsubscribe).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
      await client.dispose();
    }
  });
  it('joins concurrent initialization, redacts errors, retries and fences disposal', async () => {
    const cfg = config();
    let release: () => void = () => {
      throw new Error('no gate');
    };
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const init = vi
      .fn()
      .mockRejectedValueOnce(new Error('sensitive'))
      .mockImplementation(() => gate);
    const c = createSyncClient({ ...cfg, storage: { ...cfg.storage, initialize: init } });
    const errors: string[] = [];
    c.subscribe('error', (e) => errors.push(e.message));
    await expect(c.initialize()).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' });
    expect(errors.join()).not.toContain('sensitive');
    const first = c.initialize();
    const second = c.initialize();
    await Promise.resolve();
    expect(init).toHaveBeenCalledTimes(2);
    const end = c.dispose();
    release();
    await expect(first).rejects.toMatchObject({ code: 'CLIENT_DISPOSED' });
    await expect(second).rejects.toMatchObject({ code: 'CLIENT_DISPOSED' });
    await end;
    expect(await c.getStatus()).toMatchObject({ lifecycle: 'disposed', activeSubscriptions: 0 });
  });
  it('invalidates cached account data and prevents reusing a database in another project', async () => {
    const cfg = config();
    let switchUser: AuthStateListener = () => {
      throw new Error('not subscribed');
    };
    const unsub = vi.fn();
    const c = createSyncClient({
      ...cfg,
      auth: {
        getAccessToken: async () => null,
        subscribe(fn) {
          switchUser = fn;
          return unsub;
        },
      },
    });
    await c.initialize();
    await expect(c.sync()).rejects.toMatchObject({ code: 'AUTHENTICATION_REQUIRED' });
    switchUser({ accountId: 'other', accessToken: null });
    await expect(c.collection('tasks').list()).rejects.toMatchObject({ code: 'CLIENT_DISPOSED' });
    await c.dispose();
    expect(unsub).toHaveBeenCalledOnce();
    await expect(
      createSyncClient({ ...cfg, projectId: 'beta' }).initialize(),
    ).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' });
  });
  it('bounds uncooperative token and network providers and keeps unknown operations', async () => {
    const cfg = config();
    const wait = () => new Promise<never>(() => undefined);
    const c = createSyncClient({
      ...cfg,
      timeoutMs: 100,
      transport: { ...cfg.transport, push: wait },
    });
    await c.initialize();
    await c.collection('tasks').create({ id: 'slow', title: 'verify' });
    await expect(c.push()).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' });
    expect(await c.getPendingOperations()).toMatchObject([{ status: 'outcome_unknown' }]);
    await c.dispose();
    const second = createSyncClient({
      ...config(),
      timeoutMs: 100,
      auth: { getAccessToken: wait },
    });
    await second.initialize();
    await expect(second.pull()).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' });
    await second.dispose();
  });
  it('applies paginated changes and never skips a failed page', async () => {
    const cfg = config();
    const seen: string[] = [];
    const c = createSyncClient({
      ...cfg,
      transport: {
        ...cfg.transport,
        async pull(cursor) {
          return cursor
            ? { nextCursor: 'second', changes: [row('b'), { ...row('bad'), data: {} }] }
            : { nextCursor: 'first', changes: [row('a')], hasMore: true };
        },
      },
    });
    c.subscribe('change', (e) => seen.push(e.recordId));
    await c.initialize();
    await expect(c.pull()).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' });
    expect(await c.getStatus()).toMatchObject({ checkpoint: 'first', pendingCount: 0 });
    expect(seen).toEqual(['a']);
    expect(await c.collection('tasks').get('b')).toBeNull();
    await c.dispose();
  });
  it('rolls back a partially staged page when local edits conflict', async () => {
    const cfg = config();
    const c = createSyncClient({
      ...cfg,
      transport: {
        ...cfg.transport,
        async pull() {
          return { nextCursor: 'new', changes: [row('b'), row('a')] };
        },
      },
    });
    await c.initialize();
    await c.collection('tasks').create({ id: 'a', title: 'Keep' });
    await expect(c.pull()).rejects.toMatchObject({ code: 'REVISION_CONFLICT' });
    expect(await c.collection('tasks').get('b')).toBeNull();
    expect((await c.getStatus()).checkpoint).toBeNull();
    await c.dispose();
  });
  it('preserves missing receipts, bounds pushes and ignores foreign acknowledgements', async () => {
    const cfg = config();
    const push = vi
      .fn<typeof cfg.transport.push>()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ operationId: 'other', status: 'acknowledged' }]);
    const c = createSyncClient({ ...cfg, batchSize: 1, transport: { ...cfg.transport, push } });
    await c.initialize();
    for (const id of ['a', 'b']) await c.collection('tasks').create({ id, title: id });
    expect((await c.push()).unknownCount).toBe(1);
    await expect(c.push()).rejects.toMatchObject({ code: 'PROTOCOL_INCOMPATIBLE' });
    expect(push.mock.calls[0]?.[0]).toHaveLength(1);
    expect((await c.getPendingOperations()).map((op) => op.status)).toEqual([
      'outcome_unknown',
      'pending_sync',
    ]);
    await c.dispose();
  });
  it('recovers the same identity by receipt after loss without sending twice', async () => {
    const cfg = config();
    const push = vi.fn<typeof cfg.transport.push>(async (ops, ctx) => {
      await cfg.transport.push(ops, ctx);
      throw new Error('private');
    });
    const c = createSyncClient({ ...cfg, transport: { ...cfg.transport, push } });
    await c.initialize();
    await c.collection('tasks').create({ id: 'a', title: 'x' });
    await expect(c.push()).rejects.toMatchObject({ code: 'NETWORK_UNAVAILABLE' });
    expect((await c.push()).acknowledgedCount).toBe(1);
    expect(push).toHaveBeenCalledOnce();
    await c.dispose();
  });
  it('enforces limits, cancellation, paused state, optimistic edits and complete manifests', async () => {
    const cfg = config();
    expect(() => createSyncClient({ ...cfg, maxQueryLimit: NaN })).toThrow();
    const c = createSyncClient({ ...cfg, maxQueryLimit: 1 });
    const list = c.collection('tasks');
    await expect(list.list()).rejects.toMatchObject({ code: 'CLIENT_NOT_INITIALIZED' });
    await c.initialize();
    await c.initialize();
    await c.start();
    await c.start();
    c.pause();
    await expect(c.sync()).rejects.toThrow();
    await c.resume();
    await expect(c.sync({ signal: AbortSignal.abort() })).rejects.toMatchObject({
      code: 'OPERATION_CANCELLED',
    });
    for (const id of ['a', 'b']) await list.create({ id, title: id });
    expect((await c.consistency.createManifest('tasks')).recordCount).toBe(2);
    expect(await c.getPendingOperations({ offset: 1, limit: 1 })).toMatchObject([
      { recordId: 'b' },
    ]);
    await expect(c.getPendingOperations({ limit: 501 })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    const outcomes = await Promise.allSettled(
      ['one', 'two'].map((title) => list.update('a', { title }, { expectedRevision: 1 })),
    );
    expect(outcomes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await c.getDiagnostics()).metrics?.committed).toBe(3);
    expect(
      JSON.stringify(
        new SdkError({
          code: 'NETWORK_UNAVAILABLE',
          message: 'private',
          correlationId: 'private',
          safeDetails: { token: 'private' },
        }),
      ),
    ).not.toContain('private');
    expect(JSON.stringify(toSdkError(new Error('private')))).not.toContain('private');
    await c.dispose();
  });
});
