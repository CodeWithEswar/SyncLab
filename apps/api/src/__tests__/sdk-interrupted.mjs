// Only launched by sdk-sync.test.ts with a generated local test identity.
// Exit after the server commits, before the coordinator can reconcile.
import { readFileSync } from 'node:fs';
import { defineCollection } from '@synclab/sdk';
import { createNodeSyncClient } from '@synclab/sdk/node';
import { z } from 'zod';
const uuid = z.string().uuid();
const { baseUrl, recordId, ...config } = z
  .strictObject({
    baseUrl: z.string().regex(/^http:\/\/127\.0\.0\.1:\d+$/),
    rootDir: z.string(),
    workspaceId: uuid,
    projectId: uuid,
    accountId: uuid,
    replicaId: uuid,
    recordId: uuid,
    collectionIds: z.object({ tasks: uuid }),
  })
  .parse(JSON.parse(readFileSync(0, 'utf8')));
const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({ id: uuid, title: z.string() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});
const client = createNodeSyncClient({
  ...config,
  collections: [tasks],
  policy: () => ({ role: 'editor', authState: 'cached' }),
  connection: {
    baseUrl,
    auth: { getAccessToken: async () => config.accountId },
    fetchImpl: async (url, init) => {
      const response = await fetch(url, init);
      if (response.status === 200 && String(url).endsWith('/push')) {
        process.send('committed');
        await new Promise(() => undefined);
      }
      return response;
    },
  },
});
await client.initialize();
await client.collection('tasks').create({ id: recordId, title: 'Interrupted' });
await client.push();
throw new Error('Expected process interruption after commit.');
