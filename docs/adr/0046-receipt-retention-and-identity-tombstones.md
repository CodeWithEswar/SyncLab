# ADR-0046: Receipt Retention, Compact Identity Tombstones & Dry-Run Maintenance

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 13 — Advanced Idempotency Engine

## Context

Deleting expired receipts without preserving identity evidence allows stale offline devices to re-execute previously applied mutations silently.

## Decision

1. Retain full `operation_receipts` for 90 days (configurable policy).
2. Before archival, require compact permanent rows in `public.operation_identity_tombstones` containing only `(workspace_id, project_id, operation_id, operation_fingerprint, fingerprint_version, outcome, original_committed_at)` — zero private payloads.
3. Replaying an operation matching an archived tombstone returns `recovery_required` instead of silently re-executing (`IDEM-021`).
4. Automated receipt deletion defaults to **disabled** (`autoCleanupEnabled: false`); maintenance executes in authorized dry-run mode until explicitly approved.

## Consequences

- Eliminates silent stale-operation re-execution after receipt expiry while bounding full-receipt storage growth.
