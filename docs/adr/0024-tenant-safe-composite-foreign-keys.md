# ADR-0024: Tenant-Safe Composite Foreign Keys

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 06 — PostgreSQL Database Architecture & Storage Foundation

## Context

Single-column foreign keys (e.g., `collections.project_id REFERENCES projects(id)`) allow application bugs or privileged scripts to insert a row carrying `workspace_id = A` paired with `project_id` belonging to `workspace_id = B`, silently corrupting multi-tenant boundaries.

## Decision

Add composite unique constraints on parent tables (`UNIQUE (workspace_id, id)` on `projects`, `UNIQUE (workspace_id, project_id, id)` on `devices`, `collections`, `failure_scenarios`, `simulation_runs`, and `UNIQUE (workspace_id, project_id, collection_id, id)` on `records`).

Every child table enforces the matching composite foreign key (`FOREIGN KEY (workspace_id, project_id) REFERENCES public.projects (workspace_id, id)`). Synchronization history tables (`record_versions`, `change_log`, `sync_operations`, `sync_conflicts`) use `ON DELETE RESTRICT` against `collections`/`records` to prevent accidental cascading history loss.

## Consequences

- **Positive:** Cross-tenant relational mismatches become structurally impossible in PostgreSQL, independent of API validation.
- **Negative:** Slightly wider composite indexes and mandatory inclusion of `workspace_id` / `project_id` on child tables.
