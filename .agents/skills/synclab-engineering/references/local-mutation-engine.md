# Local Mutation Engine & Atomic Outbox Rules (`MUT-001`–`MUT-027`)

Authoritative rules for offline record mutations, version history, tombstones, and transactional outbox creation.

Cross-references: [offline-first-architecture.md](./offline-first-architecture.md), [synchronization-protocol.md](./synchronization-protocol.md), [canonical-serialization.md](./canonical-serialization.md).

## Permanent Mutation Rules

| Rule | Requirement |
| :--- | :--- |
| **MUT-001** | All production record writes pass through `LocalMutationEngine`. |
| **MUT-002** | Local record changes, version history, and outbox operations commit in ONE atomic transaction. |
| **MUT-003** | Failed transactions leave zero partial record, history, or outbox writes. |
| **MUT-004** | Every logical mutation carries a stable `operationId`. |
| **MUT-005** | Retrying an uncertain mutation preserves its original `operationId`. |
| **MUT-006** | `localRevision` and authoritative `serverRevision` remain distinct. |
| **MUT-007** | Local writes never invent authoritative server revisions. |
| **MUT-008** | Every mutation validates against its collection schema subset (no executable JS). |
| **MUT-009** | Every mutation enforces `(accountId, workspaceId, projectId, deviceId)` scope. |
| **MUT-010** | Cached offline authorization never proves current server permission. |
| **MUT-011** | UI state is never the authoritative source of persisted records. |
| **MUT-012** | Emit committed success notifications only after transaction commit. |
| **MUT-013** | Optimistic UI state must be reversible. |
| **MUT-014** | Deletions persist tombstones (`deleted_at`) rather than silent hard deletes. |
| **MUT-015** | Pending outbox operations survive reloads and database reopens. |
| **MUT-016** | Stored canonical operation envelopes are immutable after creation. |
| **MUT-017** | Unknown transaction outcomes never downgrade to confirmed failure. |
| **MUT-018** | Never silently discard unsynchronized local changes. |
| **MUT-019** | Never silently compact operations in ways that alter semantics. |
| **MUT-020** | Client timestamps never determine authoritative ordering. |
| **MUT-021** | Local mutation execution does not require network connectivity. |
| **MUT-022** | Reactive subscribers receive notifications strictly for committed changes. |
| **MUT-023** | Enforce bounded payload, batch, and listener resource consumption. |
| **MUT-024** | Never hold DB transactions open across network requests. |
| **MUT-025** | Omit sensitive mutation payloads from default diagnostic logs. |
| **MUT-026** | Every mutation type requires atomicity, validation, isolation, and recovery tests. |
| **MUT-027** | Never display a locally committed record as cloud-synced without authoritative ack. |
