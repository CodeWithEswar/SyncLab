# Convergence Studio Refinement Report

## Overview

Audited and redesigned **Convergence Studio** (`apps/web/src/features/consistency/ConvergenceStudioPage.tsx`) following `DESIGN.md`, `UI-001`–`UI-031`, `THEME-001`–`THEME-014`, `SHAPE-001`–`SHAPE-014`, and Phase 20 consistency requirements (`CONS-001`, `CONS-002`, `CONS-004`, `CONS-018`, `CONS-019`, `CONS-024`, `CONS-025`, `CONS-032`, `CONS-033`, `CONS-035`, `CONS-036`).

## Stage A — Engine, API & Persistence Audit

| Layer                    | File / Source                                                             | Actual Runtime Status                                                                                                                                                                                                                                                         |
| :----------------------- | :------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hashing & Merkle trees   | `packages/algorithms/src/hashing/*`, `packages/algorithms/src/merkle/*`   | **Real & active.** Uses Web Crypto SHA-256, canonical envelopes, fixed key-hash prefix radix trees (`buildMerkleTree`), and bounded branch-skipping comparison (`compareMerkleTrees`).                                                                                        |
| Consistency engine       | `packages/core/src/consistency/{engine,invariants,planner,quiescence}.ts` | **Real & active.** Runs `verifyPair`, `buildMatrix`, `evaluateQuiescence`, 5 built-in invariants (`inv.non-negative-inventory`, etc.), and conservative `buildReconciliationPlan`.                                                                                            |
| CRDT demo                | `packages/algorithms/src/crdt/pn-counter.ts`                              | **Real & active.** Uses `PN_COUNTER_V1` demonstrating equal projected values with unequal internal replica maps (`CONS-004`).                                                                                                                                                 |
| Registered device bridge | `apps/web/src/features/devices/InventoryComparison.tsx`                   | **Real session data.** When two registered virtual devices are chosen in `SimulationReplicas`, compares their real in-session `mutStore` records using `buildMerkleTree` + `compareMerkleTrees`.                                                                              |
| PostgreSQL migration     | `supabase/migrations/20261228220000_phase20_consistency_engine.sql`       | Schema exists with 5 RLS-protected tables (`consistency_runs`, `consistency_manifests`, `consistency_findings`, `reconciliation_runs`, `reconciliation_actions`) using composite `(workspace_id, project_id)` FKs.                                                            |
| Fastify API              | `apps/api/src/modules/consistency/routes.ts`                              | 6 RBAC-guarded routes registered. `packages/postgres-adapter` does **not** yet implement a consistency repository: `GET /runs` returns `{ runs: [], storageStatus: 'not_enabled_live' }` and `POST /verify` / `POST /reconcile` return `503 CONSISTENCY_STORAGE_UNAVAILABLE`. |

**Honesty policy:** Because live PostgreSQL consistency storage is not yet enabled, Convergence Studio remains clearly labeled **`Laboratory mode`** and never fabricates cloud verification runs.

## Stage C — Summary of Changes

