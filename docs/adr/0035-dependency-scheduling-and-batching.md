# ADR-0035: Deterministic Dependency Scheduling & UTF-8 Batching

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 10 — Persistent Outbox & Inbox Engine

## Context

Local mutations produce dependency chains via `predecessor_operation_id`. Dispatching a dependent update before its predecessor violates causal order, and measuring batch size in JavaScript UTF-16 code units undercounts multi-byte payloads.

## Decision

1. Create pure, framework-independent `@synclab/algorithms` containing `PriorityQueue` (binary min-heap, `O(log n)` insert/extract, `O(1)` peek), `DependencyGraph` (iterative 3-color cycle detection preventing stack overflow), and `topologicalSort` (deterministic Kahn's algorithm, `O((V + E) log V)`).
2. Break topological ties deterministically by `(priority asc, localSequence asc, operationId asc)`.
3. Enforce both `maxBatchOperations` and `maxBatchBytes` using UTF-8 encoded byte lengths (`measureEncodedBytes` from `@synclab/protocol`).
4. Skip operations whose predecessors are missing, blocked, delayed (`nextEligibleAt > now`), or part of a dependency cycle, returning explicit skip reasons without mutating queue state during preview.

## Consequences

- Equivalent queue states always produce identical dispatch batches.
- Deep linear dependency chains (5,000+ nodes) traverse iteratively with zero stack overflow risk.
