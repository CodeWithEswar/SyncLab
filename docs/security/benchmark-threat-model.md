# Benchmark Studio Security Threat Model

- **Phase:** 30 — Advanced Benchmark Studio
- **Master Threat Register:** [threat-model.md](./threat-model.md) (`TM-221`–`TM-228`)

| ID       | Threat                                                     | Severity | Control                                                                                                          | Verification                                                              |
| :------- | :--------------------------------------------------------- | :------: | :--------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------ |
| `TM-221` | Arbitrary code execution in benchmark definitions or Arena |    P0    | Recursive `FORBIDDEN_DEFINITION_FIELDS` rejection + curated `ALGORITHM_ARENA_CATALOG` (zero `eval`/`Function`)   | `benchmarks/engine.test.ts` & `apps/api/src/__tests__/benchmarks.test.ts` |
| `TM-222` | SSRF via external load-generator target URLs               |    P0    | `targetUrl`/`endpointUrl`/`externalUrl` forbidden; zero arbitrary outbound HTTP runner                           | `validateBenchmarkDefinition()` & `benchmarks/routes.ts`                  |
| `TM-223` | Cross-tenant benchmark read/compare/execute                |    P0    | Workspace membership check + `404` concealment + `benchmark:*` RBAC (`BENCH-021`)                                | `apps/api/src/__tests__/benchmarks.test.ts`                               |
| `TM-224` | Resource exhaustion / DoS via unbounded workloads          |    P1    | `DEFAULT_BENCHMARK_SAFETY_BUDGET` caps ops (50k), payloads (64 KiB), devices (10), concurrency (32), trials (20) | `validateBenchmarkDefinition()` & `simulateBoundedOpenLoop()`             |
| `TM-225` | Misleading regression pass on corrupt/fast code            |    P1    | Correctness-first `acceptanceStatus: 'failed_correctness'` & immediate `confirmed_policy_violation`              | `benchmarks/engine.test.ts` & `benchmarks.test.tsx`                       |
| `TM-226` | Incompatible environment comparison hiding regressions     |    P1    | `checkEnvironmentCompatibility()` blocks cross-mode/runtime/cache comparisons                                    | `benchmarks/engine.test.ts` & `benchmarks.test.ts`                        |
| `TM-227` | Formula injection in CSV benchmark exports                 |    P1    | Reuses `neutralizeCsvCell()` from dataset import/export engine                                                   | `benchmarks/engine.test.ts`                                               |
| `TM-228` | Fake server load-test claiming PG persistence              |    P1    | `POST /benchmarks/:id/runs` returns honest `503 BENCHMARK_RUNNER_UNAVAILABLE`                                    | `apps/api/src/__tests__/benchmarks.test.ts`                               |
