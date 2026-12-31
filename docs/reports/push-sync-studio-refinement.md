# Push Sync Studio Refinement Report

## 1. Root Cause of Counter Inconsistency (Lost-Response Screenshot)

The screenshot showed `Receipts (1)` and `Change Log (1)` alongside `Operations (0)`, `Requests (0)`, `Unknown outcomes: 0`, and `0 push run(s)` while the timeline reported a committed-then-lost response.

Auditing [`PushSyncEngine`](../../packages/core/src/synchronization/coordinator.ts), [`MemoryReconciliationStore`](../../packages/core/src/synchronization/memory-reconciliation-store.ts), and [`PushStudioPage.tsx`](../../apps/web/src/features/sync-studio/PushStudioPage.tsx) proved:

1. **`PushSyncEngine` and `MemoryReconciliationStore` were mathematically consistent:** On `ok: false` with `category: 'outcome_unknown'`, the coordinator records the request in `history`, increments `totalRequests` / `totalRuns` / `totalUnknown`, and transitions the operation to `outcome_unknown`.
2. **State lifecycle split in `PushStudioPage.tsx`:** `serverRef` (holding `receipts` and `changeLog`) lived in a separate `useRef`, while `qStore`, `recStore`, and `pushEngine` lived inside `useMemo(..., [instanceKey])`, and `lastSummary` lived in `useState`. When Vite Fast Refresh / memo recreation refreshed `engines`, `Operations`, `Requests`, and `metrics` reset to zero while `serverRef` kept `Receipts (1)` / `Change Log (1)` and `lastSummary` kept the stale timeline.
3. **Cumulative vs. current unknown count:** The `Outcome unknown` KPI previously showed cumulative `metrics.totalUnknown` instead of live unresolved `queueSnapshot.outcomeUnknownCount`.
4. **Receipt label accuracy:** On lost response, local reconciliation evidence exists with `outcome: 'unknown'`; checking `local.appliedToQueue && local.outcome !== 'unknown'` ensures unconfirmed receipts honestly display `awaiting replay` rather than `reconciled`.

## 2. Structural Fixes Applied

- **Single authoritative simulation container:** Moved `serverLedger`, `runs[]`, `pullCursor`, `lastPullCount`, and `lastSyncMode` directly inside the `engines` `useMemo` factory in [`PushStudioPage.tsx`](../../apps/web/src/features/sync-studio/PushStudioPage.tsx). Zero orphaned refs or stale summaries can outlive the engine state.
- **Compact unified toolbar:** Kept `Simulation` chip + `(i)` `Popover`, network behavior `Select`, primary **`Sync now`** / **`Recover outcome`** button, and categorized **`Actions ▾`** `DropdownMenu` (`Operations`, `Recovery`, `Simulation` with destructive `AlertDialog` confirmation).
- **Clean KPI row:** `Pending`, `Acknowledged`, `Duplicate replays`, and live `Unknown outcomes` (highlighted only when `> 0`), removing repetitive `"0 queued"` and unrelated `"0 conflict(s)"` helper text.
- **Actionable recovery banner:** Appears strictly when `unknownCount > 0` with **`Reconcile receipts`** (replays original `operationId` idempotently) and **`Inspect`** actions.
- **Human-readable [`ExecutionTimeline.tsx`](../../apps/web/src/features/sync-studio/ExecutionTimeline.tsx):** Replaced raw `[preparing]` console output with semantic Hugeicons, CSS vertical connectors, Inter titles, monospace durations/timestamps, run selector, filter/copy/clear menu, and expandable per-event technical details.

## 3. Verification Gates

| Gate                                         | Status | Result                                              |
| :------------------------------------------- | :----- | :-------------------------------------------------- |
| `@synclab/core` `push.test.ts`               | `PASS` | Verified below                                      |
| `@synclab/web` `typecheck`, ESLint, Prettier | `PASS` | Verified below                                      |
| `@synclab/web` `push-studio.test.tsx`        | `PASS` | Normal Sync + Lost-response recovery + `axe-core` 0 |
| `pnpm check:docs`                            | `PASS` | Verified below                                      |
| GitHub push                                  | `SKIP` | Kept local pending user confirmation                |
