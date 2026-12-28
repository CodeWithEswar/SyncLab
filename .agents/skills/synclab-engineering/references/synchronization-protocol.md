# Synchronization Protocol Governance (`PRO-001`–`PRO-026`)

Authoritative communication-contract rules for `@synclab/protocol`, the Fastify protocol gateway, client transports, and future SDKs.

Cross-references: [synchronization.md](./synchronization.md), [database-architecture.md](./database-architecture.md), [offline-first-architecture.md](./offline-first-architecture.md).

## Permanent Protocol Rules

| Rule | Requirement |
| :--- | :--- |
| **PRO-001** | Every synchronization message carries an explicit `protocolVersion`. |
| **PRO-002** | Every logical mutation carries a stable `operationId`. |
| **PRO-003** | Retrying the same logical mutation MUST preserve its `operationId`. |
| **PRO-004** | Validate protocol messages at every untrusted boundary. |
| **PRO-005** | TypeScript types never substitute for runtime validation. |
| **PRO-006** | Client-supplied identity/ownership fields are never authorization evidence. |
| **PRO-007** | Unknown protocol versions must fail safely (`PROTOCOL_VERSION_UNSUPPORTED`). |
| **PRO-008** | Treat network delivery as duplicated, delayed, lost, or reordered. |
| **PRO-009** | Never claim exactly-once network delivery. |
| **PRO-010** | Transport success (HTTP 2xx) is not proof of database commit. |
| **PRO-011** | Acknowledgements reflect the authoritative processing outcome only. |
| **PRO-012** | Client timestamps never determine authoritative mutation ordering. |
| **PRO-013** | Every batch bounds operation count and UTF-8 encoded payload bytes. |
| **PRO-014** | Represent partial batch outcomes explicitly per `operationId`. |
| **PRO-015** | Unknown operation outcomes must never be treated as confirmed failures. |
| **PRO-016** | Operation fingerprints use deterministic canonical serialization. |
| **PRO-017** | Cursor advancement must never skip unapplied changes. |
| **PRO-018** | Checkpoint acks represent durably committed client progress only. |
| **PRO-019** | Protocol errors expose stable machine-readable codes. |
| **PRO-020** | `@synclab/protocol` remains independent of React, Fastify, Supabase, and SQLite. |
| **PRO-021** | Breaking changes require explicit version bump & compatibility strategy. |
| **PRO-022** | Untrusted protocol payloads never execute code. |
| **PRO-023** | Never log full sensitive protocol payloads by default. |
| **PRO-024** | Schema validation success ≠ authorization or execution success. |
| **PRO-025** | Every contract requires automated validation, compatibility, and property tests. |
| **PRO-026** | No protocol endpoint or UI may report execution results that did not occur. |

## Distinct Version Axes

Never conflate:
1. `PROTOCOL_VERSION` (wire contract — currently `1`)
2. SDK version
3. Application version
4. Database migration version
5. Collection schema version
6. Record revision (decimal bigint string)
