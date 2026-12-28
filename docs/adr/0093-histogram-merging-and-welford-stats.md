# ADR-0093: Fixed-Bucket Histogram Merging & Welford Streaming Statistics

- **Status:** Accepted (Phase 29)
- **Date:** 2026-12-28

## Context

Averaging precomputed p95 percentiles across devices or time windows produces mathematically incorrect latency estimates, and naive sum-of-squares variance formulas suffer catastrophic floating-point cancellation.

## Decision

1. Use `WelfordAccumulator` (`O(1)` per sample) for numerically stable online mean and variance.
2. Use `FixedHistogram` (`O(log B)` binary-search insertion) and `mergeHistograms()` to preserve exact observation counts and sums before estimating percentiles (`OBS-015`).

## Consequences

Cross-device latency percentiles remain statistically valid, and zero observations return `null` rather than fabricated zero (`OBS-002`).
