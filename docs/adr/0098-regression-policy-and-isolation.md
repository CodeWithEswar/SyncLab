# ADR-0098: Environment-Aware Regression Policy & Sandbox Isolation

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 30 — Advanced Benchmark Studio

## Context

Comparing cold-cache browser runs against warm-cache Node runs produces meaningless regression alerts. Accepting arbitrary executable benchmark scripts or target URLs creates severe RCE and SSRF exposure.

## Decision

1. `compareBenchmarkRuns()` enforces `checkEnvironmentCompatibility()` across execution mode, runtime, workload model, cache condition, protocol version, dataset fingerprint, and device count before computing deltas (`BENCH-012`).
2. Default regression thresholds: throughput `-10%`, P95 latency `+15%`, peak heap `+20%`, correctness violation = immediate failure (`BENCH-020`). Zero denominators yield `null`, never `NaN` or `Infinity`.
3. `validateBenchmarkDefinition()` recursively rejects executable/target keys (`code`, `script`, `eval`, `fn`, `function`, `targetUrl`, `endpointUrl`, `externalUrl`) and enforces bounded safety budgets (`BENCH-014`, `BENCH-016`, `BENCH-022`).
4. Algorithm Arena executes only the curated `ALGORITHM_ARENA_CATALOG` entries.

## Consequences

- Eliminates arbitrary code execution and SSRF surfaces in both API validation and browser Studio.
- Prevents false regression verdicts caused by comparing incompatible environments or insufficient trials.
