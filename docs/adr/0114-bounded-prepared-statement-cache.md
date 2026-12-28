# ADR 0114: Bounded Per-Handle Prepared-Statement Cache in `NodeSqliteAdapter`

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 37 (Performance Engineering)

## Context

`packages/sqlite-adapter` previously called `db.prepare()` inline on every query (`200` call sites). Microbenchmarking on Node `v24.18.0` (`node:sqlite`) showed `2,000` inserts taking `14.35 ms` uncached vs `4.39 ms` with statement reuse (**3.27× faster**), and `500` indexed selects dropping from `21.41 ms` to `16.76 ms` (**1.28× faster**).

## Decision

Introduce `BoundedStatementCache` (`maxEntries = 64`, O(1) `Map`-LRU eviction) owned strictly by each `NodeSqliteAdapter` instance and cleared immediately on `close()`. Never share prepared statements across database handles, accounts, workspaces, or devices.

## Consequences

- `99.86%` hit rate (`2,198` hits / `3` misses) verified in a 5-trial `NodeSqliteAdapter` run (`64.41 ms` median for 2,000 Zod-validated inserts).
- Bounded memory footprint and clean disposal (`entries === 0` after `close()`).
- Trade-off: per-row Zod validation (`~60 ms` of the `64.41 ms`) remains the dominant cost in `insertRecord()`, intentionally preserved to protect data integrity (`PERF-004`).
