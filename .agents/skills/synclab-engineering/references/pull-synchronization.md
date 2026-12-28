# Pull Synchronization, Checkpoints & Snapshot Bootstrap (`PULL-001`–`PULL-025`)

Permanent rules for incremental pull synchronization, remote application, checkpoint integrity, snapshot bootstrap, full resynchronization, and Realtime wake-up signals. Complements [`push-synchronization.md`](./push-synchronization.md), [`inbox-architecture.md`](./inbox-architecture.md), and [`persistent-queue-engine.md`](./persistent-queue-engine.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `PULL-001` | PostgreSQL is authoritative for shared record state. |
| `PULL-002` | Realtime notifications are wake-up signals, not durable change history. |
| `PULL-003` | Every pull request requires authentication and authorization. |
| `PULL-004` | Change streams must remain tenant and project scoped. |
| `PULL-005` | Cursors must use a visibility-safe authoritative ordering mechanism. |
| `PULL-006` | Wall-clock timestamps alone are not valid synchronization cursors. |
| `PULL-007` | Checkpoints must advance only after successful durable local application. |
| `PULL-008` | Remote changes and their checkpoint must commit atomically. |
| `PULL-009` | Replaying an already applied remote change must be safe. |
| `PULL-010` | Older remote revisions must not overwrite newer authoritative revisions. |
| `PULL-011` | Remote changes must not silently destroy pending local edits. |
| `PULL-012` | Applying remote changes must not generate new outgoing mutations. |
| `PULL-013` | Push acknowledgements must not advance pull checkpoints. |
| `PULL-014` | Snapshot bootstrap must use a consistent authoritative boundary. |
| `PULL-015` | Invalid or expired cursors require explicit recovery. |
| `PULL-016` | Full resynchronization must preserve unsynchronized local operations. |
| `PULL-017` | Tombstones must prevent stale record resurrection. |
| `PULL-018` | Unauthorized change-stream access must be denied. |
| `PULL-019` | A disconnected device cannot be assumed synchronized. |
| `PULL-020` | An empty pull response does not independently prove global convergence. |
| `PULL-021` | Unknown protocol or schema versions must fail safely. |
| `PULL-022` | Every synchronization execution must be bounded. |
| `PULL-023` | Every local application must verify active database ownership. |
| `PULL-024` | Realtime subscription failure must not cause permanent change loss. |
| `PULL-025` | Snapshot or checkpoint corruption must never trigger silent data deletion. |

## Remote Application vs Local Mutation

- Remote authoritative changes **must** enter through the dedicated remote application path (`origin = 'remote_authoritative'` or `'snapshot_bootstrap'`), never `LocalMutationEngine`.
- `local_authoritative_records` stores last-known server state separately from `local_records` working state so pending local edits survive incoming server updates intact (`PULL-011`).
- Conflicts persist in `local_sync_conflicts`; silent last-write-wins overwrites are forbidden.
