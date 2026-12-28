# ADR 0115: Adaptive Synchronization Batch Controller (`AdaptiveBatchController`)

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 37 (Performance Engineering)

## Context

Sending individual synchronization operations incurs fixed per-request network, TLS, auth, and database transaction overhead. Unbounded dynamic batching risks memory spikes, timeouts, and oscillation.

## Decision

Implement `AdaptiveBatchController` in `@synclab/core` using EWMA latency smoothing (`ewmaAlpha = 0.3`), hysteresis (`increaseStreakRequired = 3`), additive increase (`+5`), multiplicative decrease (`× 0.5`), strict `[minBatchSize, maxBatchSize]` and `maxPayloadBytes` bounds. Explicitly exclude `authorization_error` and `validation_error` from congestion backoff.

## Consequences

- Deterministic O(1) per observation with zero unintended shrinkage on permission/schema rejections.
- Paired with `calculateSequentialBatchModel()` for transparent educational capacity modeling (explicitly excluding concurrency/contention).
