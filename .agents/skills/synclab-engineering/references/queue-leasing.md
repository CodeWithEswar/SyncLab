# Queue Leasing, Fencing Tokens & Stale Claim Recovery

Rules for safe concurrent worker ownership over SQLite outbox queues (`QUE-009`–`QUE-013`, `QUE-025`, `QUE-030`).

## Transactional Claims & Fencing

- Claiming operations must execute inside `BEGIN IMMEDIATE` (atomic single-writer transaction in SQLite).
- Each successful lease allocates a strictly monotonic integer `fencing_token` from `local_fencing_state` (`id = 1`).
- Every owned transition (`in_flight`, `acknowledged`, `retry_waiting`, `outcome_unknown`, `conflict`, `rejected`, `dead_letter`, `release`) must verify both `claim_owner === lease.ownerId` and `fencing_token === lease.fencingToken`.
- Stale workers presenting an expired or superseded token must fail cleanly without modifying durable rows.

## Stale Claim Recovery

When a lease's `expires_at <= now`:

- **Pre-dispatch (`claimed`):** No network transmission began, so the operation may safely return to `pending` with its claim cleared.
- **Possibly dispatched (`in_flight`):** Lease expiration does **not** prove the server rejected or never saw the operation (`QUE-012`). Transition to `outcome_unknown` and preserve `operation_id` and `fingerprint` so reconciliation can verify authoritative outcome safely before any retry.
- Record every recovery in `local_queue_events` with reason and previous owner/token metadata.
