# ADR-0070: Snapshot-Based Device Cloning & Secret-Free Templates

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 21 — Advanced Virtual Device Engine

## Context

Byte-for-byte copying of a virtual device's SQLite database duplicates its `deviceId`, `replicaId`, logical clock actor ID, pending outbox operations, and execution leases, causing silent causal corruption and double-applied mutations. Similarly, device templates risk leaking credentials or live checkpoints when serialized.

## Decision

1. `cloneDevice()` always allocates a fresh cryptographically random `deviceId`, `replicaId`, and `incarnationId` and **never** copies pending operations, receipts, or leases (`DEV-009`).
2. `validateDeviceTemplate()` rejects prototype keys and forbidden secret/identity fields (`token`, `accessToken`, `refreshToken`, `password`, `secret`, `apiKey`, `serviceRoleKey`, `deviceId`, `replicaId`, `incarnationId`, `operationId`, `checkpoint`, `filePath`, `dbPath`) (`DEV-033`, `DEV-034`).
3. `retireDevice()` assesses unsynchronized pending ops, unknown outcomes, and unresolved conflicts and refuses retirement without explicit acknowledgement (`DEV-025`, `DEV-026`).

## Consequences

- Cloned replicas start with clean independent causal histories and cannot collide with source devices.
- Reusable templates are safe to share within a workspace without leaking active credentials or database paths.
