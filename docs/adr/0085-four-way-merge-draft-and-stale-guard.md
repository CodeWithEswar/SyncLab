# ADR-0085: Four-Way Merge Drafts & Optimistic Stale-Preview Guard

- **Status:** Accepted (Phase 26)
- **Date:** 2026-12-28

## Context

Users resolving conflicts need transient draft editing with undo/redo while preventing accidental overwrites of concurrent authoritative revisions committed after preview creation.

## Decision

1. Isolate merge draft state inside `ResolutionDraftController` with bounded undo/redo history (`maxHistory = 50`). Undoing a draft never reverses committed resolutions (`INS-011`).
2. Guard resolution submission via `validatePreviewPreconditions()` comparing `expectedAuthoritativeRevision` against the live authoritative revision. Mismatches return `status: 'stale'` while preserving the user's draft (`INS-014`, `INS-015`).
3. Block generic overwrites on `financial-ledger` and `inventory` domains (`INS-024`, `INS-025`).

## Consequences

Concurrent revisions (e.g. `v12 → v13`) never suffer silent lost updates during manual merge workflows.
