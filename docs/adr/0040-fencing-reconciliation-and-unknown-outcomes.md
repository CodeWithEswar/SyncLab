# ADR-0040: Fencing-Checked Reconciliation & Unknown Delivery Outcomes

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 11 — Real Push Synchronization Engine

## Context

Network timeouts, malformed responses, or expired worker leases can occur after the server has already committed a push operation. Treating uncertainty as failure or overwriting newer local edits causes data loss.

## Decision

1. Persist `in_flight` intent in SQLite **before** executing the HTTP request; never hold SQLite transactions open across network calls (`PUSH-021`).
2. Classify timeouts, network errors, aborts, invalid JSON, and schema failures as `outcome_unknown`, preserving the original `operationId` and fingerprint (`PUSH-008`, `PUSH-009`).
3. Save validated authoritative receipt metadata to `local_operation_receipts` even when a stale worker's fencing token no longer owns the queue row (`PUSH-015`).
4. Only advance `local_records.server_revision` monotonically during reconciliation — never overwrite `local_records.payload` or `local_records.local_revision` when newer local edits exist.
5. Push acknowledgements never advance pull synchronization checkpoints (`PUSH-026`).

## Consequences

- Safe reconciliation under lost responses, stale workers, and concurrent local editing.
