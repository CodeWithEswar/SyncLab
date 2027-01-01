# Algorithm Arena Measurement Integrity Audit

> Status: **Audit & hardening complete (local, uncommitted, not pushed to GitHub)**
> Scope: `packages/core/src/benchmarks/engine.ts`, `packages/algorithms/src/*`, `apps/web/src/features/benchmarks/AlgorithmArenaPanel.tsx`

## 1. Executive Verdict

**No fabricated timings, mock outputs, hardcoded Merkle roots, or artificial delays were found** in the Algorithm Arena or `@synclab/algorithms`. Every selectable algorithm already executed its real implementation under `performance.now()` with deterministic seeded input generation (`createSeededRng`) outside the timed bracket. The only `Math.random()` call in the benchmark files was `runId` generation in `AlgorithmArenaPanel.tsx` (replaced with `crypto.randomUUID()`).

However, the source-level audit uncovered **seven genuine measurement-integrity and UX defects** that have now been fixed:

| Defect Found                                 | Root Cause                                                                                 | Resolution                                                                                                                                                         |
| :------------------------------------------- | :----------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CRDT timing measured **2 merges** per sample | `merge(A, B)` and `merge(B, A)` both ran inside `nowMs()`                                  | Moved `merge(B, A)`, `merge(A, A)`, and `equals()` strictly outside the timed bracket                                                                              |
| Samples drifted across different inputs      | Runner passed `seed + w` / `seed + s` instead of constant `seed`                           | Reuses exact same `seed` across warm-up and every measured sample                                                                                                  |
| Fast ops hit `0.000 ms` browser timer floor  | No sub-resolution batching for `< 0.5 ms` calls                                            | Added untimed probe + bounded `executionsPerBatch` (`auto` or `1×`) with `batchDurationMs / executionsPerBatch`                                                    |
| Unlabeled throughput unit (`633/s`)          | Missing unit metadata and raw `1000 / meanMs`                                              | Added typed `throughputUnit` (`merges/s`, `diffs/s`, `builds/s`) and total-invocation formula                                                                      |
| Shallow correctness verification             | Merkle only checked `recordCount` + length; CRDTs omitted idempotence; Myers checked `> 0` | Added structured `assertions[]` (SHA-256 hex, manifest integrity, canonical order invariance, mutation sensitivity, commutativity, idempotence, exact edit counts) |
| Understated Merkle complexity label          | Displayed `O(N * D)` without leaf sort & hashing                                           | Corrected to `O(N·D + N log N)` with full breakdown in `(i)` Popover                                                                                               |
| Misleading chart/status semantics            | Timing bars used green (`var(--success)`); status used unconditional `Verified`            | Switched timing bars to functional blue (`var(--interactive-outline)`) + dashed median `ReferenceLine`; honest `Passed` / `Failed` / `Inconclusive` badges         |

## 2. Per-Algorithm Audit Table

| Algorithm ID        | Real Source Path                                  | Real Execution |       Timed Calls       | Throughput Unit | Correctness Assertions                                                                 |
| :------------------ | :------------------------------------------------ | :------------: | :---------------------: | :-------------: | :------------------------------------------------------------------------------------- |
| `g_counter_merge`   | `packages/algorithms/src/crdt/g-counter.ts`       |      Yes       |  `G_COUNTER_V1.merge`   |   `merges/s`    | Commutativity, idempotence, non-negative BigInt sum                                    |
| `pn_counter_merge`  | `packages/algorithms/src/crdt/pn-counter.ts`      |      Yes       |  `PN_COUNTER_V1.merge`  |   `merges/s`    | Commutativity, idempotence, `P - N` balance                                            |
| `or_set_merge`      | `packages/algorithms/src/crdt/or-set.ts`          |      Yes       |    `OR_SET_V1.merge`    |   `merges/s`    | Commutativity, idempotence, add-wins cardinality                                       |
| `structural_diff`   | `packages/algorithms/src/diff/structural-diff.ts` |      Yes       | `computeStructuralDiff` |    `diffs/s`    | Exact changed-key count, valid JSON paths, determinism                                 |
| `myers_line_diff`   | `packages/algorithms/src/diff/text-diff.ts`       |      Yes       |    `computeLineDiff`    |    `diffs/s`    | Exact `+`/`-` edit counts, truncation check, determinism                               |
| `merkle_tree_build` | `packages/algorithms/src/merkle/tree-builder.ts`  |      Yes       |    `buildMerkleTree`    |   `builds/s`    | Lowercase 64-hex SHA-256 root, manifest counts, order invariance, mutation sensitivity |

> SHA-256 confirmation: `packages/algorithms/src/hashing/domain-separation.ts` calls `globalThis.crypto.subtle.digest('SHA-256', bytes)` directly (no stubs or hardcoded hashes).

## 3. Live Execution Verification (`seed = 20263001`, Node 24)

### Merkle Radix Tree Build determinism sweep

