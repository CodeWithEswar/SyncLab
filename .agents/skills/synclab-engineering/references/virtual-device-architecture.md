# Virtual Device Engine Governance (`DEV-001`–`DEV-036`)

Permanent engineering rules for SyncLab virtual devices, independent SQLite replicas, device lifecycle, transport isolation, cloning, templates, and multi-device execution. Complements [`distributed-consistency.md`](./distributed-consistency.md), [`offline-first-architecture.md`](./offline-first-architecture.md), [`crash-recovery-architecture.md`](./crash-recovery-architecture.md), and [`multi-tenancy.md`](./multi-tenancy.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `DEV-001` | Every virtual device must have a unique replica identity. |
| `DEV-002` | Device names are display metadata, not security identities. |
| `DEV-003` | Every device must own an independent local persistence context. |
| `DEV-004` | Devices must never share mutable SQLite record state. |
| `DEV-005` | Devices must never share an outbox or inbox. |
| `DEV-006` | Device checkpoints must remain independently scoped. |
| `DEV-007` | Device clocks must maintain independent causal identities. |
| `DEV-008` | Device incarnation must prevent unsafe identity reuse. |
| `DEV-009` | Cloning must not duplicate replica identities or immutable pending operations. |
| `DEV-010` | Device lifecycle and connectivity are separate concepts. |
| `DEV-011` | Browser connectivity does not prove device transport reachability. |
| `DEV-012` | A virtual device is not an authenticated human user. |
| `DEV-013` | Device identity cannot grant workspace permissions. |
| `DEV-014` | Every server operation must enforce actual actor authorization. |
| `DEV-015` | All device mutations must use the existing mutation engine. |
| `DEV-016` | All device synchronization must use the existing coordinator. |
| `DEV-017` | Device restart must preserve durable state. |
| `DEV-018` | Pausing execution must not discard pending operations. |
| `DEV-019` | Stopping a device must not silently delete its database. |
| `DEV-020` | Network isolation must not fabricate successful responses. |
| `DEV-021` | An interrupted request may have committed remotely. |
| `DEV-022` | Unknown outcomes must preserve original operation identities. |
| `DEV-023` | Stale device generations must not mutate active state. |
| `DEV-024` | Device creation and initialization must be recoverable. |
| `DEV-025` | Device deletion must require authorization and explicit impact review. |
| `DEV-026` | Unsynchronized data must never be silently discarded. |
| `DEV-027` | Resource usage must remain bounded. |
| `DEV-028` | Worker ownership must follow existing fencing rules. |
| `DEV-029` | Device restoration must validate actual storage state. |
| `DEV-030` | Device metrics must originate from real execution. |
| `DEV-031` | Laboratory devices must remain isolated from production datasets. |
| `DEV-032` | Verification must use the existing consistency engine. |
| `DEV-033` | Device templates must not contain secrets or active identities. |
| `DEV-034` | Device configuration must be versioned and validated. |
| `DEV-035` | Critical lifecycle actions must produce audit evidence. |
| `DEV-036` | No unresolved P0 or P1 findings may remain at phase completion. |

## Independent State Dimensions (`DEV-010`)

Never collapse device state into a single online/offline boolean:

- **Registration:** `registered` | `retired`
- **Runtime:** `running` | `paused` | `stopped` | `recovering` | `failed`
- **Storage:** `unopened` | `opening` | `ready` | `degraded` | `failed`
- **Transport:** `enabled` | `isolated`
- **Reachability:** `reachable` | `unreachable` | `unknown`
- **Synchronization:** `idle` | `pushing` | `pulling` | `waiting` | `recovering`
- **Consistency:** `equivalent` | `lagging` | `divergent` | `unknown`

## Initial Laboratory Resource Defaults (`DEV-027`)

- Default devices created per lab: `3`
- Max registered devices per project: `10`
- Max simultaneously active runtimes: `3`

These are starting admission limits, not measured capacity guarantees.
