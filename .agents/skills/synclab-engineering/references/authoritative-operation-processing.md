# Authoritative Operation Processing & Server Transactions

Server-side transaction rules for `POST /v1/sync/push` (`PUSH-006`, `PUSH-010`, `PUSH-016`–`PUSH-020`, `PUSH-022`).

## Atomicity Boundary

- Never compose record mutation + receipt insert + change-log insert from separate Supabase REST calls.
- Execute each operation inside ONE PostgreSQL transaction (`withTransaction()` from `@synclab/postgres-adapter`) using `READ COMMITTED`, `SET LOCAL statement_timeout`, and row-level locking (`SELECT ... FOR UPDATE`).
- Allocate `change_log.sequence` exclusively via `private.next_project_change_sequence(workspace_id, project_id)` inside the same transaction so sequence order matches commit order.

## Idempotency & Receipt Resolution

- Enforce composite uniqueness `(workspace_id, project_id, operation_id)` on `public.operation_receipts`.
- Handle concurrent duplicate inserts (`23505` unique violation) safely by reading and comparing the committed receipt.
- Same `operation_id` + identical SHA-256 fingerprint → return `duplicate` with original `resulting_revision` and `receiptId`.
- Same `operation_id` + different fingerprint → reject with `OPERATION_ID_REUSED`; preserve original receipt untouched.

## Sequential Offline Dependencies

- Bind optional `operationDependencies[operationId] = predecessorOperationId` in the batch envelope without mutating the immutable Phase 08 `OperationEnvelopeV1` fingerprint.
- Look up the predecessor's authoritative receipt in the same workspace/project scope and verify compatible record identity.
- Return `dependency_blocked` if the predecessor receipt is absent or non-applied.
- Never silently skip revision validation when another device modified the record concurrently.
