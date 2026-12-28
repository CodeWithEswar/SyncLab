# Virtual Device, Replica Isolation & Lifecycle Audit Checklist

Use alongside [`virtual-device-architecture.md`](../references/virtual-device-architecture.md) (`DEV-001`–`DEV-036`).

## Identity & Storage Isolation

- [ ] Every device owns unique `deviceId`, `replicaId`, and `incarnationId` derived from secure randomness (`DEV-001`, `DEV-002`, `DEV-008`).
- [ ] Every device has an independent SQLite database, outbox, inbox, checkpoint, and clock (`DEV-003`–`DEV-007`).
- [ ] Storage paths use opaque IDs (never raw display names) to prevent path traversal.
- [ ] Cloning allocates fresh identities and never copies pending operations or receipts (`DEV-009`).

## Lifecycle, Isolation & Recovery

- [ ] Explicit state machine rejects illegal transitions (`DEV-010`).
- [ ] Pause preserves outbox; Stop preserves SQLite DB; Restart increments `executionGeneration` (`DEV-017`–`DEV-019`, `DEV-023`).
- [ ] Transport isolation gates outbound calls only for the target device and never fabricates 200 OK (`DEV-020`).
- [ ] Isolation during an in-flight request preserves uncertain outcome for receipt reconciliation (`DEV-021`, `DEV-022`).
- [ ] Retirement/deletion checks pending ops, unknown outcomes, and conflicts before proceeding (`DEV-025`, `DEV-026`).

## Security, Resource Bounds & UI

- [ ] Active runtime and registered device quotas enforced (`DEV-027`).
- [ ] Templates reject secrets, tokens, live IDs, checkpoints, and file paths (`DEV-033`, `DEV-034`).
- [ ] Server APIs enforce actor RBAC independently of device identity (`DEV-012`–`DEV-014`).
- [ ] Device Studio reuses `@synclab/ui` Graphite primitives, exposes accessible labels/tables, and keeps lab isolated (`DEV-030`, `DEV-031`).
