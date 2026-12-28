# Dataset & Domain Transaction Engine Architecture

Phase 25 layers realistic business datasets and exact domain transaction engines on top of SyncLab's existing synchronization, storage, idempotency, CRDT, consistency, and chaos engines.

## Package Ownership

- **`@synclab/core/src/datasets/`:** `CollectionSchemaRegistry`, `validateCollectionSchema`, `validateRecordAgainstSchema`, `analyzeSchemaCompatibility`, `planSchemaMigration`, `generateSyntheticDataset`, `BulkOperationManager`, `parseCsvSafe`, `validateJsonImport`, `exportRecordsToCsv`, `createDatasetSnapshot`, `cloneDatasetWithRemappedIds`, `inspectDatasetResetSafety`, `queryDatasetRecords`, and `computeDatasetStatistics`.
- **`@synclab/core/src/domains/`:** `InventoryTransactionEngine`, `FinancialLedgerEngine`, `mergeConcurrentTaskEdits`, `detectNoteBodyConflict`, `detectContactDuplicateCandidates`, `DISTRIBUTED_COUNTER_ENGINES`, `DOMAIN_TEMPLATES_V1`, `DOMAIN_CHAOS_ACTIONS`, `DOMAIN_CHAOS_ASSERTIONS`, `evaluateInventoryInvariants`, and `evaluateLedgerInvariants`.
- **`@synclab/sqlite-adapter`:** Migration v19 (`0019-datasets-and-domain-ledger`) and `NodeSqliteDatasetStore`.
- **`supabase/migrations/20261228270000_phase25_datasets_and_domains.sql`:** Local-only PostgreSQL schema with composite tenant-safe FKs, `CHECK` constraints, and RLS.
- **`apps/api/src/modules/datasets/routes.ts`:** Authenticated, RBAC-guarded template, invariant, schema compatibility, CSV validation, and transaction endpoints (returning honest `503` where live PG persistence is not enabled).
- **`apps/web/src/features/dataset-studio/DatasetStudioPage.tsx`:** Accessible Graphite studio uniting templates, Inventory Lab, Financial Ledger Studio, and Synthetic/Import tools.

## Guarantees & Explicit Non-Goals

- Exact `BigInt` minor-unit ledger balances (`INR`:2, `USD`:2, `JPY`:0, `KWD`:3).
- Immutable inventory movements and atomic transfers; zero silent overselling clamps.
- Laboratory simulation only — no banking, payments, real ERP guarantees, or arbitrary SQL execution (`DATA-032`, `DATA-033`).
