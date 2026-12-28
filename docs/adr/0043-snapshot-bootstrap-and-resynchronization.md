# ADR-0043: Consistent Snapshot Bootstrap & Full Resynchronization

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 12 — Incremental Pull & Bidirectional Synchronization

## Context

Reading paginated rows without a fixed change-stream boundary produces torn snapshots under concurrent writes. Wiping SQLite to recover an expired cursor destroys unsynchronized local mutations.

## Decision

1. Capture snapshot manifests (`public.sync_snapshots`) with an authoritative `boundary_sequence` under `REPEATABLE READ` transactions and explicit expiration (default 1 hour).
2. Stage snapshot pages in `local_snapshots` without exposing partial downloads as active data.
3. Activate atomically inside `BEGIN IMMEDIATE`, skipping working-record overwrite when a pending `local_outbox` row exists (`PULL-016`), advancing the checkpoint to `boundary_sequence`, and deleting staged rows.
4. Follow activation immediately with incremental pull catch-up from `boundary_sequence`.

## Consequences

- New and stale devices bootstrap consistently without holding DB transactions across HTTP requests and without losing unsynchronized offline work.
