# ADR-0091: Non-Monotonic Divergence Search & Explicit Compatibility

- **Status:** Accepted (Phase 28)
- **Date:** 2026-12-28

## Context

Two divergent replay executions can later converge to the same checksum; therefore state divergence is NOT monotonic and binary search can miss the earliest mismatch. Likewise, silently reinterpreting unknown event versions corrupts historical analysis.

## Decision

1. Implement `findFirstDivergence()` as a linear scan across recorded verification boundaries so transient divergences are never skipped.
2. Enforce `validateReplayCompatibility()` explicitly against `REPLAY_FORMAT_VERSION` and `REPLAY_ENGINE_VERSION` (`TIME-023`).

## Consequences

Replay verification returns honest `verified`, `diverged`, or `incompatible` statuses without speculative heuristics.
