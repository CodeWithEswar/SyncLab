# Distributed Logical Clocks & Causal Ordering (`CLK-001`–`CLK-030`)

Permanent distributed-time, causality, and metadata governance for SyncLab. Complements [`crash-recovery-architecture.md`](./crash-recovery-architecture.md), [`idempotency-architecture.md`](./idempotency-architecture.md), [`synchronization-protocol.md`](./synchronization-protocol.md), and [`canonical-serialization.md`](./canonical-serialization.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `CLK-001` | Physical timestamps alone must not determine causality. |
| `CLK-002` | Logical clocks must use documented mathematical semantics. |
| `CLK-003` | Lamport ordering must not be interpreted as proof of causality. |
| `CLK-004` | Vector clocks must correctly distinguish causal ordering, equality and concurrency. |
| `CLK-005` | Missing vector components must have explicitly defined semantics. |
| `CLK-006` | Clock comparisons must operate within compatible causal domains. |
| `CLK-007` | Replica identities must remain stable within their documented lifecycle. |
| `CLK-008` | Replica identity reuse must not introduce causal ambiguity. |
| `CLK-009` | Logical clock state must survive supported application restarts. |
| `CLK-010` | Logical clock updates associated with durable mutations must be transactionally consistent. |
| `CLK-011` | Immutable operation metadata must not change during retry. |
| `CLK-012` | Duplicate operation delivery must not create another domain mutation. |
| `CLK-013` | Clock metadata must not bypass authentication or authorization. |
| `CLK-014` | Client-provided clock values are untrusted input. |
| `CLK-015` | Counter overflow must be prevented. |
| `CLK-016` | Clock serialization must preserve numeric precision. |
| `CLK-017` | Unknown clock formats must fail safely. |
| `CLK-018` | Clock metadata must have bounded resource consumption. |
| `CLK-019` | Hybrid logical clocks must handle physical clock regression. |
| `CLK-020` | Excessive future timestamps must follow a documented anomaly policy. |
| `CLK-021` | Server revisions and synchronization cursors must remain separate from logical clocks. |
| `CLK-022` | Causal metadata must not silently overwrite unresolved local changes. |
| `CLK-023` | Clock pruning must preserve required causal information. |
| `CLK-024` | Historical operations must remain compatible with their original protocol version. |
| `CLK-025` | Clock diagnostics must not expose unnecessary private information. |
| `CLK-026` | Every algorithm must support deterministic testing. |
| `CLK-027` | Every clock algorithm must document its complexity and limitations. |
| `CLK-028` | Clock previews must be isolated from production execution state. |
| `CLK-029` | Causality visualization must represent observed evidence accurately. |
| `CLK-030` | Logical clocks must not independently resolve financial or business conflicts. |

## Distinct Time Dimensions

Physical wall clock, monotonic duration, Lamport counter, vector clock, HLC timestamp, `local_revision`, `server_revision`, `change_log.sequence`, sync checkpoint cursor, and execution journal sequence serve distinct purposes and must never be collapsed into one field (`CLK-021`).
