# ADR-0048: Scoped Circuit Breakers & Bounded Half-Open Probes

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 14 — Intelligent Retry & Resilience Engine

## Context

Continuously hammering an unavailable API wastes device battery, network budgets, and server capacity, whereas tripping a global circuit on ordinary user validation errors causes self-inflicted outages.

## Decision

1. Scope `CircuitBreaker` instances per transport (`push-transport`, `pull-transport`, etc.).
2. Count only service-availability failures (`recordsCircuitFailure === true`) — never validation errors, conflicts, rate limits, or auth denials (`RET-015`, `RET-017`).
3. Enforce bounded `halfOpenMaxConcurrent` recovery probes (`default: 1`) requiring `successThreshold` (`default: 2`) consecutive successes before closing (`RET-016`).

## Consequences

- Protects unhealthy dependencies without letting malformed payloads block unrelated traffic.
