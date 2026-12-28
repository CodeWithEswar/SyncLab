# ADR-0097: Warm-Up Separation, Independent Trials & Coordinated Omission

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 30 — Advanced Benchmark Studio

## Context

Combining JIT/cache warm-up samples with steady-state measurements skews distributions. Reporting only closed-loop service time hides queue waiting time experienced under fixed arrival rates (coordinated omission).

## Decision

1. `runMicrobenchmark()` executes `warmupIterations` in an isolated phase excluded from `trials` and `mergedHistogram` (`BENCH-004`).
2. Repeated trials are stored independently, aggregated with `WelfordAccumulator` across trial throughputs, and combined for latency quantiles strictly via `mergeHistograms()` — never averaging precomputed percentiles (`BENCH-010`, `BENCH-019`).
3. `simulateBoundedOpenLoop()` uses `TokenBucketBudget` to schedule arrivals independently of worker completion, recording `schedulingDelaysMs` separately from `serviceTimesMs` and observing `delay + service` in `endToEndHistogram` (`BENCH-026`).

## Consequences

- Tail latency metrics accurately reflect queue wait when offered load exceeds capacity.
- Statistical uncertainty (std dev, IQR, MAD, CV) and sample counts remain visible (`BENCH-017`).
