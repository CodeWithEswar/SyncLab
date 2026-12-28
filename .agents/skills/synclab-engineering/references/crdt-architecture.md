# Conflict-Free Replicated Data Types (`CRDT-001`–`CRDT-036`)

Permanent CRDT engineering governance for SyncLab. Complements [`conflict-resolution-architecture.md`](./conflict-resolution-architecture.md), [`distributed-clock-architecture.md`](./distributed-clock-architecture.md), [`idempotency-architecture.md`](./idempotency-architecture.md), and [`canonical-serialization.md`](./canonical-serialization.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `CRDT-001` | Every CRDT type must have explicitly documented mathematical semantics. |
| `CRDT-002` | State-based merge must satisfy commutativity, associativity and idempotency over valid compatible states. |
| `CRDT-003` | Local state transitions must be inflationary under the defined semilattice ordering. |
| `CRDT-004` | User-visible values may decrease even when internal state grows monotonically. |
| `CRDT-005` | Replica identities must be stable, unique and scope-bound. |
| `CRDT-006` | Replica identities must not be silently reused after destructive reset. |
| `CRDT-007` | Logical event identities must not be reused. |
| `CRDT-008` | Duplicate state delivery must not create duplicate effects. |
| `CRDT-009` | Duplicate local commands require separate command-level idempotency. |
| `CRDT-010` | Internal CRDT metadata must not be replaced by projected application values. |
| `CRDT-011` | Canonical serialization must preserve all required merge metadata. |
| `CRDT-012` | Unknown CRDT types and versions must fail closed. |
| `CRDT-013` | Incompatible states must not be merged. |
| `CRDT-014` | CRDT merge does not bypass authorization. |
| `CRDT-015` | CRDT merge does not bypass schema validation. |
| `CRDT-016` | CRDTs do not automatically preserve arbitrary business constraints. |
| `CRDT-017` | Numeric values must use exact bounded representations. |
| `CRDT-018` | Physical timestamps alone must not determine register ordering. |
| `CRDT-019` | Removed set elements must not be resurrected by stale observed additions. |
| `CRDT-020` | Unobserved concurrent additions must follow documented OR-Set semantics. |
| `CRDT-021` | Metadata compaction requires proven causal stability or an equivalent safe protocol. |
| `CRDT-022` | Time-based deletion alone is not sufficient for causal metadata cleanup. |
| `CRDT-023` | Local CRDT mutation and outbox persistence must be atomic. |
| `CRDT-024` | Authoritative CRDT merge and receipt persistence must be atomic. |
| `CRDT-025` | Remote state application must not generate outgoing mutation echoes. |
| `CRDT-026` | Original immutable operation identities must be preserved. |
| `CRDT-027` | Checkpoints must advance only after durable local application. |
| `CRDT-028` | Stale workers must not modify active replica state. |
| `CRDT-029` | Cross-tenant CRDT state access is prohibited. |
| `CRDT-030` | Arbitrary executable CRDT implementations supplied by users are prohibited. |
| `CRDT-031` | Metadata growth must be measured and bounded through explicit admission policies. |
| `CRDT-032` | CRDT laboratory state must remain isolated from production data. |
| `CRDT-033` | Mathematical property tests must use actual engine implementations. |
| `CRDT-034` | Passing finite property tests is not a formal mathematical proof. |
| `CRDT-035` | Convergence guarantees require compatible replicas and eventual delivery of required state. |
| `CRDT-036` | Financial ledgers and constrained inventory must not use generic counters as a substitute for transactional domain guarantees. |
