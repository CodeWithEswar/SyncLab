# Advanced Conflict Resolution & Reconciliation (`RES-001`–`RES-035`)

Permanent conflict-resolution governance for SyncLab. Complements [`conflict-detection-architecture.md`](./conflict-detection-architecture.md), [`distributed-clock-architecture.md`](./distributed-clock-architecture.md), [`idempotency-architecture.md`](./idempotency-architecture.md), and [`crash-recovery-architecture.md`](./crash-recovery-architecture.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `RES-001` | Conflict detection and resolution remain separate responsibilities. |
| `RES-002` | Every resolution strategy has an explicit version. |
| `RES-003` | Equivalent validated inputs must produce deterministic results for deterministic strategies. |
| `RES-004` | Physical timestamps alone must not establish causal correctness. |
| `RES-005` | Resolution strategies cannot bypass authorization. |
| `RES-006` | Resolution strategies cannot bypass schema validation. |
| `RES-007` | Domain constraints remain authoritative. |
| `RES-008` | Original immutable operations must never be rewritten. |
| `RES-009` | Original operation fingerprints remain unchanged. |
| `RES-010` | Resolution previews cannot mutate authoritative records. |
| `RES-011` | Preview results must be revalidated during execution. |
| `RES-012` | Stale resolution plans must fail safely. |
| `RES-013` | Resolution execution requires a stable idempotency identity. |
| `RES-014` | Repeated resolution submissions must not create duplicate effects. |
| `RES-015` | Record changes, resolution evidence and receipts must be transactionally consistent. |
| `RES-016` | Conflict status cannot become resolved before authoritative commit. |
| `RES-017` | Resolution must preserve original conflict evidence. |
| `RES-018` | Tombstones cannot be silently resurrected. |
| `RES-019` | Missing base evidence cannot be fabricated. |
| `RES-020` | Non-overlapping edits require schema and domain validation. |
| `RES-021` | Arrays require explicit merge semantics. |
| `RES-022` | Numeric differences must not be interpreted as domain operations without evidence. |
| `RES-023` | Dependent operations require explicit reconciliation. |
| `RES-024` | Superseded operations must retain their historical identity. |
| `RES-025` | Resolved conflicts cannot enter uncontrolled retry loops. |
| `RES-026` | Unknown commit outcomes require receipt reconciliation. |
| `RES-027` | Resolution events must be published only after durable commit. |
| `RES-028` | Resolution must remain tenant-isolated. |
| `RES-029` | Arbitrary client-provided executable strategies are prohibited. |
| `RES-030` | Resolution policies must be versioned and auditable. |
| `RES-031` | Financial records require domain-specific correction semantics. |
| `RES-032` | Automatic resolution must be explicitly enabled by policy. |
| `RES-033` | Unsupported strategies must fail closed. |
| `RES-034` | Conflict resolution does not automatically prove replica convergence. |
| `RES-035` | Every strategy requires deterministic regression tests and documented limitations. |
