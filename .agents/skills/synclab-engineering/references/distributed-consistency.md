# Distributed Consistency & Convergence Governance (`CONS-001`–`CONS-037`)

Permanent consistency verification, state hashing, Merkle tree, quiescence, divergence, anti-entropy, and invariant governance for SyncLab. Complements [`crdt-architecture.md`](./crdt-architecture.md), [`distributed-clock-architecture.md`](./distributed-clock-architecture.md), [`conflict-resolution-architecture.md`](./conflict-resolution-architecture.md), and [`canonical-serialization.md`](./canonical-serialization.md).

## Permanent Consistency Rules

| ID | Rule |
| :--- | :--- |
| `CONS-001` | Every consistency guarantee must define its assumptions. |
| `CONS-002` | Eventual consistency is not strong consistency. |
| `CONS-003` | Equal record counts do not prove equivalent state. |
| `CONS-004` | Equal projected CRDT values do not prove equivalent internal CRDT state. |
| `CONS-005` | Equal hashes provide evidence of equivalent canonical input, subject to the hashing assumptions. |
| `CONS-006` | Compare only compatible state formats and authorized scopes. |
| `CONS-007` | Verification must identify the captured synchronization boundary. |
| `CONS-008` | Different checkpoints may represent expected replication lag rather than corruption. |
| `CONS-009` | Pending offline operations may produce legitimate local divergence. |
| `CONS-010` | Browser connectivity alone does not establish synchronization health. |
| `CONS-011` | Physical timestamps alone must not establish causal ordering. |
| `CONS-012` | A verification run must use stable captured state. |
| `CONS-013` | Concurrent mutations must not silently invalidate verification results. |
| `CONS-014` | Unknown or unavailable state must not be classified as consistent. |
| `CONS-015` | Hash input must be deterministic across supported runtimes. |
| `CONS-016` | Canonical state must preserve relevant tombstones and causal metadata. |
| `CONS-017` | Verification must not mutate production records. |
| `CONS-018` | Reconciliation must use existing authorized synchronization pipelines. |
| `CONS-019` | Never repair divergence by blindly overwriting local databases. |
| `CONS-020` | Pending immutable operations must survive reconciliation. |
| `CONS-021` | Checkpoints must not advance merely because hashes match. |
| `CONS-022` | Missing records must not automatically be interpreted as deletions. |
| `CONS-023` | Realtime notifications are not authoritative change history. |
| `CONS-024` | Merkle trees must use deterministic partitioning. |
| `CONS-025` | Merkle comparison must be bounded and cancellable. |
| `CONS-026` | Stale verification reports must be explicitly identified. |
| `CONS-027` | Cross-tenant comparisons are prohibited. |
| `CONS-028` | Verification results must not expose unauthorized record contents. |
| `CONS-029` | Automated repair must never bypass conflict resolution. |
| `CONS-030` | Integrity violations must be distinguished from ordinary synchronization lag. |
| `CONS-031` | Convergence must not be declared while required unresolved operations remain. |
| `CONS-032` | A finite successful verification does not prove all future executions converge. |
| `CONS-033` | Domain invariants require separate verification. |
| `CONS-034` | Resource consumption must remain bounded. |
| `CONS-035` | Verification metrics must come from actual executions. |
| `CONS-036` | Critical recovery actions require authorization and audit evidence. |
| `CONS-037` | No unresolved P0 or P1 finding may remain at phase completion. |

## Supported Comparison Modes

| Mode | Purpose | Exclusions |
| :--- | :--- | :--- |
| `authoritative-replica-state` | Compare durable authoritative shadow/server records + tombstones | Local file paths, UI prefs, retry counts, worker IDs |
| `local-working-state` | Compare local working records including uncommitted edits | Transient connection state, UI prefs |
| `crdt-internal-state` | Compare full CRDT metadata (dots, vectors, `removedDots`) | Projected-only scalars |
| `projected-application-state` | Diagnostic comparison of rendered values only | **Not** valid proof of CRDT internal equivalence (`CONS-004`) |
| `replication-metadata` | Compare checkpoints, stream IDs, and causal contexts | Record payload bodies |

## Reusable Verification & Reconciliation Workflows

1. **Verify Replica Consistency:** Resolve authorized scope -> capture stable snapshots -> check compatibility & boundaries -> evaluate quiescence -> compare manifests/Merkle roots -> evaluate invariants separately -> persist immutable report.
2. **Investigate Divergence:** Classify finding (`expected_replication_lag` vs `pending_local_mutations` vs `unresolved_conflict` vs `integrity_violation`) -> inspect bounded field/causal diff -> preserve original operation IDs.
3. **Reconcile Safely:** Build typed plan -> auto-run only approved non-destructive actions (incremental pull, pending push, receipt lookup, compatible CRDT merge) -> require explicit review for corruption, incompatible schemas, or data loss -> reverify with fresh manifest.
