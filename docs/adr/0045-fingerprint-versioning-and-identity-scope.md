# ADR-0045: Versioned Operation Fingerprints & Identity Scope

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 13 — Advanced Idempotency Engine

## Context

Changing canonical serialization or hash formatting without versioning invalidates historical receipts and unsynchronized queued operations.

## Decision

1. Tag every operation fingerprint with explicit version `'jcs-sha256-v1'` (RFC 8785-style canonical JSON + Web Crypto SHA-256) reusing `@synclab/protocol`.
2. Scope uniqueness strictly to `(workspace_id, project_id, operation_id)` at the PostgreSQL constraint boundary.
3. Recompute fingerprints independently on the server; reject unsupported versions or mismatches (`OPERATION_ID_REUSED`) without modifying original receipts.

## Consequences

- Cross-runtime determinism across browser, worker, Node, and server.
- Future fingerprint evolutions can coexist cleanly with `'jcs-sha256-v1'` historical rows.
