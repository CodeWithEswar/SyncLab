# ADR-0075: Reusing Existing PRNG, PriorityQueue & TokenBucketBudget Primitives

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 23 — Network Failure Injection Engine

## Context

Phase 23 requires deterministic random streams, a binary min-heap event scheduler, and token-bucket bandwidth throttling. Reimplementing these would duplicate Phase 10/14 algorithms already tested in `@synclab/algorithms`.

## Decision

1. Derive isolated per-`(seed, deviceId, direction, faultCategory)` streams via FNV-1a hashing on top of existing **`createSeededRng`** (`Mulberry32`). Never use simulation PRNGs for credentials (`NET-013`, `NET-014`).
2. Implement **`VirtualClockScheduler`** on top of existing **`PriorityQueue`** with deterministic `(executeAtMs, priority, sequence)` tie-breaking, cancellation, and anti-loop caps (`NET-015`, `NET-017`).
3. Implement **`BandwidthThrottleBucket`** on top of existing **`TokenBucketBudget`** with explicit `kbps → bytes/s` units and measured UTF-8 application payload bytes.

## Consequences

- Zero duplicated data structures across `@synclab/algorithms`.
- Unrelated UI events cannot perturb a device's fault random stream.
