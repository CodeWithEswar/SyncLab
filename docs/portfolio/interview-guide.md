# SyncLab — Technical Interview Preparation Guide

Every answer below maps directly to SyncLab's actual codebase and ADRs.

1. **Why SQLite locally and PostgreSQL centrally?**  
   SQLite (`node:sqlite` WAL on Node + capability-driven WASM/OPFS design for browsers) gives independent devices transactional offline writes; Supabase PostgreSQL enforces shared authoritative state, constraints, and RLS (`57/57` tables in local migrations).
2. **How do you prevent duplicate transactions when an HTTP response is lost?**  
   We design for **at-least-once delivery** with immutable operation IDs and authoritative receipts. Retrying the exact same `operationId` returns the cached `duplicate` receipt without re-applying the inventory or ledger effect (see [`three-device-reliability.integration.test.ts`](../../packages/sqlite-adapter/src/node/three-device-reliability.integration.test.ts)).
3. **Why can't a CRDT counter enforce inventory stock >= 0?**  
   CRDT counters converge unconditionally under commutative increments/decrements — they cannot reject an offline sale that causes negative stock after merging concurrent sales. SyncLab enforces non-negative inventory strictly via `InventoryTransactionEngine` authoritative validation.
4. **How do you measure performance honestly without faking wins?**  
   See ADR [0114](../adr/0114-bounded-prepared-statement-cache.md) and [0116](../adr/0116-vendor-chunk-splitting-and-bundle-budget.md): raw `node:sqlite` statement reuse jumped `3.27×`, while live `NodeSqliteAdapter` runs honestly showed per-row Zod validation consumes `~60 ms` of the `64.41 ms` 2,000-row batch.
5. **What happens if PostgreSQL is restored from an older backup?**  
   Previously committed receipts and `change_log` entries vanish. Our runbook ([`disaster-recovery.md`](../../infrastructure/runbooks/disaster-recovery.md)) forbids blind client replays and requires a recovery epoch + snapshot re-bootstrap.
6. **What are the honest current limitations?**  
   Browser OPFS/SQLite is origin-isolated (not app-encrypted at rest), Phases 16–25 PG migrations await live push approval, Playwright E2E/Docker daemon/OWASP ZAP/remote CI remain blocked locally, and packages remain `0.1.0-alpha.1` (`private: true`).
