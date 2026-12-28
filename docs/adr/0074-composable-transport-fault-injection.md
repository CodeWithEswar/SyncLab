# ADR-0074: Composable Application-Level Transport Fault Injection

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 23 — Network Failure Injection Engine

## Context

Synchronization correctness must be tested under realistic failures (request loss, response loss after commit, duplicate delivery, reordering, latency/jitter, bandwidth limits, and clock skew) without disrupting OS networking or bypassing authorization/idempotency.

## Decision

1. Wrap outbound/inbound application transport inside **`NetworkFailureEngine`** (`@synclab/core/src/networking/`) with explicit versioned composition order (`NET-018`).
2. Keep **request loss** (`possiblyDispatched: false`, underlying transport never called) strictly distinct from **response loss** (`possiblyDispatched: true`, server may have committed) (`NET-004`, `NET-005`).
3. Preserve immutable operation IDs and payloads across bounded duplicate delivery (`NET-007`, `NET-010`).
4. Introduce zero hidden retries inside the fault layer — Phase 14 retry policies remain authoritative (`NET-019`, `NET-020`).

## Consequences

- Never touches OS networking or unrelated browser requests (`NET-002`, `NET-026`).
- Cleanly feeds Phase 24 Chaos Studio orchestration.
