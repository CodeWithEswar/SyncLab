# ADR-0096: Correctness-First Benchmarking & Reuse of Existing SyncLab Engines

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 30 — Advanced Benchmark Studio

## Context

Performance tests that measure speed without independently validating authoritative data integrity risk promoting fast but corrupting implementations. Likewise, duplicating synchronization, CRDT, conflict, or telemetry engines inside the benchmark harness would invalidate measurements against the real product.

## Decision

1. Every benchmark execution separates lifecycle completion (`completed`) from acceptance (`accepted` vs `failed_correctness`). A correctness violation immediately triggers `confirmed_policy_violation` even if throughput improved (`BENCH-003`, `BENCH-027`).
2. Benchmark modules live under `packages/core/src/benchmarks/` and orchestrate existing `@synclab/algorithms` (`WelfordAccumulator`, `FixedHistogram`, `mergeHistograms`, `estimateHistogramPercentile`, `createSeededRng`, `TokenBucketBudget`, CRDTs, diff, Merkle) and `@synclab/core` helpers without creating competing engines.

## Consequences

- Faster regressions that lose or duplicate operations cannot pass CI or Studio comparison gates.
- Benchmarks measure authentic repository code paths rather than synthetic mock loops.
