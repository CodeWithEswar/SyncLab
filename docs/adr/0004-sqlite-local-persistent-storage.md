# ADR-0004: SQLite as Local Persistent Storage

- **Status:** Accepted (Implementation deferred to SQLite adapter phase)
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `packages/sqlite-adapter`, `apps/web`, CLI/Node tests

## Context

Offline-first synchronization requires durable, transactional local storage that can persist record mutations and outbound operation queues atomically per client/virtual device.

## Decision

Use **SQLite WASM with OPFS** (off the main UI thread where supported) for browser clients and **`better-sqlite3`** for supported Node.js environments/tests, behind a shared core storage adapter interface.

## Alternatives Considered

1. **localStorage:** Synchronous, small quota, no transactions, blocks main thread.
2. **Raw IndexedDB:** Complex transactional ergonomics and inconsistent query performance across simulated datasets.

## Consequences & Trade-Offs

- **Positive:** Real SQL transactions for record + outbox atomicity, isolated DBs per virtual device, shared SQL schema concepts with PostgreSQL.
- **Negative / Risks:** Browser OPFS availability depends on browser capabilities and cross-origin isolation headers; storage eviction and quotas must be handled explicitly.

## Verification Plan

Capability detection, quota errors, crash recovery, and transactional outbox tests will be added when `packages/sqlite-adapter` is introduced.
