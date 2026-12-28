# ADR-0058: Separation of Conflict Detection & Resolution

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 17 — Advanced Conflict Detection Engine

## Context

Conflating conflict detection with automatic merging hides data loss risks (e.g., two disjoint field edits violating a shared business rule, or combined inventory deductions exceeding stock).

## Decision

1. Keep `ConflictDetectionEngine` pure and side-effect-free (`CON-002`).
2. Return discriminated `DetectionResult` unions (`no-conflict`, `conflict`, `merge-candidate`, `insufficient-evidence`, `invalid-input`).
3. Mark non-overlapping concurrent edits strictly as `merge-candidate` with `requiresValidation: true` — never auto-merged (`CON-018`).
4. Defer LWW, FWW, field-level merge, three-way merge execution, and manual resolution to Phase 18.

## Consequences

- Zero silent overwrites; clean, mathematically honest contracts for Phase 18 resolution strategies.
