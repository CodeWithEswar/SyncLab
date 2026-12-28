# Persistent Queue Integrity Audit Checklist

Use when implementing or reviewing outbox, inbox, scheduler, lease, or dead-letter code (`QUE-001`–`QUE-030`).

## Outbox & State Machine

- [ ] SQLite persists all queue state; no in-memory-only queue replaces durable storage (`QUE-001`, `QUE-002`).
- [ ] Immutable envelope/fingerprint columns remain untouched by delivery metadata updates (`QUE-003`).
- [ ] Every transition validates against the explicit state machine inside a transaction (`QUE-004`–`QUE-006`).
- [ ] Invalid transitions reject cleanly without partial writes or event emission (`QUE-006`, `QUE-026`).
- [ ] Transition history appends to `local_queue_events` atomically.

## Scheduling & Batching

- [ ] Cycles (self and multi-node) are detected iteratively without stack overflow (`QUE-007`).
- [ ] Equivalent queue states yield identical deterministic ordering (`QUE-008`).
- [ ] Batch limits measure UTF-8 encoded bytes and operation count (`QUE-018`).
- [ ] Blocked/missing predecessors prevent dependent operations from premature dispatch (`QUE-007`).

## Leases, Fencing & Recovery

- [ ] Batch claiming runs inside `BEGIN IMMEDIATE` and assigns monotonic fencing tokens (`QUE-009`).
- [ ] Owned transitions verify both owner ID and exact fencing token (`QUE-010`, `QUE-011`).
- [ ] Stale `claimed` operations recover to `pending`; stale `in_flight` recover to `outcome_unknown` (`QUE-012`, `QUE-013`).
- [ ] No network calls run inside SQLite transactions (`QUE-025`).

## Capacity, Dead Letters & Inbox

- [ ] Queue full rejects incompatible new writes without dropping pending operations (`QUE-015`, `QUE-019`).
- [ ] Dead letters remain inspectable and reprocessing preserves `operation_id` (`QUE-016`, `QUE-017`).
- [ ] Inbox validates envelopes, compares sequences via `BigInt`, deduplicates by `(stream_id, change_sequence)`, and quarantines incompatible duplicates (`QUE-020`–`QUE-022`).
- [ ] Queue diagnostics redact raw payloads by default and report only real persisted counts (`QUE-024`, `QUE-028`).
