# SyncLab — Performance Release Readiness Checklist

Use this checklist before completing performance-sensitive phases or releases (`PERF-001`–`PERF-030`).

## 1. Baseline & Measurement Integrity

- [ ] Reproducible environment manifest recorded (git commit, Node/OS, CPU, RAM, dataset size, seed, trials).
- [ ] Before-and-after measurements use compatible environments and identical workloads.
- [ ] Zero fabricated performance scores, fake Web Vitals, or averaged incompatible percentiles.
- [ ] Lab measurements are clearly distinguished from field measurements and virtual simulation time.

## 2. Correctness, Security & Lifecycle

- [ ] All synchronization invariants preserved (atomicity, receipts, idempotency, checkpoints, convergence).
- [ ] Cache policies are bounded (`maxEntries` / `maxBytes`), account/workspace-scoped, and cleared on sign-out.
- [ ] Prepared-statement caches are strictly per database handle and cleared on `close()`.
- [ ] Adaptive batching ignores `authorization` and `validation` errors when adjusting congestion window.
- [ ] RLS, input validation, and rate limits remain enabled and unmodified.
- [ ] Accessibility (`axe-core`) and reduced-motion preferences verified after UI optimizations.

## 3. Verification Gates

- [ ] `pnpm check:perf` passes configured bundle budgets with actual artifact sizes.
- [ ] `EXPLAIN QUERY PLAN` confirms index utilization for critical SQLite queries.
- [ ] `pnpm -r build`, `pnpm -r typecheck`, `pnpm -r lint`, `pnpm format:check`, and full sequential tests pass.
- [ ] Unavailable external checks (live PG `EXPLAIN ANALYZE`, Playwright E2E, CrUX/field Web Vitals, remote CI) marked `BLOCKED` honestly.
