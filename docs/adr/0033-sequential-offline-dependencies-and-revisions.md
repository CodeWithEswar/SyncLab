# ADR-0033: Sequential Offline Dependencies & Distinct Revisions

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 09 — Atomic Local Mutation Engine

## Context

When a device stays offline and edits the same record multiple times (`create -> update -> update -> delete`), conflating local edit counts with authoritative server revisions corrupts conflict detection on reconnection.

## Decision

- Maintain `localRevision` (starts at `1`, increments per committed local edit) strictly separate from `serverRevision` (`0` until server confirms).
- Build protocol v1 envelopes with `baseRevision = null` on `create`, and last known authoritative `serverRevision` (`"0"` if still unsynced) on `update`/`delete`.
- Link sequential offline mutations targeting the same record via `predecessorOperationId = current.lastOperationId` inside `local_outbox`.
- Persist the full canonical envelope at mutation time so future synchronization never reconstructs old operations from newer record state.

## Consequences

- **Positive:** Preserves exact offline causal chain per record for Phase 10–18 queue scheduling and conflict detection.
- **Negative:** Full snapshots in `local_record_versions` and `local_outbox` increase local storage proportionally to payload sizes.
