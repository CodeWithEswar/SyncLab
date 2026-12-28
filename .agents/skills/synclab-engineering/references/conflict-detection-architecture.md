# Advanced Conflict Detection & Three-Way Analysis (`CON-001`–`CON-030`)

Permanent conflict-detection governance for SyncLab. Complements [`distributed-clock-architecture.md`](./distributed-clock-architecture.md), [`crash-recovery-architecture.md`](./crash-recovery-architecture.md), [`idempotency-architecture.md`](./idempotency-architecture.md), and [`persistent-queue-engine.md`](./persistent-queue-engine.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `CON-001` | Concurrent modifications must not be silently overwritten. |
| `CON-002` | Conflict detection and conflict resolution must remain separate responsibilities. |
| `CON-003` | Physical timestamps alone must not determine conflict outcomes. |
| `CON-004` | Logical clock comparison must respect causal-domain compatibility. |
| `CON-005` | Missing causal metadata must not be treated as known zero history. |
| `CON-006` | Authoritative revision validation remains mandatory. |
| `CON-007` | Original immutable operation identities must be preserved. |
| `CON-008` | Original operation fingerprints must remain unchanged. |
| `CON-009` | Conflict evidence must preserve required base, local and remote versions. |
| `CON-010` | Missing base versions must be explicitly represented. |
| `CON-011` | Duplicate conflict observations must not create duplicate logical conflict cases. |
| `CON-012` | Conflict classification must be deterministic for equivalent evidence. |
| `CON-013` | Conflict persistence must respect transaction boundaries. |
| `CON-014` | Conflict detection must not silently delete pending operations. |
| `CON-015` | Conflicted operations must not enter uncontrolled retry loops. |
| `CON-016` | Dependent operations must respect unresolved predecessor conflicts. |
| `CON-017` | Tombstones must not be silently resurrected. |
| `CON-018` | Non-overlapping field changes are not automatically safe to merge. |
| `CON-019` | Domain constraints must remain authoritative. |
| `CON-020` | Schema incompatibility must fail safely. |
| `CON-021` | Conflict records must remain tenant-isolated. |
| `CON-022` | Client-provided conflict classifications are untrusted. |
| `CON-023` | Conflict evidence must be bounded and privacy-aware. |
| `CON-024` | Checkpoints must not skip unaccounted remote changes. |
| `CON-025` | Conflict state must survive supported runtime interruptions. |
| `CON-026` | Conflict diagnostics must not mutate production records. |
| `CON-027` | Conflict previews must remain isolated from authoritative execution. |
| `CON-028` | Detection algorithms must document complexity and limitations. |
| `CON-029` | Every conflict type requires deterministic regression tests. |
| `CON-030` | Conflict detection must not claim convergence or successful resolution. |
