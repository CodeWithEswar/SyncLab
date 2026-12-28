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
- React provider & hooks belong to **Phase 33**; full CLI belongs to **Phase 32**; npm publishing requires explicit authorization (`SDK-029`).

## Related Documents

- [Governance Reference (`SDK-001`–`030`)](../../.agents/skills/synclab-engineering/references/sdk-architecture.md)
- [SDK Threat Model](../security/sdk-threat-model.md)
- [ADR-0099](../adr/0099-public-sdk-and-adapter-contracts.md)
- [ADR-0100](../adr/0100-plugin-host-and-trust-boundary.md)
- [ADR-0101](../adr/0101-packaging-and-release-gate.md)
