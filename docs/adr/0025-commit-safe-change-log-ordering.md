# ADR-0025: Commit-Safe Change-Log Ordering Strategy

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 06 — PostgreSQL Database Architecture & Storage Foundation

## Context

PostgreSQL `SERIAL` / `nextval()` sequences do **not** guarantee commit order. If Transaction 1 allocates sequence `10` and Transaction 2 allocates `11` and commits first, an incremental pull client observing `sequence > 0` receives `11`, advances its checkpoint to `11`, and permanently skips sequence `10` when Transaction 1 commits later. Wall-clock timestamps suffer the same skew and non-uniqueness failure modes.

## Decision

Allocate project-scoped `change_log.sequence` values exclusively via the locked allocator table `public.project_change_cursors` and private function `private.next_project_change_sequence(p_workspace_id, p_project_id)`.

- The row update acquires an exclusive `FOR UPDATE` lock on `(workspace_id, project_id)` held until `COMMIT` or `ROLLBACK`.
- A second concurrent writer in the same project blocks until the first commits or aborts, guaranteeing allocated sequences appear strictly in commit order.
- Clients receive opaque scoped cursors (`workspaceId:projectId:sequence`) using decimal strings to avoid JavaScript `Number.MAX_SAFE_INTEGER` precision loss.
- `@synclab/postgres-adapter` throws if `nextProjectChangeSequence()` is invoked outside an active `withTransaction()` scope.

## Consequences

- **Positive:** Eliminates silent pull skips caused by late-committing transactions while keeping concurrency independent across separate projects.
- **Negative:** Write throughput within a single project serializes at commit time; contention must be measured under real workloads before scaling to sharded streams.
