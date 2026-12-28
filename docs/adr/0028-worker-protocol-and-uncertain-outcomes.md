# ADR-0028: Versioned Worker Protocol and Uncertain Mutation Outcomes

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 07 — Offline-First SQLite Engine & Crash-Safe Persistence

## Context

Running SQLite on the browser main thread stalls UI interactions. Conversely, naive worker RPC layers that allow arbitrary SQL strings or automatically retry timed-out writes create security holes and duplicate/corrupted mutations.

## Decision

- Run browser SQLite exclusively via typed, versioned messages (`WORKER_PROTOCOL_VERSION = 1`) validated with Zod.
- Allow only explicitly enumerated actions (`open`, `close`, `listCollections`, `createCollection`, `listRecords`, `insertRecord`, `inspectSchema`, `verifyIntegrity`, `getDiagnostics`). Never permit raw SQL strings or executable JS in worker messages.
- Bound pending worker requests (`maxPendingRequests: 64`) via `BoundedWorkerScheduler` to apply backpressure (`DATABASE_BUSY`) instead of unbounded memory growth.
- Classify mutating request timeouts or worker crashes mid-request as **`OPERATION_OUTCOME_UNKNOWN`** (`disposition: 'outcome-unknown'`). Never assume rollback or automatically retry a potentially committed mutation.

## Consequences

- **Positive:** Protects main-thread responsiveness, prevents memory blowups, and lays honest groundwork for Phase 08–15 idempotent sync and crash recovery.
- **Negative:** Higher-level workflows must explicitly inspect persisted state before retrying an `outcome-unknown` mutation.
