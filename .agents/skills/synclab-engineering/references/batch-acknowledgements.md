# Batch Acknowledgements, Reconciliation & Unknown Outcomes

Client reconciliation rules for authoritative push responses (`PUSH-008`, `PUSH-009`, `PUSH-012`–`PUSH-015`, `PUSH-024`–`PUSH-026`).

## Acknowledgement Outcomes

| Outcome | Meaning | Local Queue Transition |
| :--- | :--- | :--- |
| `applied` | Server committed mutation, receipt, and change-log entry | `in_flight` → `acknowledged` (with `receiptId` + `resultRevision`) |
| `duplicate` | Server found matching committed receipt | `in_flight` → `acknowledged` (with original receipt) |
| `conflict` | Revision/tombstone/create-exists conflict | `in_flight` → `conflict` (never silent overwrite) |
| `rejected` | Non-retryable validation/authz/identity mismatch | `in_flight` → `rejected` |
| `retryable` | Transient server/dependency unavailability | `in_flight` → `retry_waiting` |
| `dependency_blocked` | Predecessor not applied authoritatively | `in_flight` → `pending` (awaiting predecessor) |
| `unknown` | Malformed response, lost response, or timeout | `in_flight` → `outcome_unknown` (preserve `operationId`) |

## Preserving Newer Local Edits & Fencing Evidence

- Only advance `local_records.server_revision` monotonically; **never** overwrite `local_records.payload` or `local_records.local_revision` when newer local edits exist.
- If a worker's lease expired before the valid server response arrived, persist the validated receipt in `local_operation_receipts` without overwriting the newer owner's queue row (`PUSH-015`).
- Push acknowledgements never advance pull synchronization checkpoints (`PUSH-026`).
