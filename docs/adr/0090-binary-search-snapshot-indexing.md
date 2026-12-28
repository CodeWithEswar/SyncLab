# ADR-0090: Binary-Search Snapshot Indexing & Forward Reconstruction

- **Status:** Accepted (Phase 28)
- **Date:** 2026-12-28

## Context

Replaying an entire experiment from event 1 on every timeline scrub scales poorly (`O(N)` per seek), while reversing live database transactions risks data loss.

## Decision

Store ordered full snapshots verified by canonical SHA-256 checksums. On seek to `targetSequence`, locate the nearest snapshot `<= targetSequence` via `findNearestSnapshotIndex()` (`O(log S)` binary search), restore it into an isolated read-only state, and apply only the remaining forward events (`TIME-001`, `TIME-014`, `TIME-017`).

## Consequences

Backward navigation never modifies live authoritative records and matches linear scan identically (verified via `fast-check` PBT).
