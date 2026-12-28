# Offline-First Architecture & Permanent Rules (`OFF-001`–`OFF-025`)

Authoritative local persistence governance for SyncLab. Load whenever modifying SQLite, OPFS, Web Workers, offline storage, device databases, local migrations, or synchronization queues.

Cross-references: [database-architecture.md](./database-architecture.md), [synchronization.md](./synchronization.md), [multi-tenancy.md](./multi-tenancy.md), [privacy.md](./privacy.md).

## Permanent Offline-First Rules

| Rule | Requirement |
| :--- | :--- |
| **OFF-001** | Local data operations must not require network availability. |
| **OFF-002** | Local (SQLite) and remote (PostgreSQL) persistence have distinct responsibilities. |
| **OFF-003** | Every device database has an explicit identity and resource scope. |
| **OFF-004** | Partition local persistence by `accountId`, `workspaceId`, `projectId`, and `deviceId`. |
| **OFF-005** | Never expose one account's local data to another account. |
| **OFF-006** | Critical related local writes must execute atomically in one transaction. |
| **OFF-007** | Database initialization must be idempotent. |
| **OFF-008** | Local migrations must be versioned and transactional where supported. |
| **OFF-009** | Detect browser persistence capabilities at runtime; never infer from user-agent strings. |
| **OFF-010** | Temporary (`memory`) storage must never be presented as durable storage. |
| **OFF-011** | Browser database operations run off the main UI thread in a dedicated Web Worker. |
| **OFF-012** | Worker requests have bounded pending queues, timeouts, and payload caps. |
| **OFF-013** | Database handles have explicit lifecycle ownership (`uninitialized` -> `ready` -> `closed`). |
| **OFF-014** | Coordinate concurrent multi-tab access via Web Locks API (never `localStorage` locks). |
| **OFF-015** | Unknown newer `schema_version` / `user_version` fails safely without modifying the DB. |
| **OFF-016** | Storage errors must never silently discard user data. |
| **OFF-017** | Detected corruption triggers controlled recovery (halt writes, preserve file, verify). |
| **OFF-018** | Never automatically delete a database to recover from an initialization failure. |
| **OFF-019** | Local data is never proof of current server authorization. |
| **OFF-020** | Never claim browser storage is encrypted at rest unless encryption is implemented and verified. |
| **OFF-021** | Storage diagnostics report real measurements (use `unavailable` when unsupported). |
| **OFF-022** | Document offline access and delayed membership-revocation limits honestly. |
| **OFF-023** | Every local persistence feature requires reopen/reload and recovery tests. |
| **OFF-024** | Never silently downgrade durable persistence (`opfs`) to temporary storage (`memory`). |
| **OFF-025** | Future local record mutations and outbox entries must share the same transaction boundary. |

## Offline Authorization & Shared-Device Reality

- A disconnected device retains previously downloaded data until it reconnects and revalidates authorization.
- Cached roles or permissions MUST NEVER authorize privileged cloud mutations.
- On account switch or sign-out, close prior database handles, settle/cancel pending worker requests, and clear in-memory caches immediately.
- Do not delete offline device files automatically on sign-out unless an explicit retention policy directs it (preventing silent loss of unsynchronized edits).
