# ADR-0052: Worker Execution Generations & Local vs. Remote Fencing Boundaries

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 15 — Advanced Crash Recovery Engine

## Context

When a worker hangs, terminates, or gets replaced during account/workspace switching, late responses from the obsolete worker can corrupt active UI or local state. Similarly, developers sometimes mistakenly assume local lease fencing cancels already-dispatched HTTP requests.

## Decision

1. Introduce `WorkerSupervisor` in `@synclab/sqlite-adapter` (browser-safe) with monotonic `executionGeneration` tagging, bounded restart budgets reusing `@synclab/algorithms` (`computeJitteredDelay`, `TokenBucketBudget`), and explicit rejection of obsolete-generation responses (`REC-010`, `REC-022`).
2. Classify interrupted mutating RPCs as `OPERATION_OUTCOME_UNKNOWN`; never auto-replay arbitrary mutating RPCs.
3. Explicitly document that local SQLite fencing tokens reject obsolete local transitions only — remote duplicate protection depends on Phase 13 server-side idempotency receipts (`REC-013`).

## Consequences

- Eliminates stale-worker and scope-switch race conditions while keeping distributed fencing guarantees honest.
