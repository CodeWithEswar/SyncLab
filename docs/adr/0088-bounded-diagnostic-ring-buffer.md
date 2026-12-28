# ADR-0088: Bounded Diagnostic Ring Buffer & Honest Trace Completeness

- **Status:** Accepted (Phase 27)
- **Date:** 2026-12-28

## Context

Unbounded diagnostic event capture risks exhausting browser memory and slowing synchronization, while incomplete trace pipelines must never fabricate missing spans.

## Decision

1. Store transient nonessential diagnostic observations in `BoundedDiagnosticRingBuffer` (dropping oldest observations first while never evicting required idempotency receipts, active queues, or recovery journals — `OPS-025`, `OPS-029`).
2. `projectOperationTrace()` deduplicates by `eventId`, sorts deterministically, and classifies completeness strictly as `complete-for-recorded-boundary`, `partial`, `unavailable`, or `redacted` (`OPS-021`, `OPS-022`).

## Consequences

Memory stays strictly bounded and developers see real evidence gaps honestly.
