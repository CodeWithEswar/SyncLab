# React Integration SDK Reference (`RCT-001`–`RCT-030`)

> Permanent governance for `@synclab/react`: `useSyncExternalStore`, referentially stable snapshots, selective subscriptions, explicit `SyncProvider` lifecycle ownership, StrictMode & concurrent rendering safety, SSR compatibility, and headless package boundaries.

## Mandatory Rules

| Rule | Requirement |
| :--- | :--- |
| `RCT-001` | React must not own synchronization correctness. |
| `RCT-002` | React hooks must consume supported public SDK contracts. |
| `RCT-003` | Never initialize SDK resources during render. |
| `RCT-004` | Never execute mutations during render. |
| `RCT-005` | Every subscription requires deterministic cleanup. |
| `RCT-006` | External store snapshots must remain referentially stable until changed. |
| `RCT-007` | React StrictMode must not create duplicate durable mutations. |
| `RCT-008` | Concurrent rendering must not produce inconsistent snapshots. |
| `RCT-009` | Never maintain competing authoritative record caches. |
| `RCT-010` | Account and workspace scope must remain explicit. |
| `RCT-011` | Stale callbacks must not affect a new scope. |
| `RCT-012` | Local commit and cloud acknowledgement must remain distinct. |
| `RCT-013` | Optimistic UI must not fabricate authoritative success. |
| `RCT-014` | Failed network requests must not automatically erase durable local changes. |
| `RCT-015` | Unknown mutation outcomes must remain recoverable. |
| `RCT-016` | Hooks must not bypass domain validation. |
| `RCT-017` | Cancellation must not imply rollback. |
| `RCT-018` | Browser connectivity hints must not be treated as definitive API availability. |
| `RCT-019` | Provider cleanup must preserve durable pending operations. |
| `RCT-020` | React Context must not broadcast high-frequency global state unnecessarily. |
| `RCT-021` | Every hook must have documented loading and error semantics. |
| `RCT-022` | Every hook must have documented scope and lifecycle semantics. |
| `RCT-023` | SSR imports must not access browser-only APIs prematurely. |
| `RCT-024` | React Native compatibility must not be claimed without verified adapters. |
| `RCT-025` | Performance optimizations require actual profiling evidence. |
| `RCT-026` | Public components must support accessible interaction. |
| `RCT-027` | Package consumers must not require SyncLab's application shell. |
| `RCT-028` | Packed artifacts must be tested outside the monorepo. |
| `RCT-029` | Publishing requires explicit authorization. |
| `RCT-030` | No unresolved P0 or P1 findings at phase completion. |

## Core Engineering Principles

1. **Headless & Peer-Dependency Clean:** `@synclab/react` declares `react` as a `peerDependency` and depends only on `@synclab/sdk` — zero Tailwind, Graphite UI, Fastify, or server adapters.
2. **External Store Stability:** `createSyncExternalStore` caches immutable snapshots and attaches a single reference-counted SDK `'status'` listener. `getServerSnapshot()` returns a static SSR-safe object.
3. **Explicit Ownership:** `SyncProvider` defaults to `ownership="external"` so unmounts and StrictMode double-effects never dispose an app-owned client.
4. **Selective Context:** React Context carries only the stable `{ client, store }` reference; components subscribe to slices via `useSyncStatus(selector)` (`RCT-020`).

## Related Documents

- [React SDK Architecture](../../../../docs/architecture/react-sdk-architecture.md)
- [React SDK Threat Model](../../../../docs/security/react-sdk-threat-model.md)
- [Public SDK Architecture](./sdk-architecture.md)
