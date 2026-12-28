# Push Synchronization (`PUSH-001`–`PUSH-030`)

Permanent governance for offline-to-cloud push synchronization in SyncLab. Complements [`persistent-queue-engine.md`](./persistent-queue-engine.md), [`local-mutation-engine.md`](./local-mutation-engine.md), [`synchronization-protocol.md`](./synchronization-protocol.md), and [`database-transactions.md`](./database-transactions.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `PUSH-001` | The server is authoritative for shared record state. |
| `PUSH-002` | Every synchronization request must be authenticated and authorized. |
| `PUSH-003` | Client-supplied identity and permission claims are not authoritative. |
| `PUSH-004` | Immutable operation envelopes must remain unchanged during transport. |
| `PUSH-005` | Retrying an operation must preserve its original identity and fingerprint. |
| `PUSH-006` | Record changes, operation receipts, and required change-log entries must commit atomically. |
| `PUSH-007` | Never acknowledge an operation before its authoritative transaction commits. |
| `PUSH-008` | A lost HTTP response does not prove that a transaction failed. |
| `PUSH-009` | Unknown outcomes must preserve operation identity. |
| `PUSH-010` | Every operation must have baseline authoritative duplicate protection before production push is enabled. |
| `PUSH-011` | Never claim exactly-once network delivery. |
| `PUSH-012` | A batch-level HTTP success does not imply every operation succeeded. |
| `PUSH-013` | Every acknowledgement must be correlated with its original operation. |
| `PUSH-014` | Invalid acknowledgements must not modify durable queue state. |
| `PUSH-015` | Stale workers must not overwrite newer local queue ownership. |
| `PUSH-016` | Server revisions must be assigned by authoritative transactions. |
| `PUSH-017` | Client timestamps must not determine authoritative ordering. |
| `PUSH-018` | Dependencies must be verified by the server. |
| `PUSH-019` | Stale revisions must not silently overwrite newer server data. |
| `PUSH-020` | Record deletion must preserve required tombstones. |
| `PUSH-021` | Network requests must not execute inside SQLite transactions. |
| `PUSH-022` | Server transactions must not remain open during unrelated network requests. |
| `PUSH-023` | Never expose privileged database credentials to browser clients. |
| `PUSH-024` | Never silently discard unsynchronized operations. |
| `PUSH-025` | A push acknowledgement does not prove that every replica has converged. |
| `PUSH-026` | Push acknowledgements must not advance pull checkpoints. |
| `PUSH-027` | Every authoritative operation requires real transaction and authorization tests. |
| `PUSH-028` | Synchronization metrics must originate from actual requests and persisted outcomes. |
| `PUSH-029` | If safe duplicate protection cannot be implemented, production push must remain disabled. |
| `PUSH-030` | Synchronization must preserve tenant isolation at every execution boundary. |

## 18-Stage Push Pipeline

1. Resolve active account, workspace, project, and device scope.
2. Verify synchronization eligibility and local database readiness.
3. Verify authentication state and acquire single-runner execution ownership.
4. Read eligible outbox operations and construct a bounded protocol batch.
5. Claim operations transactionally (monotonic fencing token) and persist `in_flight` intent **before** leaving the DB lock (`PUSH-021`).
6. Obtain bearer token, execute authenticated HTTP POST (`X-Request-Id`, timeout, `AbortSignal`, response size cap, no blind retry).
7. Validate response envelope, batch correlation, unique IDs, and per-operation outcomes (`PUSH-012`–`PUSH-014`).
8. Reconcile acknowledgements transactionally, enforcing fencing token checks (`PUSH-015`), preserving newer local edits, and saving validated receipt evidence.
9. Emit post-commit reactive events and update measured execution metrics (`PUSH-028`).
