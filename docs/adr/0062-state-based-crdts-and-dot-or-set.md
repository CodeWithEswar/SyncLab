# ADR-0062: State-Based CRDTs & Dot-Tagged Observed-Remove Sets

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 19 — Advanced CRDT Engine

## Context

SyncLab's synchronization protocol operates over at-least-once delivery with retries, reordered batches, and intermittent offline replicas. Operation-based CRDTs (CmRDTs) require reliable causal delivery of every operation, whereas state-based CRDTs (CvRDTs) converge whenever states satisfy join-semilattice laws (commutativity, associativity, idempotency).

For collaborative tag/membership sets, naive tombstone sets either fail to handle re-addition cleanly or lose concurrency semantics.

## Decision

1. Standardize Phase 19 on **state-based CRDTs (CvRDTs)** with pure, framework-independent implementations inside `@synclab/algorithms/src/crdt/`: `G_COUNTER_V1`, `PN_COUNTER_V1`, `G_SET_V1`, `OR_SET_V1`, `LWW_REGISTER_V1`, and `CRDT_MAP_V1` (`CRDT-001`–`003`).
2. Implement `OR_SET_V1` as a **dot-tagged add-wins Observed-Remove Set** storing explicit `(replicaId, eventSeq)` dots alongside `removedDots` (`CRDT-019`, `CRDT-020`). Removing an element only retires dots observed at removal time; concurrent additions carry fresh dots and remain visible.
3. Implement `LWW_REGISTER_V1` ordered strictly by `HLC -> replicaId -> eventId` (never raw physical timestamps alone, `CRDT-018`) and reject contradictory values claiming the same event identity (`CRDT-007`).
4. Expose all types through the centralized `CrdtTypeRegistry` in `@synclab/core`, failing closed on unknown type IDs or versions (`CRDT-012`) and prohibiting user-supplied executable CRDT code (`CRDT-030`).

## Consequences

- Duplicate, reordered, or regrouped state merges converge identically when compatible replicas eventually exchange state (`CRDT-035`).
- Removing elements leaves `removedDots` metadata until a proven causal-stability compaction protocol exists (see ADR-0064).
- Finite `fast-check` property-based tests verify semilattice laws over generated samples, while explicitly not claiming formal mathematical proof (`CRDT-033`, `CRDT-034`).
