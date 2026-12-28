# Deterministic Time Machine Engine Architecture

Phase 28 introduces isolated experiment replay, verified snapshot indexing, non-monotonic divergence lookup, declarative breakpoints, and immutable experiment forking without introducing a competing synchronization engine or production event-sourcing rewrite.

## Module Ownership

- **`@synclab/core/src/replay/time-machine.ts`:** `formatVirtualTime`, `findNearestSnapshotIndex`, `createReplaySnapshot`, `verifySnapshotIntegrity`, `validateReplayCompatibility`, `reconstructStateAtSequence`, `findFirstDivergence`, `evaluateDeclarativeBreakpoint`, `forkExperiment`, `SIM_0028_MANIFEST`, and `SIM_0028_EVENTS`.
- **`apps/api/src/modules/replay/routes.ts`:** Authenticated, RBAC-guarded, 404-concealed endpoints (`/replay/experiments`, `/replay/verify`, `/replay/fork`).
- **`apps/web/src/features/time-machine/TimeMachinePage.tsx`:** Promoted `/time-machine` & `/w/:workspaceSlug/p/:projectSlug/time-machine` with persistent **Historical mode** banner, `SIM-0028` scrubber, playback controls, snapshot integrity badge, immutable fork creation, and accessible event table.
