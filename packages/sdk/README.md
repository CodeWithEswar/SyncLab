# `@synclab/sdk`

> **Offline by design. Consistent by engineering.**

Framework-independent, SSR-safe TypeScript SDK for SyncLab (`0.1.0-alpha.1`, prerelease — **not yet published to npm**).

## Entry Points

- `@synclab/sdk` — Public client factory, typed collections, lifecycle management, adapter contracts, plugin host, and structured errors. Zero React, Fastify, Supabase, or Node-only imports.
- `@synclab/sdk/testing` — Explicitly labeled **non-durable** in-memory storage adapter, mock transport, and reusable adapter conformance suite.

- `@synclab/sdk/node` — `createNodeSyncClient` opens a scoped SQLite file using Node's built-in SQLite. Tested on Node 24. A connection requires a trusted HTTPS base URL (loopback HTTP for tests), a registered device, UUID collection mapping and a session provider. Without a connection, use a separate guest-local scope and policy.
- `@synclab/sdk/sqlite` — `createSqliteClient` takes a scoped replica opener. Browser use requires a dedicated worker and exclusive lock. OPFS is subject to eviction.
- `@synclab/sdk/crdt` — versioned counter, set, register and map implementations from the algorithms package.

## Quick Start

Declare `"@synclab/sdk": "workspace:*"` and Zod in a private pnpm workspace consumer. Run `pnpm install --frozen-lockfile` and `pnpm exec turbo run build --filter=@synclab/sdk...` after updating the lockfile. The package and its workspace dependencies are private ESM artifacts.

```ts
import { z } from 'zod';
import { createSyncClient, defineCollection } from '@synclab/sdk';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from '@synclab/sdk/testing';

const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({ id: z.string(), title: z.string(), completed: z.boolean() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});

const client = createSyncClient({
  workspaceId: 'ws-demo',
  projectId: 'proj-demo',
  replicaId: 'replica-01',
  storage: createInMemoryStorageAdapter(),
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

## Durable replicas

Use Node 24 for the verified file-backed path. The [Node example](../../apps/web/src/features/sdk/node-example.ts) configures a client using a trusted session provider. Use a private directory and one writer per account, workspace, project and registered device. UUIDs are required for every scope, collection and record. Supply all collections in the project stream, version them explicitly and use manual conflict resolution. Guest-local files cannot be promoted to connected files.

Run initialize before reading or writing. A successful create, update or remove commits locally. Use getStatus for pending counts. Inspect getPendingOperations in pages of up to 500 with limit and offset. The SQLite view includes acknowledged history. Use getStatus().pendingCount for active work. A sync call attempts one push batch followed by bounded pull pages. Check unknownCount, rejectedCount, conflictedCount and the remaining queue. An interrupted push can already have committed. Reuse the same database and immutable operation ID for recovery. Never regenerate an operation as a retry.

The defaults are 50 operations per batch, five pull pages and a 30-second cycle deadline. The Node example uses eight operations and 60 seconds for higher latency. A validated multi-operation push has a 60-second gateway idle budget. A client deadline can still expire before all commits finish. Inspect pending outcomes and retry with the same operation IDs. The durable outbox accepts at most 10,000 active operations or 16 MiB of encoded envelopes. Connection maxRetries defaults to one and accepts zero through three for transient HTTP responses and pull transport errors. The client honors bounded Retry-After delays and opens a circuit after repeated service failures. A lost push response returns to durable reconciliation. Resume after a pause or start after a stop. Dispose on sign-out and create a fresh instance for a new identity.

Use subscribeWakeups to attach an authorized change source. A signal coalesces a pull while running. On reconnect notify again to catch up. Never expose service-role keys or use notifications as mutation receipts. The SDK does not automatically create a Supabase subscription. Keep access tokens in the host session provider.

### Session and recovery

The [connected example](../../apps/web/src/features/sdk/node-example.ts) binds an existing Supabase user client to the authenticated API. Supply the registered identifiers, one private directory per installation, a trusted API URL and an offline edit policy. Pass a publishable key to the host client. Keep admin credentials out of the application. The connectSupabase helper verifies the user and starts the replica. Dispose it before switching accounts.

On an explicit cursor expiry or invalid checkpoint response, the SQLite client stages up to 50 pages of 200 records within the cycle deadline. A complete snapshot replaces authoritative state atomically and preserves the outbox. Divergent pending edits require manual resolution. A changed boundary, expired manifest or incomplete page set prevents activation. Retry a pull after writes settle. For projects larger than 10,000 records, plan a separate recovery path before rollout.

A storage transaction failure reports STORAGE_UNAVAILABLE. After a quota failure free space, reopen the same scoped replica and check pending operations before retrying. SQLite preserves previously committed changes. The browser lab requires synchronous OPFS handles and Web Locks. If these fail, reset and explicitly choose temporary memory.

## Local verification

Run pnpm build from the repository root, then pnpm exec node scripts/verify-sdk-consumer.mjs. The verifier packs the private dependency graph and tests an isolated installation. The [readiness report](../../docs/phases/phase-31-sdk-readiness.md) distinguishes local evidence from release blockers.

## Notes

- Never use the in-memory testing adapter for durable production workloads.
- `PluginContext` is a restricted API boundary, not a JavaScript security sandbox.
