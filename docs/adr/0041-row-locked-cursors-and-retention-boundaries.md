# ADR-0041: Row-Locked Commit-Ordered Cursors & Retention Boundaries

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 12 — Incremental Pull & Bidirectional Synchronization

## Context

If PostgreSQL sequences are allocated with `nextval()`, Transaction B can allocate a higher sequence and commit before Transaction A, causing pull clients to permanently skip Transaction A.

## Decision

1. Allocate per-project sequences exclusively via `private.next_project_change_sequence()`, which locks the `(workspace_id, project_id)` row in `public.project_change_cursors` until COMMIT/ROLLBACK.
2. Enforce tenant-scoped cursor format `workspaceId:projectId:sequence` parsed strictly via `BigInt`.
3. Track `min_retained_sequence` on `public.project_change_cursors`; return HTTP `410` with `sync.resync.required` (`CURSOR_EXPIRED`) when a cursor falls behind retained history, and `409` (`CHECKPOINT_INVALID`) on cross-tenant or future cursors.
4. Use `LIMIT + 1` cursor queries — never `OFFSET` pagination.

## Consequences

- Zero commit-order cursor skipping under concurrent writers per project.
- Write throughput per project serializes briefly on the cursor row during commit; sharding by stream/partition is documented as a future scaling ADR if needed.
