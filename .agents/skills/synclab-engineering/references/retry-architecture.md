# Retry Scheduler, Backoff, Jitter, Circuit Breakers & Recovery (`RET-001`–`RET-030`)

Permanent resilience engineering rules for SyncLab. Complements [`idempotency-architecture.md`](./idempotency-architecture.md), [`persistent-queue-engine.md`](./persistent-queue-engine.md), [`push-synchronization.md`](./push-synchronization.md), and [`pull-synchronization.md`](./pull-synchronization.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `RET-001` | Every retry must preserve the original immutable operation identity. |
| `RET-002` | Retry attempts must preserve the original operation fingerprint. |
| `RET-003` | Retry scheduling must use durable state. |
| `RET-004` | A timeout does not prove that the server transaction failed. |
| `RET-005` | Unknown outcomes require idempotency-aware reconciliation. |
| `RET-006` | Authentication failures must not trigger unlimited retries. |
| `RET-007` | Authorization failures must not be bypassed through retry. |
| `RET-008` | Validation errors must not be retried without a meaningful state change. |
| `RET-009` | Retryable failures must use bounded scheduling policies. |
| `RET-010` | Automatic retries must use appropriate backoff and jitter. |
| `RET-011` | Retry attempts must respect operation dependencies. |
| `RET-012` | Priority scheduling must not cause indefinite starvation. |
| `RET-013` | Retry execution must respect concurrency limits. |
| `RET-014` | Retry budgets must prevent uncontrolled resource consumption. |
| `RET-015` | Circuit breakers must protect unhealthy services. |
| `RET-016` | Half-open circuit probes must be bounded. |
| `RET-017` | Circuit breakers must not bypass authentication or authorization. |
| `RET-018` | Offline waiting must not consume network-attempt budgets. |
| `RET-019` | Server `Retry-After` instructions must be respected within safe policy boundaries. |
| `RET-020` | Terminal failures must preserve diagnostic and recovery information. |
| `RET-021` | Dead-letter operations must not be silently discarded. |
| `RET-022` | Manual retry must not bypass integrity, dependency, or authorization rules. |
| `RET-023` | Scheduler ownership must prevent competing execution loops. |
| `RET-024` | Account and workspace changes must invalidate obsolete execution contexts. |
| `RET-025` | Retry state must survive supported database reopening and application reloads. |
| `RET-026` | Timers are scheduling hints, not authoritative execution guarantees. |
| `RET-027` | Browser background execution limitations must be documented. |
| `RET-028` | Automatic recovery must never create duplicate authoritative effects. |
| `RET-029` | Metrics must originate from actual execution evidence. |
| `RET-030` | Every resilience feature must have deterministic failure and recovery tests. |

## Browser Background Execution Limitations

Hidden tabs throttle timers, browsers suspend idle pages, and closed tabs terminate JS execution. SQLite holds durable `next_eligible_at` eligibility metadata so scheduling resumes honestly upon foreground activation or reload (`RET-025`–`RET-027`).
