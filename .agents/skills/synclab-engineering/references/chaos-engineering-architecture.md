# Chaos Engineering Studio & Reliability Experiments (`CHAOS-001`–`CHAOS-035`)

Permanent governance for SyncLab declarative chaos scenarios, scenario compilation, multi-device fault overlays, bounded workloads, exclusive device reservations, evidence-based reliability assertions, emergency stop, and reproducible experiment reporting. Complements [`network-failure-architecture.md`](./network-failure-architecture.md), [`virtual-device-architecture.md`](./virtual-device-architecture.md), and [`distributed-consistency.md`](./distributed-consistency.md).

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `CHAOS-001` | Experiments must run only inside explicitly authorized laboratory contexts. |
| `CHAOS-002` | Scenario definitions must be declarative, validated and versioned. |
| `CHAOS-003` | Arbitrary executable user scripts are prohibited. |
| `CHAOS-004` | Every experiment must have bounded resource consumption. |
| `CHAOS-005` | Every execution must reference an immutable scenario revision. |
| `CHAOS-006` | Scenario editing must not alter an active execution. |
| `CHAOS-007` | Baseline capture must occur before applicable experiment actions. |
| `CHAOS-008` | Baseline evidence must identify its observation boundaries. |
| `CHAOS-009` | Every scheduled action must reference an authorized resource. |
| `CHAOS-010` | Fault orchestration must reuse Phase 23. |
| `CHAOS-011` | Workloads must use Phase 09 local mutation services. |
| `CHAOS-012` | Experiment actions must preserve immutable operation identities. |
| `CHAOS-013` | Experiment execution must not bypass database constraints. |
| `CHAOS-014` | Experiment cancellation does not guarantee remote rollback. |
| `CHAOS-015` | Unknown outcomes must remain explicitly represented. |
| `CHAOS-016` | Failed assertions must never be silently converted into passes. |
| `CHAOS-017` | Missing evidence must produce an inconclusive or blocked result. |
| `CHAOS-018` | Assertions must use actual authoritative observations. |
| `CHAOS-019` | Simulated and real database evidence must remain distinguishable. |
| `CHAOS-020` | Recovery must preserve pending and unsynchronized operations. |
| `CHAOS-021` | Cleanup must not silently reset device databases. |
| `CHAOS-022` | Experiment-owned policies must not overwrite unrelated policies. |
| `CHAOS-023` | Concurrent experiments must not interfere with each other. |
| `CHAOS-024` | Every execution must have an emergency stop mechanism. |
| `CHAOS-025` | Experiment reports must be derived from actual evidence. |
| `CHAOS-026` | Reproducibility claims must specify their boundaries. |
| `CHAOS-027` | Browser termination must not be treated as successful experiment completion. |
| `CHAOS-028` | Scenario imports must be validated and resource-bounded. |
| `CHAOS-029` | Visualization must not control authoritative execution. |
| `CHAOS-030` | Assertion results must not be determined by UI animations. |
| `CHAOS-031` | Experiment permissions must be enforced at execution boundaries. |
| `CHAOS-032` | Stale execution generations must not dispatch new actions. |
| `CHAOS-033` | Experiment history must respect tenant isolation and retention policies. |
| `CHAOS-034` | Performance claims must originate from actual measurements. |
| `CHAOS-035` | No unresolved P0 or P1 findings may remain at phase completion. |
