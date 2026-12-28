# ADR-0032: Atomic Record, History & Outbox Transaction Boundary

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 09 — Atomic Local Mutation Engine

## Context

Persisting a local record first and queuing a synchronization operation afterward creates a crash window where local state diverges permanently from what the server ever receives.

## Decision

Route every local mutation (`create`, `update`, `delete`) through `@synclab/core`'s `LocalMutationEngine`. Inside a **single** SQLite `BEGIN IMMEDIATE ... COMMIT` transaction:

1. Verify duplicate `operationId` (deduplicate if fingerprint matches; reject `OPERATION_ID_REUSED` if different).
2. Validate collection existence, `schemaVersion`, payload schema subset, and `expectedLocalRevision`.
3. Allocate monotonic `local_sequence` from `local_sequence_state`.
4. Persist `local_records` (or tombstone `deleted_at`).
5. Append immutable `local_record_versions` snapshot.
6. Append immutable canonical `local_outbox` entry (`status = 'pending'`).

Pre-commit failures roll back every write; post-commit lost responses return `unknown-outcome` recoverable via `verifyOperationOutcome(operationId)`.

## Consequences

- **Positive:** Eliminates silent record/outbox drift and makes local mutation retries safe via stable `operationId`.
- **Negative:** All writes serialize per database inside `BEGIN IMMEDIATE` transactions.
