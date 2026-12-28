# Conflict Inspector & Visual Merge Studio Architecture

Phase 26 extends SyncLab's existing Phase 17 conflict detector and Phase 18 resolution engine — **zero competing registries or resolution engines** are introduced.

## Module Ownership

- **`@synclab/algorithms/src/diff/text-diff.ts`:** Bounded Myers shortest-edit-script line diff (`computeLineDiff`, `reconstructTargetText`).
- **`@synclab/core/src/conflicts/inspector.ts`:** `EvidenceSnapshot`, `buildConflictComparison`, `ResolutionDraftController` (bounded undo/redo), `validatePreviewPreconditions` (stale-preview guard), `classifyDependencyImpact` (reusing `analyzeConflictDependencies`), `planBulkConflictResolution`, and `CF_0082_DEMO`.
- **`apps/api/src/modules/conflicts/routes.ts`:** Authenticated, RBAC-guarded, 404-concealed endpoints (`/conflicts`, `/conflicts/compare`, `/conflicts/bulk/preview`, honest `503` on `/conflicts/bulk/execute`).
- **`apps/web/src/features/conflicts/VisualMergePanel.tsx`:** Integrated **Visual Merge Studio** tab inside `ConflictStudioPage.tsx` with Conflict **CF-0082**, undo/redo, concurrent `v13` stale-preview simulator, Myers line diff, accessible dependency impact table (`INS-029`), and bulk resolution planner.
