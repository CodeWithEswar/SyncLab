# Phase 09 Report — Atomic Local Mutation Engine, Offline CRUD & Transactional Outbox Creation

- **Status:** Complete (Local Implementation, Real File-Backed SQLite Fault-Injection Verification, Mutation Studio & Benchmarks) — Browser OPFS E2E `BLOCKED` pending Playwright installation
- **Date:** 2026-12-28
- **Branch:** `feat/phase-02-design-system` (uncommitted; Phases 02–09 remain local awaiting explicit commit/push authorization)
- **Governance:** `AGENTS.md` + `synclab-engineering` (`MUT-001`–`MUT-027`)

## 1. Executive Summary

Phase 09 introduces SyncLab's core offline-first mutation engine (`@synclab/core`): every create, update, and tombstone delete commits **atomically** alongside its `local_record_versions` snapshot, durable monotonic `local_sequence`, and immutable canonical `local_outbox` operation envelope inside a single SQLite `BEGIN IMMEDIATE ... COMMIT` transaction.

Deliverables:

1. **Governance skill extensions (`MUT-001`–`MUT-027`):** `local-mutation-engine.md`, `mutation-integrity-audit.md`, and updated `SKILL.md` (`CHECKED=79 BROKEN=0`).
2. **SQLite Migration `0004-local-outbox-and-sequence`:** added `local_sequence_state` and immutable `local_outbox` (`status = 'pending'`, 64-char SHA-256 fingerprint check, `UNIQUE(local_sequence)`, `predecessor_operation_id`); bumped `LOCAL_SCHEMA_VERSION = 4`.
3. **Framework-independent `@synclab/core`:** `LocalMutationEngine`, declarative non-executable JSON schema validator, RBAC policy evaluator reusing `@synclab/permissions`, immutable operation factory reusing `@synclab/protocol`, post-commit `MutationEventBus`, and snapshot-rollback `MemoryMutationStore`.
4. **Real file-backed SQLite store (`@synclab/sqlite-adapter/node`):** `NodeSqliteMutationStore` verified across all 7 fault-injection points (`before-record` through `after-commit-lost-response`), database close/reopen, duplicate `operationId` deduplication, `OPERATION_ID_REUSED` rejection, tombstone filtering, and sequential `predecessorOperationId` chaining.
5. **Interactive Mutation Studio (`apps/web`):** `/mutations` and `/w/:workspaceSlug/p/:projectSlug/mutations` wired to real `@synclab/core` `LocalMutationEngine` (explicitly labeled as an **in-memory sandbox** — zero fake OPFS durability or cloud-sync claims).

## 2. Implemented Scope

- **Core package (`packages/core/src/mutations/`):** `types.ts`, `policy.ts`, `schema-validator.ts`, `operation-factory.ts`, `events.ts`, `engine.ts`, `memory-store.ts`, `engine.test.ts` (including `fast-check` property-based mutation sequence test).
- **SQLite adapter (`packages/sqlite-adapter`):** migration v4 in `registry.ts`, `node-mutation-store.ts`, `local-mutation-integration.test.ts` (real file-backed WAL `synchronous = FULL`).
- **Mutation Studio (`apps/web`):** `MutationStudioPage.tsx` (create/edit/delete forms with `AlertDialog` tombstone confirmation, active/tombstone filter, immutable outbox envelope viewer with SHA-256 fingerprint, fault-injection selector, diagnostics panel, and `verifyOperationOutcome()` recovery button) + `mutation-studio.test.tsx` (`axe-core` verified).
- **ADRs & Threat Model:** [`ADR-0032`](../adr/0032-atomic-local-mutation-and-outbox.md), [`ADR-0033`](../adr/0033-sequential-offline-dependencies-and-revisions.md), and `TM-53`–`TM-58` in [`threat-model.md`](../security/threat-model.md).

## 3. Atomicity Verification Matrix (Executed on Real File-Backed `node:sqlite`)

