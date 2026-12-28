# Advanced Crash Recovery, Execution Journaling & Supervision (`REC-001`–`REC-030`)

Permanent crash-consistency and recovery governance for SyncLab. Complements [`retry-architecture.md`](./retry-architecture.md), [`idempotency-architecture.md`](./idempotency-architecture.md), [`persistent-queue-engine.md`](./persistent-queue-engine.md), [`worker-architecture.md`](./worker-architecture.md), and [`storage-recovery.md`](./storage-recovery.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `REC-001` | Durable state is authoritative after an execution environment terminates. |
| `REC-002` | In-memory execution state must be reconstructable or safely discarded. |
| `REC-003` | Critical execution transitions must have durable evidence. |
| `REC-004` | A missing response does not prove transaction rollback. |
| `REC-005` | Recovery must preserve immutable operation identities. |
| `REC-006` | Recovery must preserve original operation fingerprints. |
| `REC-007` | Interrupted operations must be reconciled before unsafe re-execution. |
| `REC-008` | Recovery must be idempotent. |
| `REC-009` | Repeated recovery must not introduce duplicate authoritative effects. |
| `REC-010` | Stale workers must not commit obsolete state transitions. |
| `REC-011` | Execution ownership must be acquired atomically. |
| `REC-012` | Lease expiration alone must not prove that a previous execution stopped. |
| `REC-013` | Fencing tokens must be verified at protected state-transition boundaries. |
| `REC-014` | Checkpoints must never advance without durable application of required changes. |
| `REC-015` | Recovery must not silently discard unsynchronized user data. |
| `REC-016` | Database corruption must trigger controlled recovery behavior. |
| `REC-017` | Unsupported schema versions must fail safely. |
| `REC-018` | Automatic database reset is prohibited. |
| `REC-019` | Destructive recovery requires explicit authorization and impact disclosure. |
| `REC-020` | Recovery must preserve account, workspace, project and device isolation. |
| `REC-021` | Recovery must respect current authentication and authorization. |
| `REC-022` | Recovery must not bypass retry budgets or circuit breakers. |
| `REC-023` | Recovery actions must be bounded and cancellable where safe. |
| `REC-024` | Recovery diagnostics must not expose credentials or unnecessary private payloads. |
| `REC-025` | Recovery journals must not grow without bounds. |
| `REC-026` | Clean shutdown markers are advisory, not proof of complete integrity. |
| `REC-027` | Recovery success must be supported by verified invariants. |
| `REC-028` | Recovery must distinguish restored, degraded, blocked and unrecoverable conditions. |
| `REC-029` | Browser execution and storage limitations must be documented. |
| `REC-030` | Every critical recovery boundary requires deterministic crash-injection tests. |

## Execution Journal vs. SQLite WAL

SQLite's WAL (`PRAGMA journal_mode = WAL`) guarantees atomic page-level database commit/rollback across process crashes. SyncLab's **execution journal** records distributed workflow transitions (claims, submission intents, verified receipts, checkpoint commits, recovery sessions) so startup reconciliation knows which operations may have crossed network boundaries. Neither replaces the other.

## Supported vs. Unrecoverable Failures

Recoverable (within durable evidence guarantees): app reload, tab close, worker termination, Node restart, network drop, interrupted SQLite/PG transaction, server commit with lost HTTP response.

Outside guaranteed recovery: complete physical device loss, browser storage eviction of unsynchronized local writes, and unrecoverable disk/SQLite page corruption without prior sync or backup.

## Fencing Limitation

Local SQLite fencing tokens prevent obsolete workers or tabs from committing stale local state transitions, but they **do not** cancel HTTP requests that already reached the server. Remote duplicate protection relies on Phase 13 server-side idempotency receipts.
