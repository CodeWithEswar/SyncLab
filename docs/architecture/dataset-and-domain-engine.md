# Dataset & Domain Transaction Engine Architecture

Phase 25 layers realistic business datasets and exact domain transaction engines on top of SyncLab's existing synchronization, storage, idempotency, CRDT, consistency, and chaos engines.

## Package Ownership

- **`@synclab/core/src/datasets/`:** `CollectionSchemaRegistry`, `validateCollectionSchema`, `validateRecordAgainstSchema`, `analyzeSchemaCompatibility`, `planSchemaMigration`, `generateSyntheticDataset`, `BulkOperationManager`, `parseCsvSafe`, `validateJsonImport`, `exportRecordsToCsv`, `createDatasetSnapshot`, `cloneDatasetWithRemappedIds`, `inspectDatasetResetSafety`, `queryDatasetRecords`, and `computeDatasetStatistics`.
- **`@synclab/core/src/domains/`:** `InventoryTransactionEngine`, `FinancialLedgerEngine`, `mergeConcurrentTaskEdits`, `detectNoteBodyConflict`, `detectContactDuplicateCandidates`, `DISTRIBUTED_COUNTER_ENGINES`, `DOMAIN_TEMPLATES_V1`, `DOMAIN_CHAOS_ACTIONS`, `DOMAIN_CHAOS_ASSERTIONS`, `evaluateInventoryInvariants`, and `evaluateLedgerInvariants`.
- **`@synclab/sqlite-adapter`:** Migration v19 (`0019-datasets-and-domain-ledger`) and `NodeSqliteDatasetStore`.
- **`supabase/migrations/20261228270000_phase25_datasets_and_domains.sql`:** Local-only PostgreSQL schema with composite tenant-safe FKs, `CHECK` constraints, and RLS.
- **`apps/api/src/modules/datasets/routes.ts`:** Authenticated, RBAC-guarded template, invariant, schema compatibility, CSV validation, dataset run/import metadata (`dataset_generation_runs`, `dataset_import_jobs`), atomic inventory movement execution (`inventory_movements` with transaction-scoped advisory locks and idempotent `operation_id`), and exact `BigInt` double-entry ledger endpoints (`ledger_accounts`, `journal_transactions`, `journal_entries`). Strictly enforces workspace membership AND project ownership (`404` on cross-project mismatch), and returns honest `503 DATASET_STORAGE_UNAVAILABLE` when `DATABASE_URL` / `postgresManager` is absent.
- **`apps/web/src/features/dataset-studio/DatasetStudioPage.tsx`:** Project-scoped studio (`/datasets?ws=<ws>&project=<proj>` and `/w/:workspaceSlug/p/:projectSlug/datasets`) uniting Templates (with `TemplateInspector`), Inventory Lab, Financial Ledger Studio, Synthetic/Import tools, and authoritative **History** (`SavedHistoryPanel`). Authenticated standalone `/datasets` renders the canonical `PageHeader` (border aligned flush with the sidebar) with **`ProjectScopeSelector`** (`SyncedWorkspaceAvatar` + `ProjectAvatar`), URL query sync, ref-counted **`useProjectRealtimeScope`**, and passes real cloud scope into `useSimulationReplicas(override)` (`DATA-033`).
  - **Honest persistence separation:** Default scenario runs and synthetic previews stay strictly isolated in browser memory (`Laboratory preview — not saved`). Opt-in **Commit to project** and **Import CSV** push records through canonical `POST /v1/sync/push` (bounded batches of 25 ops) so they appear directly in Data Foundation, Operation Inspector, and Change Log, then log metadata-only rows in `dataset_generation_runs` / `dataset_import_jobs`. Opt-in **Save to project** (Inventory) and **Post to project** (Ledger) execute idempotent atomic PostgreSQL transactions.
  - **Browser vs Node SQLite boundary:** `NodeSqliteAdapter` (`NodeSqliteMutationStore`, `NodeSqliteDatasetStore`, `NodeSqliteQueueStore`, `NodeSqlitePullStore`) executes full atomic WAL record+outbox transactions; browser `BrowserSqliteSession` (`opfs-sahpool`) currently exposes diagnostics/inspection/integrity worker actions and does not yet expose browser-worker record+outbox writes (zero fake `localStorage` fallback).

## Persistence Ownership Summary

| Data | PostgreSQL | Local SQLite | Notes |
| :--- | :--- | :--- | :--- |
| Collections, schemas, records | Authoritative (`public.collections`, `records`, `record_versions`) | `local_collections`, `local_records` (Node adapter) | Committed via `POST /v1/sync/push` |
| Generation runs & import jobs | Metadata only (`dataset_generation_runs`, `dataset_import_jobs`) | N/A | Never duplicates record payloads |
| Inventory movements | Authoritative (`inventory_movements`) | `local_inventory_movements` (Node adapter) | Advisory-locked non-negative checks + idempotency |
| Double-entry ledger | Authoritative (`ledger_accounts`, `journal_transactions`, `journal_entries`) | `local_journal_transactions`, `local_journal_entries` | Exact `BigInt` minor units, zero float math |
| Saved experiments | `simulation_sessions` / `simulation_checkpoints` | IndexedDB draft/local mode | Registered under `dataset-studio` in `SIMULATION_STUDIO_REGISTRY` |
| Previews & educational runs | Never persisted | Never persisted | Isolated React memory only |

## Guarantees & Explicit Non-Goals

- Exact `BigInt` minor-unit ledger balances (`INR`:2, `USD`:2, `JPY`:0, `KWD`:3).
- Immutable inventory movements and atomic transfers; zero silent overselling clamps.
- Laboratory simulation only — no banking, payments, real ERP guarantees, or arbitrary SQL execution (`DATA-032`, `DATA-033`).
