# ADR-0089: Immutable Dead-Letter Recovery & Linked Corrections

- **Status:** Accepted (Phase 27)
- **Date:** 2026-12-28

## Context

Editing a failed operation's payload in place while keeping its original idempotency key violates idempotency semantics and destroys forensic evidence.

## Decision

`planDeadLetterRecovery()` enforces read-only original envelopes (`preservesOriginalEnvelope: true`). Unknown outcomes require receipt reconciliation without generating a new `operationId`; transient exhaustion reuses the exact original `operationId`; invalid payloads or domain constraint failures require a **new linked correction** (`generatesNewOperationId: true`, `OPS-010`–`012`).

## Consequences

No silent duplicate effects or rewritten audit histories during dead-letter recovery.
