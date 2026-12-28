# ADR-0039: Compatible Sequential Offline Dependency Binding

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 11 — Real Push Synchronization Engine

## Context

Offline mutation chains (`OP-001` create → `OP-002` update → `OP-003` delete) are authored before server revisions exist. Modifying `OperationEnvelopeV1` directly would invalidate Phase 08 SHA-256 fingerprints.

## Decision

1. Add optional `operationDependencies: Record<OperationId, OperationId>` on `PushRequestV1` (`operationDependencies[opId] = predecessorOpId`).
2. Keep `OperationEnvelopeV1` and its SHA-256 fingerprint input unchanged.
3. Server verifies the predecessor receipt exists with outcome `applied` and matching `(collection_id, record_id)`, returning `dependency_blocked` otherwise.
4. When a dependent operation arrives without an explicit `baseRevision`, the predecessor's `resulting_revision` supplies the expected revision while still rejecting concurrent edits from other devices as `conflict`.

## Consequences

- 100% backward compatibility with Phase 08 envelopes and fingerprints.
- Cross-record dependency spoofing is rejected cleanly (`DEPENDENCY_SCOPE_MISMATCH`).
