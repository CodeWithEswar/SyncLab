# Benchmark Correctness, Methodology, Statistics & Security Audit Checklist

Use when auditing Phase 30 or any subsequent change to benchmark execution, workload generation, Algorithm Arena, regression policies, or benchmark reporting.

## Methodology & Reproducibility

- [ ] Every published number originates from actual execution (`BENCH-001`).
- [ ] Measurement boundaries (`local_mutation`, `queue_wait`, `service`, `end_to_end`, `recovery`) are declared (`BENCH-002`).
- [ ] Warm-up iterations are strictly excluded from measured trials (`BENCH-004`).
- [ ] Definitions are versioned with immutable executable revisions (`BENCH-005`).
- [ ] Seeds, dataset fingerprints, runtime versions, and cache conditions are recorded (`BENCH-006`, `BENCH-025`).
- [ ] Virtual time is never reported as real execution speed (`BENCH-007`).
- [ ] Offered load, admitted load, and achieved throughput are reported distinctly (`BENCH-008`, `BENCH-026`).
- [ ] Failed and unknown operations remain accounted for (`BENCH-009`).

## Statistics & Regression

- [ ] Percentiles are computed from merged compatible histograms — never averaged (`BENCH-010`).
- [ ] Missing metrics stay `null` / `insufficient_data`, never `0` (`BENCH-011`).
- [ ] Incompatible environments/modes are rejected as `incompatible` (`BENCH-012`).
- [ ] Sample counts and between-trial variability (mean, std dev, CV, IQR, MAD) are visible (`BENCH-017`, `BENCH-019`).
- [ ] Zero denominators are handled cleanly without `NaN` or `Infinity` leaks.
- [ ] Regression verdicts honor documented policy thresholds (`BENCH-020`).
- [ ] Correctness violations immediately invalidate performance acceptance (`BENCH-003`, `BENCH-027`).

## Isolation, Security & Lifecycle

- [ ] Zero arbitrary user JS execution (`eval`, `new Function`, dynamic `import`) (`BENCH-016`).
- [ ] Zero unrestricted external target URLs / SSRF (`BENCH-022`).
- [ ] Auth, RBAC (`benchmark:*`), and 404 concealment enforced on API routes (`BENCH-021`).
- [ ] Resource budgets enforced before and during execution (`BENCH-014`, `BENCH-029`).
- [ ] Cancellation stops admitting new work while preserving committed state (`BENCH-015`).
- [ ] Cleanup affects only run-owned resources (`BENCH-023`).
- [ ] Historical benchmark results remain immutable (`BENCH-028`).
- [ ] Harness overhead is measured and documented (`BENCH-024`).
- [ ] Unresolved P0/P1 findings count = 0 (`BENCH-030`).
