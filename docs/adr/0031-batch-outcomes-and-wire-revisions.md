# ADR-0031: Batch Partial Outcomes & Decimal-String Wire Revisions

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 08 — Versioned Synchronization Protocol

## Context

JavaScript `number` loses integer precision above `2^53 - 1`, risking silent truncation of PostgreSQL `bigint` revisions and cursors. All-or-nothing batch semantics would also let one bad offline mutation block 99 valid ones.

## Decision

- Represent every wire revision and cursor sequence as a validated non-negative **decimal integer string** (`/^(?:0|[1-9][0-9]*)$/`).
- Treat push batches as bounded containers (`maxBatchOperations: 100`, `maxRequestBytes: 1 MiB`) with strict single-tenant scope consistency and unique `operationId`s.
- Return explicit per-operation acknowledgements (`applied`, `duplicate`, `conflict`, `rejected`, `retryable`, `unknown`) correlated strictly by `operationId` rather than array index.
- Incomplete responses or unknown outcomes must never cause future clients to drop pending outbox entries.

## Consequences

- **Positive:** Zero precision loss across 64-bit DB values and clear recovery semantics for partial batches.
- **Negative:** Consumers must compare revisions via `BigInt()` or server ordering rather than naive JS numeric comparison.
