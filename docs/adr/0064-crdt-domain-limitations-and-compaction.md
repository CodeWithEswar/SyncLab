# ADR-0064: CRDT Domain Limitations & Causal-Stability Compaction

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 19 — Advanced CRDT Engine

## Context

CRDTs solve eventual convergence for compatible algebraic structures, but they are frequently misused for domain-constrained data (e.g., bank balances or non-negative inventory) and their metadata (`removedDots`, replica slots) grows monotonically if compacted naively by wall-clock TTL.

## Decision

1. **No generic CRDTs for constrained domains (`CRDT-016`, `CRDT-036`):** Explicitly document and enforce that `G-Counter` and `PN-Counter` are **not** substitutes for transactional domain enforcement on financial ledgers or non-negative inventory. Those remain governed by Phase 17/18 conflict detection, explicit operation merge, and authoritative preconditions.
2. **Metadata retention over unsafe TTL pruning (`CRDT-021`, `CRDT-022`):** Do **not** prune `removedDots` or retired replica slots purely on elapsed wall-clock time, because an offline replica returning after the TTL would resurrect deleted elements (`CRDT-019`).
3. **Explicit admission bounds (`CRDT-031`):** Bound serialized payload sizes, replica map cardinality, dot counts, and `CRDT Map` schema fields via explicit limits rather than silently dropping metadata.
4. **Preserve internal metadata (`CRDT-010`, `CRDT-011`):** Persist and transmit full CRDT envelopes rather than projected application scalars, and reject incompatible `recordIncarnation` merges (`CRDT-013`).

## Consequences

- Metadata growth is transparent and bounded by admission policies until a causal-stability compaction protocol (using version vectors / epoch barriers) is introduced in a future phase.
- Product surfaces (including CRDT Studio) display explicit domain limitations alongside each CRDT type so developers do not adopt counters for constrained invariants.
