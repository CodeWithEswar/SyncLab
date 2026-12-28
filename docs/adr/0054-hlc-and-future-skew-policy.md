# ADR-0054: Hybrid Logical Clocks & Future-Skew Anomaly Policy

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 16 — Distributed Logical Clock Engine

## Context

Physical wall clocks can jump backward due to NTP corrections, sleep/wake cycles, or misconfigured user devices, while malicious clients may supply far-future timestamps to distort ordering.

## Decision

1. Implement standard HLC local and receive rules using `bigint` millisecond physical components and bounded logical counters (`CLK-019`).
2. Reject remote HLC timestamps exceeding `maxFutureSkewMs: 300_000n` (5 minutes) with `HlcClockAnomalyError` (`FUTURE_SKEW_EXCEEDED`) instead of silently clamping immutable event timestamps (`CLK-020`).
3. Never use HLC ordering alone to detect concurrency or resolve business conflicts — use vector clocks for concurrency (`CLK-004`, `CLK-030`).

## Consequences

- Monotonic logical progression survives local clock regression while blocking malicious future-timestamp skew injection.
