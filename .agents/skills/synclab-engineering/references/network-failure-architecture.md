# Network Failure Injection Engine Governance (`NET-001`–`NET-035`)

Permanent engineering rules for SyncLab application-level transport fault injection, deterministic randomness, virtual clocks, bounded event scheduling, request/response loss, duplicate delivery, reordering, bandwidth throttling, and clock skew. Complements [`topology-architecture.md`](./topology-architecture.md), [`virtual-device-architecture.md`](./virtual-device-architecture.md), [`idempotency-architecture.md`](./idempotency-architecture.md), and [`retry-architecture.md`](./retry-architecture.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `NET-001` | Fault injection must remain inside explicitly authorized laboratory boundaries. |
| `NET-002` | Simulated network conditions must not modify the user's operating-system network configuration. |
| `NET-003` | Fault policies must be scoped to actual device identities. |
| `NET-004` | Request loss and response loss must remain distinct. |
| `NET-005` | A timeout does not prove that a server transaction failed. |
| `NET-006` | Cancellation does not guarantee remote rollback. |
| `NET-007` | Duplicate delivery must preserve the original immutable operation identity. |
| `NET-008` | Fault injection must never bypass authorization. |
| `NET-009` | Simulated requests must use existing protocol validation. |
| `NET-010` | Transport faults must not silently modify operation payloads. |
| `NET-011` | Reordering must not fabricate causal metadata. |
| `NET-012` | Network simulation must not bypass authoritative database constraints. |
| `NET-013` | Random decisions must support reproducible seeded execution. |
| `NET-014` | Randomness used for simulation must never generate security credentials. |
| `NET-015` | Virtual time must remain separate from real wall-clock time. |
| `NET-016` | Authentication expiry must use the appropriate trusted real-time boundary. |
| `NET-017` | Every scheduled event must have bounded lifetime and resource usage. |
| `NET-018` | Fault composition order must be explicit and versioned. |
| `NET-019` | Existing retry policies must remain authoritative. |
| `NET-020` | Network simulation must not introduce hidden retries. |
| `NET-021` | Unknown outcomes must preserve original operation identities. |
| `NET-022` | Realtime notifications must remain non-authoritative wakeup signals. |
| `NET-023` | Fault events must originate from actual engine decisions. |
| `NET-024` | Visual traffic must not be treated as literal network packets. |
| `NET-025` | Device isolation must not affect unrelated devices. |
| `NET-026` | Fault policies must not affect production datasets by default. |
| `NET-027` | Disabling a fault must not silently discard pending operations. |
| `NET-028` | Clearing visualization history must not delete authoritative evidence. |
| `NET-029` | Stale execution generations must be rejected. |
| `NET-030` | All fault configuration must be validated and bounded. |
| `NET-031` | Deterministic claims must specify their execution boundaries. |
| `NET-032` | Simulated measurements must remain distinguishable from real measurements. |
| `NET-033` | Network conditions must not generate fabricated success acknowledgements. |
| `NET-034` | Every critical fault behavior must have reproducible tests. |
| `NET-035` | No unresolved P0 or P1 findings may remain at phase completion. |

## Explicit Fault Composition Pipeline (`NET-018`)

- **Outbound:** Scope & generation check → Policy snapshot → Blackout check → Request loss decision → Bounded duplicate expansion → Latency & jitter → Reorder buffer admission → Bandwidth token bucket → Final dispatch validation → Existing transport.
- **Inbound:** Actual transport outcome → Correlation check → Response loss decision → Response latency & jitter → Bandwidth admission → Generation validation → Deliver outcome.
