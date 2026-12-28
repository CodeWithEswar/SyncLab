# ADR-0086: Per-Conflict Atomic Bulk Resolution Planning

- **Status:** Accepted (Phase 26)
- **Date:** 2026-12-28

## Context

Allowing operators to blindly bulk-resolve conflicts risks bypassing authorization, hiding stale evidence, or colliding multiple resolutions against the same record.

## Decision

Evaluate every candidate independently inside `planBulkConflictResolution()` with explicit `per_conflict_atomic` execution semantics (`INS-022`). Block unauthorized items, protected domains (`financial-ledger`, `inventory`), incomplete evidence, stale revisions, and duplicate records within the same batch; flag conflicts requiring explicit field choices as `manual-review`.

## Consequences

Bulk previews expose exact eligible/blocked/manual-review counts without pretending unrelated commits are globally all-or-nothing.
