# Acknowledgement, Batch & Cursor Semantics

## Operation Acknowledgement Outcomes

| Status | Meaning | Future Client Handling |
| :--- | :--- | :--- |
| `applied` | Authoritative mutation committed + receipt saved | Remove from outbox; record `resultRevision` |
| `duplicate` | Previously processed `operationId` recognized | Apply stored outcome; no extra write |
| `conflict` | Rejected due to revision/policy conflict | Retain details for manual/auto resolution |
| `rejected` | Non-retryable validation or authz failure | Surface error; do not retry blindly |
| `retryable` | Guaranteed **not** committed; transient failure | Retry later preserving same `operationId` |
| `unknown` | Cannot prove commit vs rollback | Verify receipt or retry safely with same `operationId` |

## Batch Semantics

- Individual operations execute inside independent transaction boundaries unless an explicit atomic-batch contract is introduced.
- Responses correlate results strictly by `operationId`, never array position alone.
- Incomplete or malformed push responses MUST NOT cause clients to discard pending outbox items.

## Cursors & Checkpoints

- Wire revisions and cursors use decimal bigint strings (avoiding JS 53-bit precision loss).
- `CheckpointAck` reflects **durably committed** local client state — never merely downloaded pages.
- Validation endpoints never return `applied` or `duplicate` acknowledgements.
