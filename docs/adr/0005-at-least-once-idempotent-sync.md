# ADR-0005: At-Least-Once Delivery with Transactional Idempotent Processing

- **Status:** Accepted (Implementation deferred to protocol/core phases)
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `packages/protocol`, `packages/core`, storage adapters

## Context

Real networks drop packets, lose acknowledgements, reorder messages, and retry requests. Claiming exactly-once network delivery is mathematically misleading under unreliable transport.

## Decision

Design the synchronization protocol explicitly for **at-least-once delivery**. Assign durable client-generated operation IDs (`op_id`) and enforce deduplication on the server by recording idempotency receipts inside the **same database transaction** that applies mutations and appends change-log entries.

## Alternatives Considered

1. **Best-effort fire-and-forget writes:** Loses mutations during disconnects or server errors.
2. **Un-deduplicated retries:** Causes duplicate side effects and corrupted state when acknowledgements are lost.

## Consequences & Trade-Offs

- **Positive:** Safe retries across disconnects, restarts, and lost ACKs; honest distributed guarantees.
- **Negative / Risks:** Requires idempotency receipt storage and explicit retention/cleanup policies.

## Verification Plan

Verified in later phases with unit tests, integration transaction tests, chaos lost-ACK tests, and `fast-check` property-based idempotency invariants.
