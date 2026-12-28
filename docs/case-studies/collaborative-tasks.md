# Case Study: Collaborative Offline Tasks

- **Engine:** `mergeConcurrentTaskEdits()` (`packages/core/src/domains/collaboration.ts`) + `@synclab/react`
- **Runner:** `runTaskCollaborationScenario()`

## Problem

Two users editing the same task offline produce divergent copies. Blind overwrites discard one person's changes.

## Solution

- **Non-overlapping edits** (`priority: "high"` vs `completed: true`) merge cleanly via three-way diff.
- **Overlapping edits** (`title` changed on both replicas) emit an explicit conflict requiring authorized resolution.
- **Live React UI:** `<SyncProvider>` + `useCollection` + `useMutation` + `useSyncActions` handle reactive local updates.

## Limitations

Uses conservative field-level three-way merge; does not claim real-time collaborative character editing.
