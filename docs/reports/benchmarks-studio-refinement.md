# Benchmarks Studio Refinement Report

## Overview

Audited and redesigned **Benchmarks Studio** (`apps/web/src/features/benchmarks/`) following `DESIGN.md`, `UI-001`–`UI-031`, `THEME-001`–`THEME-014`, `SHAPE-001`–`SHAPE-014`, and Phase 30 requirements (`BENCH-001`–`029`).

## Stage A — Engine, API & Persistence Audit

| Layer                  | File / Source                                   | Actual Runtime Status                                                                                                                                                                                                                                                                                                                                                                                                               |
| :--------------------- | :---------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Benchmark engine       | `packages/core/src/benchmarks/engine.ts`        | **Real & active.** Provides `simulateWorkloadCapacity`, `validateBenchmarkDefinition`, `generateSeededWorkload`, `simulateBoundedOpenLoop`, `runMicrobenchmark`, `computeDistributionSummary`, `compareBenchmarkRuns`, `ALGORITHM_ARENA_CATALOG` (6 real `@synclab/algorithms` exports), `executeArenaAlgorithm`, `BUILTIN_BENCHMARK_DEFINITIONS` (4 versioned suites), and formula-safe CSV export (`exportBenchmarkResultToCsv`). |
| Statistics primitives  | `packages/algorithms/src/statistics/metrics.ts` | **Real & active.** `WelfordAccumulator`, `FixedHistogram`, `mergeHistograms`, `estimateHistogramPercentile`.                                                                                                                                                                                                                                                                                                                        |
| Fastify API            | `apps/api/src/modules/benchmarks/routes.ts`     | 5 RBAC-guarded routes registered (`/benchmarks`, `/capacity`, `/validate`, `/benchmark-comparisons`, `/:id/runs`). `POST /:id/runs` returns `503 BENCHMARK_RUNNER_UNAVAILABLE` (`runnerStatus: 'not-configured'`).                                                                                                                                                                                                                  |
| PostgreSQL persistence | `supabase/migrations/`                          | No dedicated Phase 30 benchmark run/baseline tables exist yet. Browser-executed Arena runs persist locally in `localStorage` (`synclab.benchmarks.arena-history.v1`, capped at 30) and are labeled **`Browser`** — never presented as PostgreSQL results.                                                                                                                                                                           |

## Stage C — Summary of Changes

- **New [`capacity-model.ts`](../../apps/web/src/features/benchmarks/capacity-model.ts):** Explicit presets (`light`, `balanced`, `high_throughput`, `saturated`), strict input validation (empty, non-finite, negative, non-integer worker count, overflow bounds), derived metrics (`queueGrowthPerSec`, `spareCapacityPerSec`, `utilizationPct` capped at `100%`, `demandToCapacityRatio` labeled separately, `minWorkersToMatch`), and deterministic `Recharts` series builders (zero fake jitter, no fabricated drain endpoint when capacity is zero).
- **New [`CapacitySimulatorPanel.tsx`](../../apps/web/src/features/benchmarks/CapacitySimulatorPanel.tsx):**
  - Workload presets `Select` + Reset button.
  - 4 validated numeric inputs paired with `@synclab/ui` `Slider` controls.
  - Worker utilization `Progress` bar distinguishing `Spare capacity available`, `Full utilization`, `Demand exceeds capacity`, and `Processing unavailable`.
  - 4 primary KPI cards (**Processing capacity**, **Achieved throughput**, **Accumulated backlog**, **Queue drain time**).
  - Actionable recommendation `Alert` reporting exact minimum workers to match demand (`6` for `800 / 4×150`).
  - Two responsive `Recharts` visualizations: **Workload throughput** (`BarChart`) and **Queue backlog & drain** (`AreaChart` with workload completion `ReferenceLine`).
- **New [`AlgorithmArenaPanel.tsx`](../../apps/web/src/features/benchmarks/AlgorithmArenaPanel.tsx):**
  - Replaced raw `<select>` with `@synclab/ui` `Select`.
  - Multi-sample harness with configurable **Warm-up runs** (`0–10`) and **Measured samples** (`1–25`) inside a **Config** `Popover`, live `Progress` bar, and cooperative **Cancel** button.
  - Computes real `median`, `min`, `max`, `mean`, and throughput (`ops/s`) via `@synclab/core` `computeDistributionSummary`.
  - Interactive `Recharts` **Sample durations** `BarChart`, JSON export menu, `ExpandableTable` recent runs, and **Details** inspection `Dialog` using `CodeBlock`.
- **Refined [`BenchmarksPage.tsx`](../../apps/web/src/features/benchmarks/BenchmarksPage.tsx):**
  - Replaced the oversized permanent blue `Honest measurement boundary` banner with a compact mode indicator bar + **`(i)` `Popover`** disclosing all evidence boundaries and `503 BENCHMARK_RUNNER_UNAVAILABLE`.
  - Added 5-tab horizontal `scrollbar-none` navigation: **Capacity Simulator**, **Benchmark Suites**, **Algorithm Arena**, **History** (browser-session `localStorage` runs), and **Regression Policy**.
  - Upgraded **Benchmark Suites** with `ExpandableTable`, honest runner availability badges (`Browser Arena` vs `Not configured`), and **Open Arena** quick-launch.
  - Upgraded **Regression Policy** with 3 grouped metric cards (**Throughput**, **P95 latency**, **Peak heap**) displaying live percentage delta badges while preserving immediate correctness-violation precedence.
- **New [`capacity-model.test.ts`](../../apps/web/src/__tests__/capacity-model.test.ts):** Covers exact Phase 30 saturated example (`600` / `6,000` / `10.0s` / `6` workers), zero capacity (`drainTimeSec: null`), invalid inputs, and spare capacity.

## Documentation Impact Review (`APP-DOC-SYNC`)

No public documentation URLs, API contracts, or guarantee statements changed. Existing Phase 30 docs (`docs/phases/phase-30-benchmark-studio.md` and `docs/architecture/benchmark-platform.md`) remain accurate; remote runner remains honestly documented as `not-configured`.

## Stage D — Verification Gates

| Check                                         | Status | Details                                                              |
| :-------------------------------------------- | :----- | :------------------------------------------------------------------- |
| Prettier (`prettier --check`)                 | PASS   | `All matched files use Prettier code style!`                         |
| TypeScript (`@synclab/web` `typecheck`)       | PASS   | `tsc -p tsconfig.json --noEmit` exited `0`                           |
| ESLint (`src/features/benchmarks`, tests)     | PASS   | `0` errors, `0` warnings                                             |
| Docs check (`pnpm check:docs`)                | PASS   | `340` markdown files, `372` internal links, `0` errors               |
| Core benchmark tests (`@synclab/core`)        | PASS   | `engine.test.ts` `7/7` passed (`80ms`)                               |
| Capacity model tests (`capacity-model.test`)  | PASS   | `4/4` passed (`16ms`)                                                |
| Studio & `axe-core` tests (`benchmarks.test`) | PASS   | `1/1` passed (`3046ms`), `axe-core` `0` violations                   |
| Production build (`@synclab/web` `build`)     | PASS   | Built in `1m 23s` (`BenchmarksPage-eY3xbrVM.js` `87.25 kB`)          |
