# Cross-Feature Integration Report

## Verified End-to-End Connections

1. **Auth → Workspace → Project → Settings Dialog:**
   - `AuthProvider` (now HMR-singleton safe via dev-only `Symbol.for('synclab.auth.context.v1')`) feeds `WorkspaceQuery` → `ProjectQuery` → `ProjectDetailsShell` → lazy-loaded `ProjectSettingsDialog` (`useProjectSettingsDialog()`).
   - Opening Settings never unmounts the active studio, simulation, topology canvas, or benchmark state.
2. **Project / Device Mutations → Audit Events → Notifications → UI:**
   - Live DB triggers and `apps/api/src/modules/devices/routes.ts` persist into `public.workspace_audit_events`.
   - `private.dispatch_audit_notification()` fans out deduplicated rows (`unique (recipient_user_id, dedup_key)`) into `public.notifications` (Realtime enabled).
   - Server-side `?projectId=<uuid>` filtering now connects `workspace_audit_events` (backed by both new composite indexes) directly to `AuditActivitySection` + `AuditEventInspectorDialog`.
3. **Devices → Topology → Execution Console:**
   - `useDeviceRegistry()` drives Devices Studio, Topology React Flow nodes, and `ExecutionTerminalPanel` allowlisted commands (`13` typed ops, zero arbitrary shell).
4. **Core Engines → Benchmarks Studio (Algorithm Arena):**
   - `executeArenaAlgorithm()` executes real `@synclab/algorithms` implementations outside verification & input generation, with deterministic `seed`, SHA-256 `inputFingerprint`, auto-batching, and real per-algorithm assertions.
5. **Local SQLite Adapter → Dataset / Queue / Sync Contracts:**
   - Verified via `@synclab/sqlite-adapter` (`22/22` files, `34/34` tests) including `dataset-store.integration.test.ts` restart durability.

## Disconnected / Pending Integrations (Honest List)

1. **`public.project_settings` / `public.workspace_settings`:** Live RLS tables exist (`0` rows), no API routes yet.
2. **10 API routes return `storageStatus: 'not_enabled_live'`:** `conflicts`, `consistency`, `datasets` (2 routes), `experiments`, `network`, `operations`, `replay`, `simulations`, `topology`.
3. **Remote PG/k6 benchmark runners:** Honestly return `503 BENCHMARK_RUNNER_UNAVAILABLE`.
4. **Global Command Palette / Studio `Configure` links:** `useProjectSettingsDialog()` is exported and ready, not yet wired into individual studio toolbars.