| Failure Scenario                         | Record Table | Version History | Outbox Table         | Observed Result                                                             |
| :--------------------------------------- | :----------- | :-------------- | :------------------- | :-------------------------------------------------------------------------- |
| Successful create / update / delete      | Committed    | Appended        | Appended (`pending`) | `status: 'committed'`                                                       |
| `before-record` fault                    | Unchanged    | Unchanged       | Unchanged            | Rolled back (`rejected`)                                                    |
| `after-record` fault                     | Unchanged    | Unchanged       | Unchanged            | Rolled back (`rejected`)                                                    |
| `after-version` fault                    | Unchanged    | Unchanged       | Unchanged            | Rolled back (`rejected`)                                                    |
| `before-outbox` fault                    | Unchanged    | Unchanged       | Unchanged            | Rolled back (`rejected`)                                                    |
| `after-outbox` fault                     | Unchanged    | Unchanged       | Unchanged            | Rolled back (`rejected`)                                                    |
| `before-commit` fault                    | Unchanged    | Unchanged       | Unchanged            | Rolled back (`rejected`)                                                    |
| `after-commit-lost-response` fault       | Committed    | Committed       | Committed            | `unknown-outcome` -> recovered via `verifyOperationOutcome()` across reopen |
| Duplicate `operationId` (same payload)   | Unchanged    | Unchanged       | No duplicate         | `deduplicated: true`                                                        |
| Reused `operationId` (different payload) | Unchanged    | Unchanged       | No duplicate         | Rejected (`OPERATION_ID_REUSED`)                                            |

## 4. Real File-Backed Atomic Mutation Benchmarks

- **Environment:** `Node v24.18.0`, `win32 x64`, `12th Gen Intel(R) Core(TM) i5-1235U`.
- **Mode:** `node-file` (`WAL`, `synchronous = FULL`, `foreign_keys = ON`). Each mutation runs full validation, RFC 8785 canonicalization, Web Crypto SHA-256 fingerprinting, `BEGIN IMMEDIATE`, 4 writes (`record` + `version` + `sequence` + `outbox`), and `COMMIT`.

| Mutations (`n`) | Total Duration | Latency p50 | Latency p95 |  Throughput | SQLite File Size | Outbox Rows |
| --------------: | -------------: | ----------: | ----------: | ----------: | ---------------: | ----------: |
|             100 |      180.52 ms |     1.17 ms |     2.86 ms | 554 ops/sec |        208,896 B |         100 |
|           1,000 |    1,845.20 ms |     1.07 ms |     2.70 ms | 542 ops/sec |      1,650,688 B |       1,000 |

> Local single-device Node.js measurements only — **not** cloud synchronization throughput or browser OPFS measurements.

## 5. Verification Commands & Actual Results

