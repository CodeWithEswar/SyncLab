# ADR-0063: Separating CRDT Command Idempotency from State-Merge Idempotency

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 19 — Advanced CRDT Engine

## Context

A common distributed-systems misconception is assuming that because CRDT `merge(A, A) = A` is idempotent, repeated local user commands (such as retrying a `+1` increment after a timeout) are automatically idempotent. In reality, each local increment assigns a higher replica slot or fresh dot, so re-executing the command double-counts the mutation.

## Decision

1. Distinguish **state-merge idempotency** (`CRDT-008`: merging the same serialized `CrdtStateEnvelopeV1` repeatedly yields an identical state) from **command-level idempotency** (`CRDT-009`: applying the same local command with a stable `commandId` executes at most once).
2. Persist `local_crdt_commands` in SQLite v13 and `crdt_command_receipts` in PostgreSQL Phase 19 with composite tenant-scoped uniqueness over `(workspace_id, project_id, command_id)` and a canonical payload fingerprint.
3. Commit local CRDT state transitions and command receipts inside a single atomic transaction (`CRDT-023`, `CRDT-024`), replaying the stored receipt on matching retries and rejecting mismatched payloads reusing an existing `commandId`.
4. Keep remote state merges strictly isolated from outgoing command echoes (`CRDT-025`).

## Consequences

- Retrying a timed-out local increment never double-counts, while duplicate network state deliveries remain harmless via semilattice merge.
- Both SQLite and PostgreSQL maintain an auditable command receipt table alongside the authoritative CRDT state snapshot.
