# Network Topology Playground Governance (`TOP-001`–`TOP-030`)

Permanent engineering rules for SyncLab's interactive network topology projection, React Flow canvas, graph layout algorithms, live traffic visualization, bounded event buffering, and layout persistence. Complements [`virtual-device-architecture.md`](./virtual-device-architecture.md), [`distributed-consistency.md`](./distributed-consistency.md), [`frontend.md`](./frontend.md), and [`accessibility.md`](./accessibility.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `TOP-001` | The canvas is a projection of authoritative domain state. |
| `TOP-002` | React Flow must not become the authoritative device registry. |
| `TOP-003` | Every device node must reference an actual authorized device. |
| `TOP-004` | Node coordinates are presentation metadata. |
| `TOP-005` | Dragging a node must not modify device identity or synchronization state. |
| `TOP-006` | A visual edge is not proof of successful network communication. |
| `TOP-007` | Animated traffic must originate from actual execution events. |
| `TOP-008` | Do not generate fake synchronization requests for animation. |
| `TOP-009` | Transport policy and observed reachability are independent. |
| `TOP-010` | Device controls must use existing domain services. |
| `TOP-011` | Deleting a visual node must not silently delete its device database. |
| `TOP-012` | Graph relationships must remain tenant-scoped. |
| `TOP-013` | Graph imports must be validated and bounded. |
| `TOP-014` | Layout persistence must not contain credentials or sensitive payloads. |
| `TOP-015` | Node and edge identities must remain stable. |
| `TOP-016` | Graph rendering must not block synchronization execution. |
| `TOP-017` | Event visualization must use bounded buffering. |
| `TOP-018` | Dropping visual events must not drop authoritative synchronization operations. |
| `TOP-019` | Historical traffic must be distinguishable from active traffic. |
| `TOP-020` | Realtime notifications must not be treated as authoritative change history. |
| `TOP-021` | Visual animation completion must not determine transaction completion. |
| `TOP-022` | Canvas controls must support keyboard and non-canvas alternatives. |
| `TOP-023` | Fullscreen mode must preserve accessible focus and exit behavior. |
| `TOP-024` | Reduced-motion preferences must be respected. |
| `TOP-025` | Graph state must remain isolated across accounts and workspaces. |
| `TOP-026` | Stale execution generations must not update current node status. |
| `TOP-027` | Layout algorithms must be deterministic where promised. |
| `TOP-028` | Graph topology must not imply unsupported peer-to-peer replication. |
| `TOP-029` | Performance claims must originate from actual measurements. |
| `TOP-030` | No unresolved P0 or P1 findings may remain at phase completion. |

## Supported Infrastructure Nodes (`TOP-028`)

Only project infrastructure components that correspond to SyncLab's real architecture:

- `virtual-device` (Phase 21 runtime instances)
- `transport-boundary` (`DeviceTransportGate` interception boundary)
- `synchronization-api` (Fastify gateway)
- `authoritative-database` (Supabase PostgreSQL)
- `realtime-service` (Supabase Realtime wake-up channel)

Do **not** invent fictional load balancers, Redis clusters, message brokers, or unsupported peer-to-peer routing edges.