|  `n`  | Same Input Fingerprint | Same SHA-256 Root | Root Prefix    |       Run A |       Run B | Assertions |  Status  |
| :---: | :--------------------: | :---------------: | :------------- | ----------: | ----------: | :--------: | :------: |
| `10`  |         `true`         |      `true`       | `38f37cde0505` |  `1.226 ms` |  `1.555 ms` |   `4/4`    | `passed` |
| `100` |         `true`         |      `true`       | `83a9b7d6d399` |  `7.603 ms` |  `6.412 ms` |   `4/4`    | `passed` |
| `250` |         `true`         |      `true`       | `41afc1aa9948` | `11.933 ms` | `15.107 ms` |   `4/4`    | `passed` |
| `500` |         `true`         |      `true`       | `5abe71bfc625` | `21.795 ms` | `26.877 ms` |   `4/4`    | `passed` |

### All 6 registered algorithms (batched where fast)

| Algorithm           | Unit       |  `n`  | Batch | Effective Duration |  Status  | Assertions |
| :------------------ | :--------- | :---: | :---: | -----------------: | :------: | :--------: |
| `g_counter_merge`   | `merges/s` | `100` | `10×` |        `0.0969 ms` | `passed` |   `3/3`    |
| `pn_counter_merge`  | `merges/s` | `100` | `10×` |        `0.1153 ms` | `passed` |   `3/3`    |
| `or_set_merge`      | `merges/s` | `100` | `10×` |        `0.1814 ms` | `passed` |   `3/3`    |
| `structural_diff`   | `diffs/s`  | `100` | `10×` |        `0.0841 ms` | `passed` |   `3/3`    |
| `myers_line_diff`   | `diffs/s`  | `100` | `10×` |        `0.0519 ms` | `passed` |   `3/3`    |
| `merkle_tree_build` | `builds/s` | `100` | `1×`  |        `6.0703 ms` | `passed` |   `4/4`    |

## 4. Timing Boundary, Statistics & Persistence Honesty

- **Timing boundary:** Input generation, SHA-256 input fingerprinting, record fingerprinting (for Merkle tree), warm-up runs, and correctness assertions all run strictly outside `nowMs()`.
- **Throughput formula:** `totalMeasuredInvocations / (totalBatchDurationMs / 1000)` paired with algorithm-specific units (`merges/s`, `diffs/s`, `builds/s`). Returns `null` when total duration is `0` (never `Infinity`).
- **Percentiles:** `p95` is reported only when `sampleCount >= 20`; otherwise displayed as `n < 20`.
- **Provenance & persistence:** Every run records `algorithmVersion`, `inputFingerprint`, `rootDigest` (for Merkle), `executionsPerBatch`, `measurementMethod`, `assertions[]`, `sourcePath`, and timestamped `timeline[]`. Browser Arena history lives strictly in browser `localStorage` (`synclab.benchmarks.arena-history.v1`) and is explicitly labeled as client-reported browser observations (not server-verified PostgreSQL load-test evidence).

## 5. Verification Gates

| Gate                                                      |  Status   | Result                                                                        |
| :-------------------------------------------------------- | :-------: | :---------------------------------------------------------------------------- |
| Prettier format check                                     |  `PASS`   | `PRETTIER_EXIT=0`                                                             |
| `@synclab/core` build & typecheck                         |  `PASS`   | `CORE_BUILD_EXIT=0`, `CORE_TC=0`                                              |
| `@synclab/core` unit tests (`engine.test.ts`)             |  `PASS`   | `7/7 passed` (`274ms`)                                                        |
| `@synclab/web` typecheck                                  |  `PASS`   | `WEB_TC=0`                                                                    |
| ESLint (`AlgorithmArenaPanel.tsx`, `benchmarks.test.tsx`) |  `PASS`   | `ESLINT_EXIT=0` (0 errors, 0 warnings)                                        |
| `@synclab/web` unit & `axe-core` tests                    |  `PASS`   | `3/3 files, 8/8 tests passed` (`axe-core` 0 violations)                       |
| `@synclab/web` production build                           |  `PASS`   | `built in 31.68s` (`BenchmarksPage-CSRNs3Hb.js` `94.26 kB \| gzip: 24.74 kB`) |
| Remote PG / k6 runners                                    | `BLOCKED` | Not configured (`503 BENCHMARK_RUNNER_UNAVAILABLE`)                           |

## 6. Remaining Known Limitations

1. Browser Arena runs on the browser main thread (bounded `maxSafeInputSize` prevents freezes; offloading heavy runs to a dedicated Web Worker is a future enhancement).
2. Project-snapshot input sources (loading live Data Foundation / Queue / Replica snapshots into the Arena) and server-side benchmark run persistence are not yet connected.
3. Browser `performance.now()` coarsening varies by browser; even with `auto` batching, very small `n` runs may legitimately yield `Inconclusive` if total batch duration stays `0`.
