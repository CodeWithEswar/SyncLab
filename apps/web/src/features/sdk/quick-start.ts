import { z } from 'zod';
import { createSyncClient, defineCollection } from '@synclab/sdk';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from '@synclab/sdk/testing';

const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({ id: z.string(), title: z.string() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});
const client = createSyncClient({
  workspaceId: 'local',
  projectId: 'demo',
  replicaId: 'browser-1',
  collections: [tasks],
  storage: createInMemoryStorageAdapter(),
  transport: createMockTransportAdapter(),
});
let queued = 0;
const unsubscribe = client.subscribe('status', ({ pendingCount }) => {
  queued = pendingCount;
});
try {
  await client.initialize();
  await client.start();
  client.pause();
  const list = client.collection('tasks');
  await list.create({ id: 'one', title: 'Write offline' });
  const record = await list.get('one');
  if (!record) throw new Error('Missing record');
  await client.resume();
  const result = await client.sync();
  if (queued || result.acknowledgedCount !== 1) throw new Error('Missing receipt');
} finally {
  unsubscribe();
  await client.dispose();
}
