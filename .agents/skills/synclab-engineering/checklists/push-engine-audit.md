# Push Synchronization Audit Checklist

Use when implementing or reviewing push engines, transports, sync gateways, server operation processors, or reconciliation logic (`PUSH-001`–`PUSH-030`).

## Security & Authorization

- [ ] `POST /v1/sync/push` enforces verified bearer authentication (`PUSH-002`, `PUSH-003`).
- [ ] Actor identity comes strictly from verified token context, never request body.
- [ ] Active workspace membership, project access, and role permissions checked server-side (`PUSH-030`).
- [ ] Non-member workspace/project queries conceal existence (`404`).
- [ ] Service-role/DB credentials remain strictly server-only (`PUSH-023`).
- [ ] Access tokens and authorization headers are redacted from logs and UI request inspectors.

## Transport & Protocol Integrity

- [ ] HTTPS enforced in production; base URL validated; timeout + `AbortSignal` supported.
- [ ] Response byte size capped and response envelope runtime-validated (`PUSH-014`).
- [ ] Zero blind automatic POST retries on uncertain outcomes.
- [ ] Immutable operation envelopes remain unchanged across transport (`PUSH-004`, `PUSH-005`).

## Server Transactions & Idempotency

- [ ] Record mutation, version history, receipt, and change-log insert commit in ONE PostgreSQL transaction (`PUSH-006`).
- [ ] `change_log.sequence` allocated inside the active transaction via locked allocator.
- [ ] Duplicate `operation_id` with identical fingerprint returns original receipt (`PUSH-010`).
- [ ] Duplicate `operation_id` with mismatched fingerprint rejects and preserves original receipt.
- [ ] Concurrent duplicate requests cannot repeat authoritative effects.
- [ ] Stale revisions return `conflict` instead of silently overwriting newer data (`PUSH-019`).
- [ ] Deletes preserve tombstones (`PUSH-020`).

## Local Reconciliation & UI

- [ ] Network calls never run inside SQLite transactions (`PUSH-021`).
- [ ] Timeout / lost response / invalid response transitions to `outcome_unknown`, preserving `operationId` (`PUSH-008`, `PUSH-009`).
- [ ] Newer local edits survive older acknowledgements untouched.
- [ ] Stale worker fencing tokens cannot overwrite newer queue ownership (`PUSH-015`).
- [ ] Push acknowledgements never advance pull checkpoints (`PUSH-026`).
- [ ] Push Studio reports only real measured metrics and clearly distinguishes local sandbox vs live DB (`PUSH-028`).
