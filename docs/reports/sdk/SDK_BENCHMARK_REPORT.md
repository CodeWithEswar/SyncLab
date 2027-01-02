# SyncLab SDK — Benchmark & Scalability Report

All numbers below distinguish **reproduced local microbenchmarks**, **prior local loopback PostgreSQL runs**, and **unmeasured production workloads**. Never extrapolate single-machine timings into internet SLA guarantees.

## 1. Test Hardware & Environment

- **OS:** Windows (`win32`)
- **CPU:** 12th Gen Intel(R) Core(TM) i5-1235U (12 logical processors)
- **Memory:** 16 GiB RAM
- **Runtime:** Node.js `v24.18.0`
- **Benchmark Script:** [`packages/sdk/measure.mjs`](../../../packages/sdk/measure.mjs) (1 writer, sequential small `tasks` creates, fresh temp directory per case, 1 trial per size)

## 2. Fresh Local Microbenchmark Results (2027-01-02)

Raw output: [`evidence/sdk-measure.log`](./evidence/sdk-measure.log)

> **Concurrency caveat:** This fresh run executed concurrently while `verify-sdk-consumer.mjs` and `vitest` ran in a separate background shell (`task-14348`), explaining higher tail latency and lower peak throughput compared with the quieter earlier baseline in Section 3.

| Adapter | Records | Writes/s | p50 (ms) | p95 (ms) | p99 (ms) | RSS (MiB) | File Bytes | Drain / Reopen (ms) | Overflow Rejected |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| Memory (non-durable) | 100 | 3,226 | 0.185 | 0.654 | 4.113 | 78 | N/A | 5.50 (mock drain) | N/A |
| Memory (non-durable) | 1,000 | 6,521 | 0.115 | 0.292 | 0.425 | 106 | N/A | 11.55 (mock drain) | N/A |
| Memory (non-durable) | 10,000 | 9,477 | 0.084 | 0.206 | 0.357 | 195 | N/A | 63.87 (mock drain) | N/A |
| SQLite (Node file) | 100 | 421 | 2.336 | 3.175 | 5.882 | 217 | 753,664 | 13.94 (reopen) | N/A |
| SQLite (Node file) | 1,000 | 544 | 1.553 | 3.043 | 5.578 | 227 | 2,514,944 | 13.29 (reopen) | N/A |
| SQLite (Node file) | 10,000 | 257 | 2.331 | 10.610 | 38.747 | 262 | 20,340,736 | 188.24 (reopen) | **Yes** (`RESOURCE_LIMIT_EXCEEDED`) |

## 3. Comparison with Quieter Earlier Baseline (`phase-31-sdk-readiness.md`)

| Case | Pre-Optimization | Quieter Optimized Baseline | Fresh Concurrent Run (2027-01-02) |
| :--- | ---: | ---: | ---: |
| SQLite 10,000 writes/s | 74 | 697 | 257 |
| SQLite 10,000 p95 (ms) | 34.273 | 1.969 | 10.610 |
| SQLite 10,000 reopen (ms) | — | 73.15 | 188.24 |
| SQLite 10,000 file size (bytes) | — | 20,357,120 | 20,340,736 |
| Memory 10,000 mock drain (ms) | 3,941.16 | 46.96 | 63.87 |

**Key observation:** The temp-table incremental capacity trigger (`replica_capacity` / `replica_version`) eliminated `O(N²)` queue rescans, preserving `~20 MB` storage footprint for 10,000 queued records and cleanly rejecting operation `10,001` with `RESOURCE_LIMIT_EXCEEDED` while preserving `pendingCount === 10,000` across reopen.

## 4. Prior Loopback PostgreSQL 17 & Hosted Samples (Not Re-Run)

From [`docs/phases/phase-31-sdk-readiness.md`](../../phases/phase-31-sdk-readiness.md):

| Workload | Measured Time | Scope & Exclusions |
| :--- | ---: | :--- |
| Push 1,000 records (20 batches) | 11,950 ms | Local loopback Fastify injection + PostgreSQL 17 + file SQLite (excludes local record creation) |
| Pull 1,000 records (4 pulls × 5 pages) | 389 ms | Local loopback Fastify + PostgreSQL 17 + file SQLite |
| Snapshot bootstrap 1,002 rows (6 pages, 2 tombstones) | 209 ms | Local loopback; rejected concurrent write & different snapshot creator |
| Hosted Supabase 12-record push (60s client deadline) | 32,924 ms | Prior live run over internet TLS; 12/12 acknowledged, 0 unknown outcomes |

## 5. Scalability Ceilings & What Is NOT Benchmarked

- **Hard limits:** Active outbox capped at `10,000` ops or `16 MiB`; `SnapshotBootstrapEngine` capped at `10,000` rows (`50 × 200`); `createManifest` capped at `10,000` records; push batch `<= 100`; pull pages `<= 20`; payload canonical size `<= 65,536` bytes.
- **NOT benchmarked:** Multi-trial statistical variance (only 1 trial per size in `measure.mjs`), concurrent multi-writer contention, sustained high-volume internet traffic, mobile device CPU/I/O, battery impact, browser OPFS large-DB compaction, or `EXPLAIN ANALYZE` on production-sized PostgreSQL tables.
