# ADR-0067: Read-Only Verification & Conservative Anti-Entropy Reconciliation

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 20 — Distributed Consistency & Convergence Engine

## Context

Automated consistency checkers frequently corrupt systems when they blindly overwrite local databases, advance checkpoints upon matching hashes, or mistake legitimate offline work and replication lag for corruption.

## Decision

1. Verification (`ConsistencyEngine.verifyPair`, `NodeSqliteConsistencyStore.captureSnapshot`) is strictly **read-only** over production records and **never** advances sync checkpoints (`CONS-017`, `CONS-021`).
2. Separate `expected_replication_lag` and `pending_local_changes` from `divergent` and `integrity_violation` using durable checkpoint and quiescence evidence (`CONS-008`, `CONS-009`, `CONS-030`).
3. Allow automatic reconciliation plans **only** for approved non-destructive actions (`resume_incremental_pull`, `resume_pending_push`, `reconcile_operation_receipts`, `apply_compatible_crdt_merge`, `wait_for_pending_operations`) executed through existing Phase 09–19 pipelines (`CONS-018`, `CONS-029`).
4. Require explicit manual review for conflicts, incarnation mismatches, unexpected records, incompatible schemas, corrupted checkpoints, and invariant failures (`CONS-019`, `CONS-036`).
5. Persist every verification run as an immutable row (`local_consistency_runs`, `consistency_runs`); reverification always creates a new run (`CONS-026`).

## Consequences

- Pending immutable outbox operations always survive verification and reconciliation (`CONS-020`).
- Historical audit evidence is preserved verbatim for post-incident investigation.
