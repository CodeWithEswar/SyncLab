import {
  createSyncClient,
  defineCollection,
  toSdkError,
  type SyncClient,
  type SdkLifecycleState,
} from '@synclab/sdk';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from '@synclab/sdk/testing';
import { z } from 'zod';
export const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({
    id: z.string().uuid(),
    title: z.string().min(1).max(80),
    completed: z.boolean(),
  }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});
export const action = z.object({
  name: z.enum([
    'initialize',
    'start',
    'pause',
    'stop',
    'dispose',
    'create',
    'update',
    'remove',
    'sync',
    'offline',
    'online',
  ]),
  id: z.string().uuid().optional(),
});
export type Action = z.infer<typeof action>;
export interface Line {
  eventId: string;
  timestamp: string;
  phase: string;
  severity: 'error' | 'success' | 'info' | 'warning';
  message: string;
  durationMs?: number;
}
export const line = (
  phase: string,
  message: string,
  severity: Line['severity'] = 'info',
): Line => ({
  phase,
  message,
  severity,
  eventId: crypto.randomUUID(),
  timestamp: new Date().toISOString(),
});
export interface View {
  lifecycle: SdkLifecycleState;
  online: boolean;
  records: readonly {
    id: string;
    title: string;
    revision: number;
    completed: boolean;
    deleted: boolean;
  }[];
  operations: readonly {
    operationId: string;
    recordId: string;
    status: string;
    attempts: number;
    opType: string;
  }[];
  events: Line[];
  error: string | null;
}
export const initial = (): View => ({
  lifecycle: 'created',
  online: true,
  records: [],
  operations: [],
  events: [line('client', 'SDK client created. Awaiting initialization.')],
  error: null,
});
export interface Lab {
  run: (command: Action) => Promise<View>;
  close: () => Promise<void>;
}
export function localLab(durable?: SyncClient<readonly [typeof tasks]>): Lab {
  let online = !durable;
  const mock = createMockTransportAdapter();
  const events: Line[] = [];
  const client =
    durable ??
    createSyncClient({
      workspaceId: 'sdk-lab',
      projectId: 'temporary',
      replicaId: 'browser',
      maxQueryLimit: 100,
      collections: [tasks],
      storage: createInMemoryStorageAdapter(),
      transport: {
        ...mock,
        async push(ops, ctx) {
          if (!online) throw toSdkError(null, 'NETWORK_UNAVAILABLE');
          events.push(line('push', ops.length + ' operations sent to mock transport.'));
          return mock.push(ops, ctx);
        },
        async pull(cursor, ctx) {
          if (!online) throw toSdkError(null, 'NETWORK_UNAVAILABLE');
          const result = await mock.pull(cursor, ctx);
          events.push(line('pull', result.changes.length + ' changes · ' + result.nextCursor));
          return result;
        },
      },
    });
  client.subscribe('operation', (e) =>
    events.push(
      line(
        'operation',
        e.status + ' · ' + e.operationId,
        e.status === 'acknowledged' ? 'success' : 'info',
      ),
    ),
  );
  client.subscribe('status', (e) =>
    events.push(line('status', e.lifecycle + ' · ' + e.pendingCount + ' pending')),
  );
  client.subscribe('error', (e) =>
    events.push(line('error', e.code + (e.correlationId ? ' · ' + e.correlationId : ''), 'error')),
  );
  client.subscribe('change', (e) => events.push(line('change', e.collection + ' · ' + e.recordId)));
  client.subscribe('conflict', (e) => events.push(line('conflict', e.conflictId, 'warning')));
  const collection = client.collection('tasks');
  return {
    close: () => client.dispose(),
    async run({ name, id }) {
      const start = performance.now();
      let error: string | null = null;
      try {
        switch (name) {
          case 'initialize':
            await client.initialize();
            events.push(
              line('storage', durable ? 'SQLite / OPFS opened.' : 'Temporary storage opened.'),
            );
            break;
          case 'start':
            await client.start();
            break;
          case 'pause':
            client.pause();
            break;
          case 'stop':
            client.stop();
            break;
          case 'dispose':
            await client.dispose();
            break;
          case 'offline':
          case 'online':
            online = name === 'online';
            break;
          case 'create': {
            const next = crypto.randomUUID();
            await collection.create({
              id: next,
              title: 'Task ' + next.slice(0, 6),
              completed: false,
            });
            break;
          }
          case 'update':
          case 'remove': {
            const rec = id && (await collection.get(id));
            if (!rec) throw toSdkError(null, 'VALIDATION_FAILED');
            const expectedRevision = rec.revision;
            if (name === 'update')
              await collection.update(
                rec.id,
                { completed: !rec.data['completed'] },
                { expectedRevision },
              );
            else await collection.remove(rec.id, { expectedRevision });
            break;
          }
          case 'sync': {
            const result = await client.sync();
            if (result.unknownCount || result.rejectedCount || result.conflictedCount)
              throw toSdkError(null, 'OUTCOME_UNKNOWN');
            break;
          }
        }
        events.push({
          ...line(
            name,
            name === 'sync'
              ? 'Sync cycle completed.'
              : name === 'create'
                ? 'Created local record + outbox entry.'
                : name === 'online' || name === 'offline'
                  ? 'Mock transport is ' + name + '.'
                  : 'Completed.',
            'success',
          ),
          durationMs: performance.now() - start,
        });
      } catch (e) {
        const err = toSdkError(e);
        error = err.code + ' · ' + err.recommendedAction;
        events.push(line(name, err.code, 'error'));
      }
      const { lifecycle } = await client.getStatus();
      const ready = ['ready', 'running', 'paused', 'stopped'].includes(lifecycle);
      const records = ready
        ? (await collection.list({ includeDeleted: true })).map((r) => ({
            id: r.id,
            title: r.deleted ? 'Deleted task' : String(r.data['title']),
            completed: !!r.data['completed'],
            revision: r.revision,
            deleted: r.deleted,
          }))
        : [];
      const operations = ready
        ? (await client.getPendingOperations()).map(
            ({ operationId, recordId, status, opType, attempts }) => ({
              operationId,
              recordId,
              status,
              opType,
              attempts,
            }),
          )
        : [];
      return { online, lifecycle, records, operations, error, events: events.splice(0) };
    },
  };
}
