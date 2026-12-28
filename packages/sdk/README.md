# `@synclab/sdk`

> **Offline by design. Consistent by engineering.**

Framework-independent, SSR-safe TypeScript SDK for SyncLab (`0.1.0-alpha.1`, prerelease — **not yet published to npm**).

## Entry Points

- `@synclab/sdk` — Public client factory, typed collections, lifecycle management, adapter contracts, plugin host, and structured errors. Zero React, Fastify, Supabase, or Node-only imports.
- `@synclab/sdk/testing` — Explicitly labeled **non-durable** in-memory storage adapter, mock transport, and reusable adapter conformance suite.

## Quick Start

```ts
import { z } from 'zod';
import { createSyncClient, defineCollection } from '@synclab/sdk';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from '@synclab/sdk/testing';

const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({ id: z.string(), title: z.string(), completed: z.boolean() }),
  schemaVersion: 1,
  conflictPolicy: 'three-way-merge',
});

const client = createSyncClient({
  workspaceId: 'ws-demo',
  projectId: 'proj-demo',
  replicaId: 'replica-01',
  storage: createInMemoryStorageAdapter({ requireDurable: false }),
  transport: createMockTransportAdapter(),
  collections: [tasks],
});

await client.initialize();
await client.start();
const result = await client.collection('tasks').create({
  id: 'task-001',
  title: 'Prepare architecture review',
  completed: false,
});
await client.sync();
await client.dispose();
```

## Notes

- Never use the in-memory testing adapter for durable production workloads.
- `PluginContext` is a restricted API boundary, not a JavaScript security sandbox.
