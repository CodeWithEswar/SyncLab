# SyncLab Public SDK Architecture

`@synclab/sdk` (`0.1.0-alpha.1`) exposes SyncLab's synchronization contracts through a minimal, framework-independent, SSR-safe TypeScript library.

## Package Structure

- `packages/sdk/src/errors.ts` — 18 stable `SDK_ERROR_CODES`, `SdkError` v1 schema, retryability metadata, and safe serialization (`SDK-016`, `SDK-019`).
- `packages/sdk/src/contracts.ts` — Lifecycle FSM, `defineCollection()` with Zod inference, adapter capability manifest, transport/auth/plugin interfaces, method registry, and runtime matrix.
- `packages/sdk/src/plugins.ts` — `PluginHost` reusing `@synclab/algorithms` `DependencyGraph` & `topologicalSort`.
- `packages/sdk/src/client.ts` — `createSyncClient()` factory (no global singleton, deduplicated `initialize`/`dispose`/`sync`, scope fencing on account change, atomic mutation + SHA-256 fingerprint, `outcome_unknown` preservation, explicit conflict resolution, SHA-256 collection manifest).
- `packages/sdk/src/testing/index.ts` — Non-durable in-memory storage adapter, mock transport, and `runStorageAdapterConformanceSuite()`.

## Boundaries & Non-Goals

- Root entry point imports zero React, Fastify, Supabase, or `node:*` modules.
- The React provider and CLI consume public exports. The explorer imports the same client and uses an isolated worker for OPFS. Publishing requires explicit approval.
- The SDK build derives the package descriptor and method signatures from the package manifest and typed client declarations. The root exports 18 error codes and their recovery metadata.
- The Node and SQLite entry points open existing mutation, queue, reconciliation and pull stores. They never create a second authoritative queue. Replica initialization verifies scope before registering mappings. The persistent entry points require manual conflict handling.
- Capacity is tracked with connection-local SQLite triggers and rebuilt on reopen or a data version change. The aggregate participates in rollback. A batch considers active operations and direct receipt dependencies. Retention of terminal rows remains an operator concern.
- The HTTP implementation validates versioned responses and bounded streams. It combines the core circuit breaker with bounded jitter, per-cycle cancellation and a single refresh after a 401. Concurrent same-mode requests share an in-flight cycle. The transport does not schedule background polling.
- A registered change source signals a coalesced pull. Committed pages emit record changes. A notification cannot mutate local records or confirm a push. Local checkpoints, tombstones, conflicts and operations survive restart in the persistent path.
- Only a correlated server recovery response triggers snapshot staging. The SDK verifies schema and identity, bounds recovery to 10,000 rows and activates complete ordered pages and the scoped checkpoint together. PostgreSQL rejects continuation after a concurrent commit. SQLite preserves pending operations and records conflicting revisions for manual resolution.
- See [ADR 0123](../adr/0123-sdk-engine-adapters.md) and [verification evidence](../phases/phase-31-sdk-readiness.md).

## Related Documents

- [Governance Reference (`SDK-001`–`030`)](../../.agents/skills/synclab-engineering/references/sdk-architecture.md)
- [SDK Threat Model](../security/sdk-threat-model.md)
- [ADR-0099](../adr/0099-public-sdk-and-adapter-contracts.md)
- [ADR-0100](../adr/0100-plugin-host-and-trust-boundary.md)
- [ADR-0101](../adr/0101-packaging-and-release-gate.md)
