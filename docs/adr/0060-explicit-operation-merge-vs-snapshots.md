# ADR-0060: Explicit Operation-Based Merge vs. Snapshot Inference

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 18 — Advanced Conflict Resolution Engine

## Context

Inferring deltas from snapshots (e.g., seeing `90` and `80` against base `100` and guessing `-10` and `-20`) breaks whenever an operation is already applied, replaced, or retried — causing double-counting or stock corruption.

## Decision

1. `mergeQuantityAdjustments()` operates strictly on explicit `QuantityAdjustmentOperation` records carrying `operationId`, `recordIncarnation`, and integer `delta` (`RES-022`).
2. Exclude operations listed in `alreadyAppliedIds` (backed by authoritative receipts) and deduplicate duplicate `operationId`s in-batch.
3. Enforce `allowNegative === false` by default and reject non-integer amounts or incarnation mismatches.

## Consequences

- Combining `-10` and `-20` on `100` yields `70` whether both are pending or `-20` was already applied (`80 - 10 = 70`), with zero double-counting.
