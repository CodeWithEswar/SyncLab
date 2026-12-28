# ADR-0042: Local Authoritative Shadow Records & Atomic Checkpoints

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 12 — Incremental Pull & Bidirectional Synchronization

## Context

Applying remote authoritative changes directly onto `local_records` without a base shadow copy risks silently overwriting unsynchronized local edits or failing to detect conflicts against tombstones. Advancing checkpoints outside the apply transaction causes permanent missed updates on crash.

## Decision

1. Add SQLite migration `0007-pull-checkpoints-shadow-and-conflicts` (`LOCAL_SCHEMA_VERSION = 7`) creating `local_authoritative_records`, `local_sync_checkpoints`, `local_sync_conflicts`, and `local_snapshots`.
2. Execute remote change validation, shadow update, conflict detection, pending-edit preservation, `local_inbox` update, and checkpoint compare-and-set advancement inside ONE `BEGIN IMMEDIATE` transaction.
3. Remote application never writes rows to `local_outbox` (`PULL-012`), eliminating feedback loops.
4. Push acknowledgements never advance `local_sync_checkpoints` (`PULL-013`).

## Consequences

- Crash or fault before COMMIT rolls back both record writes and checkpoint advancement atomically.
- Pending local edits survive incoming server updates and deletions intact with durable conflict evidence.
