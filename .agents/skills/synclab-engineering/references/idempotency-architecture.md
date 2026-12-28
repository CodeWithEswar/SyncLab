# Idempotency, Durable Deduplication & Replay Protection (`IDEM-001`–`IDEM-030`)

Permanent idempotency rules for SyncLab. Complements [`push-synchronization.md`](./push-synchronization.md), [`pull-synchronization.md`](./pull-synchronization.md), [`canonical-serialization.md`](./canonical-serialization.md), and [`database-transactions.md`](./database-transactions.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `IDEM-001` | Every remotely executed mutation must have a stable operation identity. |
| `IDEM-002` | Retries must preserve the original operation identity. |
| `IDEM-003` | Immutable operation envelopes must not change during replay. |
| `IDEM-004` | Operation fingerprints must use deterministic, versioned serialization. |
| `IDEM-005` | Duplicate detection must be durable. |
| `IDEM-006` | In-memory caches are not authoritative duplicate protection. |
| `IDEM-007` | Authentication and authorization must occur before returning protected receipt information. |
| `IDEM-008` | Operation identity must be scoped according to the authoritative tenant and project contract. |
| `IDEM-009` | The same operation identity with incompatible immutable content must be rejected. |
| `IDEM-010` | Record mutations, required receipts, and change-log entries must commit atomically. |
| `IDEM-011` | A receipt must not report success before the authoritative transaction commits. |
| `IDEM-012` | Concurrent duplicate requests must not produce repeated authoritative effects. |
| `IDEM-013` | A lost response does not prove transaction failure. |
| `IDEM-014` | Unknown outcomes must preserve the original operation identity. |
| `IDEM-015` | Replaying a completed operation must return its documented authoritative outcome. |
| `IDEM-016` | A replay must not generate another change-log entry for an already applied operation. |
| `IDEM-017` | Transient infrastructure failures must not be permanently cached as successful outcomes. |
| `IDEM-018` | A fingerprint is not an authentication credential. |
| `IDEM-019` | Client-supplied fingerprints must be independently verified. |
| `IDEM-020` | Receipt retention must have explicit safety guarantees. |
| `IDEM-021` | Expired receipt history must not silently permit unsafe operation re-execution. |
| `IDEM-022` | Receipt deletion must follow an authorized lifecycle policy. |
| `IDEM-023` | Remote change application must remain duplicate-safe. |
| `IDEM-024` | Push receipt reconciliation must not advance pull checkpoints. |
| `IDEM-025` | Never claim exactly-once network delivery. |
| `IDEM-026` | Never claim unlimited duplicate protection without durable evidence supporting that guarantee. |
| `IDEM-027` | Every idempotent operation requires concurrency and fault-injection tests. |
| `IDEM-028` | Idempotency metrics must originate from actual execution outcomes. |
| `IDEM-029` | Idempotency must never bypass authorization or business validation. |
| `IDEM-030` | Every new implementation must preserve previous-phase contracts and regression tests. |

## Delivery Guarantee Statement

SyncLab provides **retryable at-least-once HTTP submission with duplicate-safe authoritative processing** within its active receipt retention window and archived compact identity tombstones (`operation_identity_tombstones`). It never claims exactly-once network delivery (`IDEM-025`).
