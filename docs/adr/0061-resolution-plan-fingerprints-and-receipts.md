# ADR-0061: Resolution Plan Fingerprints & Idempotent Receipts

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 18 — Advanced Conflict Resolution Engine

## Context

Between preview and commit, another user may resolve the conflict, policy versions may change, or a network retry may replay a resolution whose response was lost.

## Decision

1. Bind every `ResolutionPlan` to a canonical `planFingerprint` covering `conflictId`, `evidenceVersion`, `strategyId@version`, `policyVersion`, `expectedAuthoritativeRevision`, `proposedDeleted`, and sorted payload (`RES-011`, `RES-012`).
2. Require a stable `resolutionRequestId` enforced with a `UNIQUE` index in SQLite v12 and PostgreSQL Phase 18 (`RES-013`, `RES-014`).
3. Replaying the same `resolutionRequestId` + matching fingerprint returns the stored resolution receipt; reusing it with a mismatched fingerprint is rejected (`IDEMPOTENCY_FINGERPRINT_MISMATCH`).
4. Second concurrent users resolving an already-resolved conflict receive `ALREADY_RESOLVED`.

## Consequences

- Zero duplicate resolution mutations, safe lost-response recovery, and tamper-evident plan execution.
