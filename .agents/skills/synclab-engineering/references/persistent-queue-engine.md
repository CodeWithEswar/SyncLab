# Persistent Queue Engine (`QUE-001`–`QUE-030`)

Durable local outbox and inbox queue governance for SyncLab. Complements [`local-mutation-engine.md`](./local-mutation-engine.md), [`synchronization-protocol.md`](./synchronization-protocol.md), and [`sqlite-engineering.md`](./sqlite-engineering.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `QUE-001` | SQLite is the authoritative source of local queue state. |
| `QUE-002` | In-memory queues must never replace durable operation persistence. |
| `QUE-003` | Immutable operation contents must remain separate from mutable delivery metadata. |
| `QUE-004` | Every queue state transition must follow an explicit state machine. |
| `QUE-005` | State transitions must be transactional. |
| `QUE-006` | Invalid transitions must fail without changing durable state. |
| `QUE-007` | Operation dependencies must be respected. |
| `QUE-008` | Scheduling must be deterministic for equivalent queue states. |
| `QUE-009` | Queue claims must be atomic. |
| `QUE-010` | Only the current valid lease owner may complete an owned transition. |
| `QUE-011` | Stale workers must not overwrite newer worker state. |
| `QUE-012` | Lease expiration does not prove that a network operation failed. |
| `QUE-013` | Unknown delivery outcomes must preserve operation identity. |
| `QUE-014` | Never acknowledge an operation without verified authoritative evidence. |
| `QUE-015` | Never discard pending operations to reduce queue size. |
| `QUE-016` | Dead-letter operations must remain inspectable. |
| `QUE-017` | Dead-letter reprocessing must preserve immutable operation identity. |
| `QUE-018` | Queue batches must respect operation count and encoded byte limits. |
| `QUE-019` | Queue capacity limits must be enforced before accepting incompatible writes. |
| `QUE-020` | Incoming changes must be deduplicated using their authoritative identity. |
| `QUE-021` | Inbox receipt does not mean local application succeeded. |
| `QUE-022` | Checkpoints must not advance beyond durably applied changes. |
| `QUE-023` | Queue metadata must remain isolated by account, workspace, project, and device. |
| `QUE-024` | Never expose sensitive operation payloads in default diagnostic logs. |
| `QUE-025` | Never perform network requests inside SQLite transactions. |
| `QUE-026` | Queue subscriptions must reflect committed database state. |
| `QUE-027` | Every queue transition requires correctness and concurrency tests. |
| `QUE-028` | Queue metrics must originate from actual persisted state or measured events. |
| `QUE-029` | Never claim exactly-once network delivery. |
| `QUE-030` | Queue recovery must preserve unsynchronized user data. |

## Outbox State Machine

Valid states: `pending`, `claimed`, `in_flight`, `acknowledged`, `retry_waiting`, `outcome_unknown`, `conflict`, `rejected`, `dead_letter`.

- Immutable columns (`operation_id`, `canonical_envelope`, `fingerprint`, `local_sequence`, `predecessor_operation_id`, `operation_type`, `record_id`, `collection_id`, `protocol_version`, `result_local_revision`, `created_at`) must never be updated by queue delivery transitions.
- Every state transition appends an immutable event row to `local_queue_events` inside the same transaction.
- `acknowledged` is terminal and requires authoritative evidence (`acknowledgedAt` / server receipt context).
- `dead_letter` is inspectable and may only transition back to `pending` via explicit operator reprocessing that preserves `operation_id` and `fingerprint`.

## Backpressure & Capacity Policy

- Track pending/active operation count and total UTF-8 encoded envelope bytes.
- Warning threshold alerts operators; critical threshold rejects new incompatible local writes cleanly inside the mutation boundary without evicting or truncating existing pending operations (`QUE-015`, `QUE-019`).
