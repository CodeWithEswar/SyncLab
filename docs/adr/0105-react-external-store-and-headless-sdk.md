# ADR-0105: Headless `@synclab/react` & `useSyncExternalStore` Architecture

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 33 — React Integration SDK

## Context

Broadcasting every synchronization status change through React Context forces unrelated UI subtrees to re-render. Coupling React hooks to Tailwind or Graphite UI prevents reuse in external apps.

## Decision

1. `@synclab/react` (`0.1.0-alpha.1`, `private: true`) declares `react` strictly as a `peerDependency` and depends only on `@synclab/sdk` (`RCT-027`).
2. `createSyncExternalStore()` wraps `@synclab/sdk` `'status'` events with a single reference-counted listener, returning cached immutable snapshots and static SSR-safe `getServerSnapshot()` (`RCT-005`, `RCT-006`, `RCT-023`).
3. `SyncProvider` keeps only stable `{ client, store, ownership }` inside React Context (`RCT-020`).

## Consequences

- Prevents tearing under concurrent rendering, avoids duplicate React bundles, and supports selective subscriptions.
