# ADR-0036: Persistent Inbox Deduplication, Quarantine & Dead-Letter Retention

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 10 — Persistent Outbox & Inbox Engine

## Context

Incoming authoritative change streams operate under at-least-once delivery. Duplicate deliveries are expected, whereas incompatible payloads reusing an existing `(stream_id, change_sequence)` signal tampering or upstream corruption. Similarly, dropping failed outgoing operations to free queue capacity causes silent data loss.

## Decision

1. Validate every incoming change with `@synclab/protocol`'s `changeEnvelopeV1Schema` and compare decimal sequence strings strictly with `BigInt`.
2. Enforce `UNIQUE (workspace_id, project_id, stream_id, change_sequence)` in `local_inbox`. Exact fingerprint matches deduplicate idempotently; mismatched fingerprints transition the existing receipt to `quarantined` with `INBOX_INCOMPATIBLE_DUPLICATE` rather than overwriting.
3. Compute durable applied cursors strictly across contiguous `applied` sequences, never skipping gaps or quarantined entries.
4. Enforce queue backpressure (`maxPendingOperations`, `maxPendingBytes`) by rejecting new incompatible writes cleanly with `QUEUE_CAPACITY_EXCEEDED` instead of evicting pending operations.
5. Retain dead-letter operations for inspection and allow explicit operator reprocessing that preserves immutable `operation_id` and SHA-256 fingerprint.

## Consequences

- Silent data loss from eviction or conflicting duplicate overwrites is prevented by construction.
- Operators receive transparent quarantine and dead-letter diagnostics before authorizing recovery.
