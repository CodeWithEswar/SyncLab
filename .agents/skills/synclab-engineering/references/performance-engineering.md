# SyncLab — Performance Engineering Governance (`PERF-001`–`PERF-030`)

This reference defines permanent performance, memory, caching, database, bundle, and regression standards across SyncLab. It complements [`performance.md`](./performance.md) without duplicating existing architecture, security, or database rules.

## Permanent Performance Rules

- **PERF-001:** Measure before optimizing. Never optimize on speculation alone.
- **PERF-002:** Establish reproducible baselines with explicit environment manifests (git commit, Node/browser version, OS, CPU, RAM, dataset size, seed, trials).
- **PERF-003:** Never fabricate benchmark outputs, latency numbers, bundle sizes, or memory metrics.
- **PERF-004:** Preserve synchronization correctness (at-least-once delivery, receipts, causal ordering, checkpoints).
- **PERF-005:** Preserve transaction atomicity across local SQLite and authoritative PostgreSQL writes.
- **PERF-006:** Preserve authorization, RBAC, and tenant isolation — never disable RLS or bypass checks for speed.
- **PERF-007:** Never silently discard pending durable operations to reduce queue depth or memory.
- **PERF-008:** Avoid unnecessary global state; keep telemetry separate from shell/layout state.
- **PERF-009:** Prefer narrow, selective subscriptions (`useSyncExternalStore` / granular Zustand selectors).
- **PERF-010:** Bound every cache (`maxEntries` and/or `maxBytes`) with explicit overflow/eviction semantics.
- **PERF-011:** Define cache invalidation triggers explicitly; never let stale data mask durable writes.
- **PERF-012:** Scope caches by account, workspace, and project; clear on logout or identity switch.
- **PERF-013:** Cancel obsolete async work via `AbortSignal` where supported.
- **PERF-014:** Dispose subscriptions, timers, prepared statements, and workers explicitly on shutdown/unmount.
- **PERF-015:** Prevent duplicate synchronization coordinators per authorized scope.
- **PERF-016:** Avoid unbounded queues and diagnostic event buffers; presentation buffers may drop oldest, durable queues may not.
- **PERF-017:** Virtualize large collections/tables where measured DOM size degrades scrolling or commits.
- **PERF-018:** Move expensive computation (SQLite WASM, heavy hashing) off the main thread when justified.
- **PERF-019:** Do not introduce unnecessary workers or unrestricted worker pools.
- **PERF-020:** Avoid premature memoization; reserve `memo`/`useMemo` for measured hotspots or referential stability boundaries.
- **PERF-021:** Optimize SQLite/PostgreSQL queries using actual `EXPLAIN QUERY PLAN` / `EXPLAIN ANALYZE` outputs.
- **PERF-022:** Measure index maintenance overhead and write amplification alongside read speedups.
- **PERF-023:** Preserve authoritative domain invariants (e.g., double-entry balance, non-negative inventory).
- **PERF-024:** Separate simulated virtual-clock time from real wall-clock execution time.
- **PERF-025:** Distinguish lab microbenchmarks from real-user field Web Vitals (LCP, INP, CLS).
- **PERF-026:** Never hide, suppress, or drop failing operations to improve success/throughput metrics.
- **PERF-027:** Preserve WCAG 2.2 AA accessibility and reduced-motion preferences during optimization.
- **PERF-028:** Require deterministic regression tests for critical optimizations.
- **PERF-029:** Document performance trade-offs (memory vs CPU, chunk count vs HTTP cache hit rate, write vs read speed).
- **PERF-030:** Do not complete a phase with unresolved critical (`P0`/`P1`) performance or correctness regressions.

## Regression Thresholds (Initial Defaults)

| Policy Class | Threshold | Action |
| :--- | :--- | :--- |
| Warning | Reproducible `>= 5%` regression (with non-zero baseline) | Investigate & document |
| Critical Fail | Reproducible `>= 15%` regression on critical path | Blocks release gate |
| Bundle Entry | Monitored via `scripts/check-performance.mjs` (`pnpm check:perf`) | Review unexpected growth |
| Zero Denominator | `baseline <= 0` | Mark `unavailable` / `blocked` — never divide by zero |

## Domain Coverage Quick-Reference

- **Frontend / State / Browser:** Route-level `lazy()` splitting, vendor `manualChunks` for long-term HTTP caching, isolated providers, StrictMode cleanup, transform/opacity motion, reduced-motion respect.
- **Memory & Ownership:** Every worker, timer, SQLite handle, prepared statement, listener, and `AbortController` must have a single explicit owner and teardown method.
- **Caching:** Distinguish TanStack Query remote cache, `BoundedLruCache` derived computation cache, and per-handle SQLite `BoundedStatementCache`. Never cache durable pending operations under LRU eviction.
- **SQLite & PostgreSQL:** Use partial composite indexes matching exact `WHERE` + `ORDER BY` predicates (`EXPLAIN QUERY PLAN`), reuse prepared statements with a bounded per-handle cache disposed on `close()`, preserve `WAL` + `synchronous = FULL` on file-backed SQLite, and never run destructive `EXPLAIN ANALYZE` against production writes.
- **Sync & Adaptive Batching:** Use `AdaptiveBatchController` with EWMA latency smoothing, hysteresis, additive-increase / multiplicative-decrease, and strict `[minBatchSize, maxBatchSize]` + byte caps. Never treat `authorization` or `validation` errors as network congestion.
- **Algorithms:** Prefer exact actual complexity documentation (e.g., `Map`-backed LRU `O(1)`, binary min-heap `O(log n)`, Kahn sort `O(V + E)`, binary search snapshot seek `O(log n)`, ring buffer `O(1)`).
