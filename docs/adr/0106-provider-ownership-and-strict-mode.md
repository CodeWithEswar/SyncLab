# ADR-0106: Explicit Provider Lifecycle Ownership & StrictMode Safety

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 33 — React Integration SDK

## Context

In React 19 `StrictMode`, effects mount, clean up, and remount in development. Disposing an externally created SDK client on effect cleanup breaks the caller's client and drops active listeners.

## Decision

1. `<SyncProvider>` defaults to `ownership="external"`, guaranteeing unmount and StrictMode cleanup never call `client.dispose()` (`RCT-007`, `RCT-019`).
2. Only explicit `ownership="provider"` transfers disposal responsibility.
3. Async initialization guards state updates with a `cancelled` flag inside `useEffect`.

## Consequences

- Safe StrictMode remounts and deterministic cleanup without hidden client destruction.
