# Datasets Studio Refinement Report

## 1. Existing Implementation & Backend Audit

Audited `apps/web/src/features/dataset-studio/DatasetStudioPage.tsx`, `apps/web/src/features/devices/SimulationReplicas.tsx`, `@synclab/core/src/domains/*`, `@synclab/core/src/datasets/*`, and `apps/api/src/modules/datasets/routes.ts`.

### Key Findings (Honest Runtime Boundaries)

- **`@synclab/core` engines are complete and real:** `InventoryTransactionEngine` (immutable movement ledger, exact integer math, zero silent clamping, `reconcileProjections()`, duplicate `operationId` detection), `FinancialLedgerEngine` (exact `BigInt` minor units across `INR`/`USD`/`EUR`/`GBP`/`JPY`/`KWD`/`BHD`, compensating reversals, balanced trial balance), `generateSyntheticDataset()` (deterministic seeded PRNG + SHA-256 fingerprint), and RFC 4180 `parseCsvSafe()` / formula-injection-safe `exportRecordsToCsv()`.
- **Backend live persistence (`apps/api/src/modules/datasets/routes.ts`):**
  - `GET /v1/projects/:projectId/datasets/templates`, `GET /v1/projects/:projectId/invariants`, `POST /v1/projects/:projectId/schemas/compatibility`, and `POST /v1/projects/:projectId/imports/validate` are implemented and RBAC-guarded.
  - `POST /v1/projects/:projectId/transactions` intentionally returns `503 DATASET_STORAGE_UNAVAILABLE` (`storageStatus: 'not_enabled_live'`). Laboratory executions stay strictly isolated in browser simulation engines and never write into production PostgreSQL domain tables.
- **No database migrations required:** Existing Phase 25 laboratory boundaries remain intact and honest.

## 2. Changes Implemented

- **[`SimulationReplicas.tsx`](../../apps/web/src/features/devices/SimulationReplicas.tsx):** Upgraded the floating source/peer replica selectors into a compact, unified toolbar `Card` with framed `DeviceArtwork`, duplicate-replica exclusion, runtime/transport labels, a compact `Laboratory mode` / `Connected lab replicas` badge, and an `(i)` `Popover` replacing the oversized permanent amber notice (`DATA-033`). Also upgrades **Conflicts** and **Convergence**.
- **[`InventoryLabPanel.tsx`](../../apps/web/src/features/dataset-studio/InventoryLabPanel.tsx):** Scenario `Select` (`Concurrent valid sales`, `Concurrent overselling`, `Duplicate delivery replay`, `Atomic warehouse transfer`), primary **`Run scenario`** `Button`, processing-order `Popover`, quantity/SKU configuration `Dialog`, `Actions ▾` menu (`Run again`, `Configure scenario`, safe CSV export, `Reset scenario`), 4 KPI cards (`—` before run), replica comparison cards with `DeviceArtwork`, searchable/filterable `ExpandableTable` movement history with JSON `CodeBlock` inspector, live domain invariant checks, and CSS vertical execution timeline.
- **[`FinancialLedgerPanel.tsx`](../../apps/web/src/features/dataset-studio/FinancialLedgerPanel.tsx):** Same unified toolbar with scenario `Select` (`Transfer + lost-ack retry`, `Transfer + compensating reversal`, `Insufficient funds rejection`), currency `Select` (`CURRENCY_SCALES` exact `BigInt` minor units), primary **`Run scenario`** `Button`, `Actions ▾` menu, 4 KPI cards, `ExpandableTable` journal transaction history with JSON `CodeBlock` inspector, invariant checks, and execution timeline.
- **[`SyntheticImportPanel.tsx`](../../apps/web/src/features/dataset-studio/SyntheticImportPanel.tsx):** Compact toolbar (`Template domain`, `Seed`, `Record count` 1–50, `Edge cases` `Switch`, `Validate CSV import` dialog with multiline `Textarea`, safe RFC 4180 CSV download), 4 preview KPI cards, searchable + paginated `ExpandableTable` with record inspector `Dialog`, and `CodeBlock` formula-safe CSV preview (`DATA-023`).
- **[`DatasetStudioPage.tsx`](../../apps/web/src/features/dataset-studio/DatasetStudioPage.tsx):** Clean orchestrator preserving tab and simulation results across switches, with a searchable `Templates` catalog using Hugeicons and a preview `Dialog` (`Use template` → `Open in studio`).

## 3. Data Ownership Summary

| Data                                     | Authoritative Store                                               |
| :--------------------------------------- | :---------------------------------------------------------------- |
| Dataset templates & chaos assertions     | `@synclab/core` (`DOMAIN_TEMPLATES_V1`, `DOMAIN_CHAOS_*`)         |
| Device identities (source/peer)          | Shared `useDeviceRegistry()` (PostgreSQL cloud / local lab)       |
| Inventory movements & stock positions    | In-browser `InventoryTransactionEngine` (isolated lab)            |
| Journal entries & trial balances         | In-browser `FinancialLedgerEngine` (exact `BigInt`, isolated lab) |
| Synthetic datasets & CSV import check    | `@synclab/core` deterministic generator & RFC 4180 parser         |
| Live Phase 25 domain transaction storage | Not enabled live (`503 DATASET_STORAGE_UNAVAILABLE`)              |

## 4. Verification Gates

| Gate                                         | Status           | Result                               |
| :------------------------------------------- | :--------------- | :----------------------------------- |
| Prettier, `@synclab/web` `typecheck`, ESLint | `PASS`           | `0` errors across modified files     |
| `dataset-studio.test.tsx` (`axe-core`)       | `PASS`           | `1/1` passed (`axe-core` `0` violations)                              |
| `conflict-studio` + `convergence-studio`     | `PASS`           | `2/2` passed (`SimulationReplicas` shared toolbar)                    |
| `@synclab/core` domain & dataset tests       | `PASS`           | `14/14` passed (`datasets-domains` `9/9`, `real-world-scenarios` `5/5`) |
| `pnpm check:docs`                            | `PASS`           | `340` markdown files, `372` internal links, `0` errors                |
| `@synclab/web` Vite production build         | `PASS`           | Built in `44.43s` (`DatasetStudioPage`: `49.02 kB` / `12.51 kB` gzip) |
| Live PostgreSQL Phase 25 transactions        | `NOT APPLICABLE` | Honestly disabled (`503`) in runtime |
| GitHub push                                  | `SKIP`           | Kept local pending user confirmation |
