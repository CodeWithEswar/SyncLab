# ADR-0057: Deterministic Conflict Deduplication & Lifecycle Guards

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 17 — Advanced Conflict Detection Engine

## Context

Retries, lost acknowledgements, and concurrent observations must not spawn duplicate logical conflict cases, nor should Phase 17 allow marking a conflict `resolved` before a resolution strategy exists.

## Decision

1. Build deterministic deduplication fingerprints (`conflict-v1:ws:prj:rec:class:rev:ops`) independent of volatile timestamps (`CON-011`).
2. Canonicalize unordered operation IDs for symmetric cases (`overlapping_field_changes`), while preserving directional order for asymmetric cases (`concurrent_update_delete`, `concurrent_delete_update`).
3. Enforce DB uniqueness (`UNIQUE` on `conflict_fingerprint`) in both SQLite v11 and PostgreSQL Phase 17 migrations; duplicate detections append an immutable observation row and increment `observation_count`.
4. Reject transitions to `resolved` inside `canTransitionConflictLifecycle()` unless `hasVerifiedResolution === true` (reserved for Phase 18).

## Consequences

- Single logical conflict case per distinct conflict event; zero premature resolution.