- **New [`MerkleTreeInspector.tsx`](../../apps/web/src/features/consistency/MerkleTreeInspector.tsx):** Interactive radix tree inspector rendering real `MerkleTree` nodes (`root` → `bucket/*` → leaf entries) alongside `compareMerkleTrees` outcomes. Matching branches start collapsed; mismatched branches highlight and expand automatically. Includes `CopyableValue` SHA-256 digests at every node and leaf.
- **Refined [`ConvergenceStudioPage.tsx`](../../apps/web/src/features/consistency/ConvergenceStudioPage.tsx):**
  - Replaced the permanent blue `Honest guarantee boundaries` banner with a compact `Laboratory mode` badge + **`(i)` `Popover`** preserving `CONS-001/002/032/035` guarantees and `storageStatus: 'not_enabled_live'` disclosure.
  - Built a unified toolbar combining `Comparison mode` `Select` (`h-9`), explicit **`Verify replicas`** primary button (recomputes real SHA-256 trees and updates verification run ID), and **`Actions ▾` `DropdownMenu`** (**Simulate divergent records**, **Simulate Replica C lag / Catch up**, **Simulate pending local op**, **Restore equivalent state**, **Export report (JSON)**).
  - Replaced raw-hash KPI cards with 4 operational KPI cards: **Verification**, **Divergent records**, **Matching branches**, and **Quiescence**.
  - Added dedicated side-by-side **Root comparison** cards with `DeviceArtwork` / `Icon`, shortened 12-char digest, `CopyableValue` full SHA-256 copy, and match/mismatch status badges.
  - Replaced 4 permanently visible numeric inputs with an **`ExpandableTable`** record comparison (`Record | Source | Target | Delta | Status | Edit`) paired with a contextual **Edit record** `Dialog` (supporting negative quantities to test `inv.non-negative-inventory`).
  - Added a collapsible **Guarantee breakdown & mode specification** section showing `ConvergenceGuaranteeBreakdown` and `COMPARISON_MODE_SPECS[mode]` included/excluded fields.
  - Upgraded **Replica Matrix**, **Divergence & Reconciliation** (with `SystemStateIllustration` empty state and structured reconciliation plan cards), and **Invariants & CRDT** (with `CodeBlock` JSON of `PN_COUNTER_V1` internal replica maps) using `ExpandableTable`, `min-w-[...]`, and `shrink-0 whitespace-nowrap` badges.
  - Preserved strict `h1 → h2 → h3` heading order for `axe-core`.
- **Polished [`InventoryComparison.tsx`](../../apps/web/src/features/devices/InventoryComparison.tsx):** Aligned card spacing, border radius, and typography with the upgraded `SimulationReplicas` toolbar.
- **Updated [`convergence-studio.test.tsx`](../../apps/web/src/__tests__/convergence-studio.test.tsx):** Updated interactions to drive `Actions ▾` menu items and assert `Roots match` / `Roots diverge`, `expected_lag`, `payload_mismatch`, `inv.non-negative-inventory`, `no (distinct internal metadata)`, and `axe-core` `0` violations.

## Documentation Impact Review (`APP-DOC-SYNC`)

No public documentation routes, APIs, or guarantees changed. `apps/web/src/features/docs/pages/ReplicaConvergencePage.tsx` describes the general convergence model and status values (all unchanged). No docs page edits required.

## Stage D — Verification Gates

| Check                                                                                          | Status | Details                                                                                                              |
| :--------------------------------------------------------------------------------------------- | :----- | :------------------------------------------------------------------------------------------------------------------- |
| Prettier (`prettier --check`)                                                                  | PASS   | `All matched files use Prettier code style!`                                                                         |
| TypeScript (`@synclab/web` `typecheck`)                                                        | PASS   | `tsc -p tsconfig.json --noEmit` exited `0`                                                                           |
| ESLint (`src/features/consistency`, `InventoryComparison.tsx`, `convergence-studio.test.tsx`) | PASS   | `0` errors, `1` pre-existing warning (`react-refresh/only-export-components` in `InventoryComparison.tsx:13`)        |
| Docs check (`pnpm check:docs`)                                                                 | PASS   | `340` markdown files, `372` internal links, `0` errors                                                               |
| Unit & `axe-core` (`convergence-studio.test.tsx`)                                              | PASS   | `1/1` passed (`10707ms`), `axe-core` `0` violations                                                                  |
| Algorithms & Core consistency tests                                                            | PASS   | `@synclab/algorithms` `6/6` passed; `@synclab/core` `4/4` passed                                                     |
| Production build (`@synclab/web` `build`)                                                      | PASS   | Built in `1m 3s` (`ConvergenceStudioPage-BEZrhVML.js` `62.93 kB`)                                                    |
