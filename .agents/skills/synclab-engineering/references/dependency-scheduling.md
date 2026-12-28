# Dependency Scheduling & Batch Construction

Rules for deterministic scheduling over the persistent outbox (`QUE-007`, `QUE-008`, `QUE-018`).

## Graph & Ordering

- Represent operation dependencies as a directed graph in pure, framework-independent `@synclab/algorithms`.
- Detect self-loops and multi-node cycles iteratively (avoid deep recursion stack overflows on long chains).
- Sort eligible operations deterministically using Kahn's topological sort backed by a binary min-heap priority queue:
  1. Lower numeric `priority` first (e.g., `0` = high, `10` = normal, `20` = low).
  2. Earlier `localSequence` ascending.
  3. Lexicographical `operationId` ascending as final stable tie-breaker.
- An operation is eligible only when its status is `pending` (or `retry_waiting` with `nextEligibleAt <= now`), all declared predecessors are `acknowledged` (or already included earlier in the same ordered batch), and no dependency cycle involves it.

## Batch Construction

- Enforce both `maxBatchOperations` and `maxBatchBytes` using UTF-8 encoded byte length (`measureEncodedBytes` from `@synclab/protocol`), never UTF-16 `.length`.
- Never include an operation whose predecessor is missing, blocked, rejected, conflicted, or dead-lettered (unless explicitly isolated by policy).
- Never mutate queue state merely to preview a batch; claiming happens in a separate atomic transaction.
