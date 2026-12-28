# SyncLab Benchmark Platform Architecture

Phase 30 introduces a reproducible, correctness-first benchmarking engine in `@synclab/core`, authenticated governance/comparison APIs in `@synclab/api`, and the interactive **Benchmark Studio** in `@synclab/web`.

## Core Pipeline

1. **Definition Validation (`validateBenchmarkDefinition`):** Versioned `BenchmarkDefinitionV1` validated against `DEFAULT_BENCHMARK_SAFETY_BUDGET` and forbidden executable/target field lists (`BENCH-005`, `BENCH-014`, `BENCH-016`, `BENCH-022`).
2. **Environment Fingerprinting (`EnvironmentFingerprint`):** Records runtime, mode, workload model, cache condition, protocol version, dataset fingerprint, device count, and optional commit (`BENCH-006`, `BENCH-012`, `BENCH-025`).
3. **Seeded Workload Generation (`generateSeededWorkload`):** Deterministic Mulberry32 PRNG (`@synclab/algorithms`) with `uniform`, `sequential`, `hotspot`, and `zipf` key distributions and `O(log k)` prefix-sum operation sampling.
4. **Execution Models:**
   - **Closed-loop (`runMicrobenchmark`):** Warm-up separated from independent trials, monotonic `performance.now()`, cooperative cancellation, lightweight harness overhead tracking (`BENCH-004`, `BENCH-015`, `BENCH-024`).
   - **Open-loop (`simulateBoundedOpenLoop`):** `TokenBucketBudget` arrival scheduling with explicit coordinated-omission tracking (`schedulingDelaysMs` vs `serviceTimesMs`) (`BENCH-026`).
   - **Capacity Simulator (`simulateWorkloadCapacity`):** Pure mathematical queue demonstration (`800 ops/s`, `4 workers × 150 ops/s` → `600 cap`, `6,000 backlog`, `10.0s drain`).
5. **Statistical Analysis:** Reuses `WelfordAccumulator`, `FixedHistogram`, `mergeHistograms`, and `estimateHistogramPercentile`. Computes mean, variance, stdDev, median, IQR, MAD, and CV; returns `null` on empty samples (`BENCH-010`, `BENCH-011`, `BENCH-017`, `BENCH-019`).
6. **Algorithm Arena (`ALGORITHM_ARENA_CATALOG`):** Curated execution over real `G_COUNTER_V1`, `PN_COUNTER_V1`, `OR_SET_V1`, `computeStructuralDiff`, `computeLineDiff`, and `buildMerkleTree`.
7. **Regression Intelligence (`compareBenchmarkRuns`):** Enforces compatibility, correctness-first acceptance, minimum trial count, and policy thresholds (`-10%` throughput, `+15%` P95, `+20%` heap).

## Honest Scope & Environment Boundaries

- No live server-side PostgreSQL load runner, k6 binary, or Playwright E2E runner is configured in this local environment. `POST /v1/projects/:projectId/benchmarks/:benchmarkId/runs` returns an honest `503 BENCHMARK_RUNNER_UNAVAILABLE`.
- Browser **Algorithm Arena** executes real `@synclab/algorithms` routines locally; **Capacity Simulator** is explicitly labeled as a mathematical demonstration.

## Related Documents

- [Governance Reference (`BENCH-001`–`030`)](../../.agents/skills/synclab-engineering/references/benchmark-architecture.md)
- [Benchmark Threat Model](../security/benchmark-threat-model.md)
- [ADR-0096](../adr/0096-correctness-first-benchmarking.md)
- [ADR-0097](../adr/0097-warmup-trials-and-coordinated-omission.md)
- [ADR-0098](../adr/0098-regression-policy-and-isolation.md)
