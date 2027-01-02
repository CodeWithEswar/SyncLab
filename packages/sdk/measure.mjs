// Private, local-only benchmark. Run after build with node packages/sdk/measure.mjs.
import { cpus, totalmem, platform, tmpdir } from 'node:os';
import { mkdtempSync, readdirSync, statSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { createSyncClient, defineCollection } from '@synclab/sdk';
import { createNodeSyncClient } from '@synclab/sdk/node';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from '@synclab/sdk/testing';
const id = () => crypto.randomUUID();
const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({ id: z.string(), title: z.string() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});
console.log(
  process.version,
  platform(),
  cpus()[0].model,
  cpus().length,
  Math.round(totalmem() / 2 ** 30) + ' GiB',
);
for (const durable of [false, true]) {
  for (const size of [100, 1000, 10000]) {
    const rootDir = mkdtempSync(join(tmpdir(), 'sdk-local-'));
    const config = {
      accountId: id(),
      workspaceId: id(),
      projectId: id(),
      replicaId: id(),
      collections: [tasks],
    };
    const build = () =>
      durable
        ? createNodeSyncClient({
            ...config,
            rootDir,
            collectionIds: { tasks: config.projectId },
            policy: () => ({ role: null, authState: 'guest-local' }),
          })
        : createSyncClient({
            ...config,
            storage: createInMemoryStorageAdapter(),
            transport: createMockTransportAdapter(),
          });
    let client = build();
    try {
      await client.initialize();
      const list = client.collection('tasks');
      const latencies = [];
      const start = performance.now();
      for (let i = 0; i < size; i++) {
        const before = performance.now();
        await list.create({ id: id(), title: 'Task ' + i });
        latencies.push(performance.now() - before);
      }
      const elapsed = performance.now() - start;
      const depth = (await client.getStatus()).pendingCount;
      assert.equal(depth, size);
      latencies.sort((a, b) => a - b);
      const percentile = (p) => Number(latencies[Math.ceil(p * size) - 1].toFixed(3));
      const out = {
        durable,
        size,
        depth,
        opsPerSecond: Math.round((size * 1000) / elapsed),
        p50: percentile(0.5),
        p95: percentile(0.95),
        p99: percentile(0.99),
        rssMiB: Math.round(process.memoryUsage().rss / 2 ** 20),
      };
      if (durable) {
        if (size === 10000) {
          await assert.rejects(list.create({ id: id(), title: 'Overflow' }), {
            code: 'RESOURCE_LIMIT_EXCEEDED',
          });
          assert.equal((await client.getStatus()).pendingCount, size);
          out.overflowRejected = true;
        }
        await client.dispose();
        out.fileBytes = readdirSync(rootDir).reduce(
          (sum, f) => sum + statSync(join(rootDir, f)).size,
          0,
        );
        const t = performance.now();
        client = build();
        await client.initialize();
        assert.equal((await client.getStatus()).pendingCount, size);
        out.reopenMs = Number((performance.now() - t).toFixed(2));
      } else {
        const t = performance.now();
        for (let i = 0; i < Math.ceil(size / 50); i++) await client.push();
        assert.equal((await client.getStatus()).pendingCount, 0);
        out.mockDrainMs = Number((performance.now() - t).toFixed(2));
      }
      console.log(JSON.stringify(out));
    } finally {
      await client.dispose();
      rmSync(rootDir, { recursive: true, force: true });
    }
  }
}