| Command                               | Environment          | Result           | Notes                                                                                                                                                                                       |
| :------------------------------------ | :------------------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm install`                        | Local                | `PASS`           | `529/529` supply-chain entries passed; 12 workspace projects linked                                                                                                                         |
| `pnpm format` / `pnpm format:check`   | Local                | `PASS`           | Exit 0                                                                                                                                                                                      |
| `pnpm -r build`                       | Local                | `PASS`           | All 12 projects built cleanly (`apps/web` `833` modules, `5.88s`; `MutationStudioPage` `21.61 kB` / `6.61 kB` gzip)                                                                         |
| `pnpm -r typecheck`                   | Local                | `PASS`           | Exit 0 across all 12 projects (`exactOptionalPropertyTypes`)                                                                                                                                |
| `pnpm -r lint`                        | Local                | `PASS`           | Exit 0; 0 errors (10 pre-existing `react-refresh/only-export-components` warnings)                                                                                                          |
| `pnpm -r test`                        | Local                | `PASS`           | **127/127 passed:** `config` 3, `database-types` 1, `permissions` 34, `protocol` 10, `storage-contracts` 6, `core` 4, `postgres-adapter` 7, `sqlite-adapter` 9, `ui` 10, `api` 23, `web` 20 |
| `pnpm check:boundaries`               | Local                | `PASS`           | `11 workspace packages verified, 0 violations` (`@synclab/core` pure)                                                                                                                       |
| `pnpm audit`                          | Local                | `PASS`           | `No known vulnerabilities found`                                                                                                                                                            |
| `apps/web/dist` leak scan             | Local                | `PASS`           | `DIST_CLEAN: 0 leaks found`                                                                                                                                                                 |
| Governance markdown link check        | Local                | `PASS`           | `CHECKED=79 BROKEN=0`                                                                                                                                                                       |
| Real SQLite atomic mutation benchmark | Local (Node 24)      | `PASS`           | Measured 100 & 1,000 durable atomic mutations                                                                                                                                               |
| Browser OPFS offline mutation E2E     | Browser (Playwright) | `BLOCKED`        | Playwright not installed                                                                                                                                                                    |
| Remote GitHub Actions CI              | Remote               | `NOT APPLICABLE` | Uncommitted local branch; no push authorized                                                                                                                                                |

## 6. Audit Findings

| ID      | Severity | Area                   | Finding                                                                                                  | Evidence                   | Disposition                                                                                               |
| :------ | :------: | :--------------------- | :------------------------------------------------------------------------------------------------------- | :------------------------- | :-------------------------------------------------------------------------------------------------------- |
| F-09-01 |    P2    | `MutationStudioPage`   | Runs against isolated `MemoryMutationStore` (not yet connected to browser OPFS worker mutation batching) | Explicit UI warning banner | Honest labeling; OPFS worker mutation batching planned with Phase 10 queue                                |
| F-09-02 |    P2    | `apps/web/dist` bundle | Entry chunk `857.75 kB` raw / `252.62 kB` gzip (`> 500 kB` Vite threshold)                               | `vite build` output        | Deferred (existing static `@supabase/supabase-js` import; `MutationStudioPage` lazy-loaded at `21.61 kB`) |
| F-09-03 |    P3    | ESLint                 | 10 pre-existing `react-refresh/only-export-components` warnings (`ui` 5, `web` 5)                        | `pnpm -r lint`             | Tracked; 0 errors                                                                                         |

## 7. Quality Gate Status

| Gate                                               | Status    | Evidence / Reason                                                        |
| :------------------------------------------------- | :-------- | :----------------------------------------------------------------------- |
| Mutation engineering skill (`MUT-001`–`MUT-027`)   | `PASS`    | Reference + checklist + `CHECKED=79 BROKEN=0`                            |
| Framework-independent `@synclab/core`              | `PASS`    | Zero React/Fastify/Supabase/SQLite deps; `check:boundaries` 0 violations |
| Atomic record + version + sequence + outbox tx     | `PASS`    | Real file-backed `node:sqlite` tests across 7 fault-injection points     |
| Duplicate-command & `OPERATION_ID_REUSED` defense  | `PASS`    | Verified in unit and SQLite integration tests                            |
| Distinct `localRevision` vs `serverRevision`       | `PASS`    | Local writes leave `serverRevision = 0`                                  |
| Tombstone deletes & `predecessorOperationId` chain | `PASS`    | Verified across DB close & reopen                                        |
| Mutation Studio UI & accessibility                 | `PASS`    | Real engine wired, honest sandbox banner, `axe-core` passes              |
| Build, typecheck, lint, test, audit, leak scan     | `PASS`    | 127/127 tests, exit 0 across all 12 projects, 0 audit vulns              |
| Browser OPFS offline E2E                           | `BLOCKED` | Playwright not installed                                                 |
| No unresolved local P0/P1 findings                 | `PASS`    | Zero P0/P1 defects open                                                  |

## 8. Deferred Functionality & Phase 10 Readiness

- Deferred to **Phase 10+**: durable outbox delivery state machine, inbox processing, dependency scheduler, backpressure, dead-letter queue, push/pull sync, server idempotency enforcement, retry scheduler, conflict resolution, and CRDTs.
- Earlier external blockers remain unchanged: live PostgreSQL/Supabase migration & RLS tests (Phases 05–06) and Playwright browser OPFS E2E (Phases 07–09).

Phase 09 local implementation, real SQLite atomicity/fault-injection verification, Mutation Studio, ADRs, benchmarks, and 127/127 tests are complete. **Phase 10 has not been started.**
