# Operation Inspector & Queue Intelligence Architecture

Phase 27 provides read-only inspection projections over SyncLab's existing queues, retries, receipts, recovery journals, and traces — **zero competing queues, retry schedulers, or sync engines**.

## Module Ownership

- **`@synclab/core/src/operations/inspector.ts`:** `OperationStateDimensions`, `redactDiagnosticHeaders`, `redactDiagnosticPayload`, `projectOperationTrace`, `planDeadLetterRecovery`, `BoundedDiagnosticRingBuffer`, `OP_8F21_INITIAL_STATE`, `advanceOp8f21Demo`.
- **`@synclab/api/src/modules/operations/routes.ts`:** Authenticated, RBAC-guarded, 404-concealed endpoints (`/operations`, `/diagnostics/redact`, `/recovery-plan`, honest `503` on `/recover`).
- **`apps/web/src/features/operation-studio/OperationStudioPage.tsx`:** Promoted `/operations` & `/w/:workspaceSlug/p/:projectSlug/operations` with interactive **`op_8f21` Lost-Acknowledgement Lifecycle Demo**, allowlist-sanitized request/payload viewer, Dead Letter Recovery Planner, and Trace Explorer.
