# Synchronization & Reliability Tests

> All counts below come directly from executed Vitest runs in this session (zero fabricated results).

## 1. Executed Reliability Test Matrix

| Suite                                                 | Package                   |        Result         | Key Scenarios Verified                                                                              |
| :---------------------------------------------------- | :------------------------ | :-------------------: | :-------------------------------------------------------------------------------------------------- |
| `src/synchronization/push.test.ts`                    | `@synclab/core`           | `5/5 PASS` (`482ms`)  | Ack reconciliation, preserving newer local edits while in flight                                    |
| `src/synchronization/idempotency/idempotency.test.ts` | `@synclab/core`           | `4/4 PASS` (`349ms`)  | Idempotency keys, payload mismatch detection, replay protection                                     |
| `src/synchronization/recovery/recovery.test.ts`       | `@synclab/core`           | `8/8 PASS` (`199ms`)  | Retry budgets, circuit breakers, crash recovery journal                                             |
| `src/queues/queues.test.ts`                           | `@synclab/core`           | `6/6 PASS` (`556ms`)  | Inbox dedup, incompatible duplicate quarantine, BigInt sequences                                    |
| `src/consistency/consistency.test.ts`                 | `@synclab/core`           | `4/4 PASS` (`379ms`)  | Merkle roots, divergence detection, quiescence                                                      |
| `src/chaos/chaos.test.ts`                             | `@synclab/core`           | `4/4 PASS` (`170ms`)  | Deterministic scenario compilation, assertions, emergency stop                                      |
| `src/benchmarks/engine.test.ts`                       | `@synclab/core`           |      `7/7 PASS`       | Real Algorithm Arena execution, batching, Merkle order invariance & mutation sensitivity            |
| `src/__tests__/sync-push.test.ts`                     | `@synclab/api`            | `1/1 PASS` (`1453ms`) | Auth, RBAC, tenant isolation, sequential deps, replay dedup, identity mismatch, conflicts           |
| `src/__tests__/sync-pull.test.ts`                     | `@synclab/api`            | `1/1 PASS` (`1367ms`) | Incremental pull, snapshot bootstrap, monotonic checkpoint ack, cross-tenant cursor rejection       |
| `src/__tests__/idempotency-stress.test.ts`            | `@synclab/api`            | `1/1 PASS` (`822ms`)  | **50 simultaneous duplicate push requests → 1 authoritative effect, 1 receipt, 1 change-log entry** |
| `src/node/dataset-store.integration.test.ts`          | `@synclab/sqlite-adapter` | `1/1 PASS` (`778ms`)  | Immutable schemas, paired inventory transfers, balanced journals, snapshots across restarts         |
| `src/__tests__/simulations.test.ts`                   | `@synclab/api`            | `1/1 PASS` (`1282ms`) | Auth, 404 concealment, optimistic concurrency `409`, idempotent checkpoints                         |
| `src/__tests__/replay.test.ts`                        | `@synclab/api`            | `1/1 PASS` (`1303ms`) | SIM-0028 replay validation & immutable forks                                                        |

## 2. Parallel-Load Fixes Applied During This Audit

1. **`packages/core/src/benchmarks/engine.test.ts`:** Increased timeout from default `5000ms` to `15_000ms` on the multi-algorithm Arena test because Merkle order-invariance & mutation-sensitivity checks execute real SHA-256 trees under 28-file parallel CPU load.
2. **`apps/web/src/__tests__/project-avatar.test.tsx`:** Updated copy assertion to match the redesigned `GeneralSettingsSection` and scoped `Unavailable` query to the open `ProjectSettingsDialog` (timeout `10_000ms` for lazy chunk).
3. **`apps/cli/src/cli.test.ts`:** Timed out at `5000ms` during saturated 15-package Turbo run; passed **`5/5` (`1729ms`)** cleanly when run isolated.

## 3. Known Unexecuted / Pre-Existing Items

- **`apps/web/src/__tests__/app.test.tsx`:** 2 pre-existing copy mismatches (`Available (local engine)` and `Help & Platform Roadmap`) remain documented for a separate test-alignment cleanup.
- **Live destructive fault injection against production Supabase:** Intentionally NOT executed against live prod (`hjsiyzrakjhedsnewjjy`).
