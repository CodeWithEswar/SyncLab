# Benchmark Studio & Performance Engineering Reference (`BENCH-001`–`BENCH-030`)

> Permanent governance for SyncLab reproducible benchmarking, seeded workload generation, open-loop and closed-loop scheduling, coordinated omission, statistical analysis, correctness-first acceptance, baseline comparison, regression policies, and isolation.

## Mandatory Rules

| Rule | Requirement |
| :--- | :--- |
| `BENCH-001` | Every published benchmark must originate from actual execution. |
| `BENCH-002` | Every benchmark must declare its measurement boundaries. |
| `BENCH-003` | Correctness must be verified independently of performance. |
| `BENCH-004` | Warm-up observations must remain separate from measured trials. |
| `BENCH-005` | Benchmark definitions must be versioned. |
| `BENCH-006` | Workload seeds and environment metadata must be recorded. |
| `BENCH-007` | Virtual time must not be represented as real execution speed. |
| `BENCH-008` | Logical operations and transport attempts must remain distinct. |
| `BENCH-009` | Failed and unknown operations must not be silently excluded. |
| `BENCH-010` | Percentiles must not be averaged across incompatible distributions. |
| `BENCH-011` | Missing measurements must not become zero. |
| `BENCH-012` | Incompatible benchmark environments must be identified. |
| `BENCH-013` | Benchmark traffic must remain isolated from production workloads. |
| `BENCH-014` | Benchmark execution must enforce resource limits. |
| `BENCH-015` | Cancellation must preserve durable synchronization evidence. |
| `BENCH-016` | Benchmark definitions must not execute arbitrary user code. |
| `BENCH-017` | Benchmark results must identify their sample counts. |
| `BENCH-018` | Performance improvements must not be claimed without evidence. |
| `BENCH-019` | Statistical uncertainty must remain visible. |
| `BENCH-020` | Performance regressions must use documented comparison policies. |
| `BENCH-021` | Benchmarks must not bypass authentication or tenant isolation. |
| `BENCH-022` | Load generators must not target arbitrary external services. |
| `BENCH-023` | Benchmark cleanup must affect only authorized run-owned resources. |
| `BENCH-024` | Instrumentation overhead must be documented. |
| `BENCH-025` | Cache conditions must be recorded. |
| `BENCH-026` | Results must distinguish offered and achieved load. |
| `BENCH-027` | Correctness failures invalidate performance acceptance. |
| `BENCH-028` | Historical benchmark results must remain immutable. |
| `BENCH-029` | Benchmark execution must not exceed configured safety budgets. |
| `BENCH-030` | No unresolved P0 or P1 findings at phase completion. |

## Methodology Pillars

1. **Reuse Existing Engines:** Orchestrate existing `@synclab/algorithms` (`WelfordAccumulator`, `FixedHistogram`, `mergeHistograms`, `estimateHistogramPercentile`, `createSeededRng`, `TokenBucketBudget`), `@synclab/core` observability, SQLite/PostgreSQL adapters, virtual devices, network fault engine, and CRDT/conflict engines — never build competing implementations.
2. **Closed-Loop vs Open-Loop:** Closed-loop workers submit the next operation after completion (offered load drops when the system slows). Open-loop schedules arrivals independently via a bounded token bucket and explicitly records scheduling delay (coordinated omission) and dropped/rejected work.
3. **Coordinated Omission:** Never report only service time when queue waiting is part of the workload experience; keep `schedulingDelayMs` distinct from `serviceDurationMs` and include it in `endToEndDurationMs`.
4. **Correctness-First Acceptance:** A faster execution that drops, corrupts, or duplicates authoritative state MUST fail acceptance (`BENCH-003`, `BENCH-027`).
5. **Statistical Honesty:** Separate warm-up from repeated independent trials (`BENCH-004`). Merge compatible fixed-bucket histograms rather than averaging percentiles (`BENCH-010`). Handle zero denominators and missing samples without returning fabricated zeros (`BENCH-011`).
6. **Isolation & Security:** Reject arbitrary executable JS (`eval` / `Function`), external SSRF target URLs, and cross-tenant reads (`BENCH-016`, `BENCH-021`, `BENCH-022`).

## Related Documents

- [Benchmark Platform Architecture](../../../../docs/architecture/benchmark-platform.md)
- [Benchmark Threat Model](../../../../docs/security/benchmark-threat-model.md)
- [Observability Architecture](./observability-architecture.md)
- [Performance Standards](./performance.md)
