# SyncLab Crash Recovery Engine Architecture

## Supported Failure Model

| Failure Scenario                       | Recoverable                  | Guarantee & Mechanism                                                                    |
| :------------------------------------- | :--------------------------- | :--------------------------------------------------------------------------------------- |
| App reload / browser tab close         | Yes (within durable storage) | SQLite WAL + durable `local_execution_journal` + startup reconciliation                  |
| Worker termination / hang              | Yes (bounded)                | `WorkerSupervisor` generation bump, bounded backoff restart, `OPERATION_OUTCOME_UNKNOWN` |
| Node process restart                   | Yes                          | Reopen WAL DB, detect interrupted session, recover abandoned leases                      |
| Interrupted SQLite / PG transaction    | Yes                          | Engine-native atomic rollback (no partial records, outbox, or checkpoints)               |
| Server commit with lost HTTP response  | Yes                          | Phase 13 server-side idempotency receipt lookup & atomic local ACK commit                |
| Interrupted pull before checkpoint     | Yes                          | Atomic shadow record + checkpoint commit; resume from last verified cursor               |
| Schema newer than runtime / corruption | Safe halt                    | Blocks writes (`REC-016`–`REC-018`); zero automatic database reset                       |
| Browser storage eviction               | **Not guaranteed**           | Unsynchronized local writes cannot be restored once evicted by browser                   |
| Complete physical device loss          | **Not guaranteed**           | Only previously synced cloud records survive                                             |

## Startup Reconciliation Pipeline

`storage` → `ownership` → `journal` → `receipts` → `checkpoint` → `scheduler` → `verification`

1. Verify `local_metadata` scope, schema compatibility, and SQLite structural integrity.
2. Recover expired/abandoned leases and increment monotonic `local_fencing_state`.
3. Commit pending local acknowledgements backed by durable receipts.
4. Reconcile `possibly_submitted` operations via Phase 13 receipts when authenticated and online (otherwise enter controlled `degraded` state keeping safe local writes available).
5. Validate pull checkpoint monotonicity and durable inbox evidence without silent reset.
6. Rebuild Phase 14 retry scheduler state without resetting attempt counts.
7. Verify application-level invariants before publishing `operational` or `degraded` readiness.

## Browser Limitations (`REC-029`)

- Hidden tabs throttle JS timers; closed tabs halt JS execution.
- Local fencing tokens stop stale local commits only — they cannot cancel HTTP requests already dispatched over the network.
