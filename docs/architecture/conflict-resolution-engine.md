# SyncLab Conflict Resolution Engine Architecture

## Mathematical Properties by Strategy (`RES-035`)

| Strategy                                | Deterministic                | Data Loss Risk    | Auto-Eligible | Notes                                           |
| :-------------------------------------- | :--------------------------- | :---------------- | :------------ | :---------------------------------------------- |
| `last-write-wins`                       | Yes (`HLC → replica → opId`) | High              | Policy opt-in | Blocked by default on `ledger`/`inventory`      |
| `first-write-wins`                      | Yes                          | High              | Policy opt-in | Logical order ≠ physical arrival                |
| `server-wins`                           | Yes                          | High              | Policy opt-in | `no-change` (no fabricated revision)            |
| `client-wins`                           | Yes                          | High              | No            | Blocked by default; cannot resurrect tombstones |
| `field-level-merge` / `three-way-merge` | Yes                          | Low               | Policy opt-in | Requires common base; disjoint paths only       |
| `operation-based-merge`                 | Yes                          | None (when valid) | Policy opt-in | Explicit integer deltas + receipt dedup         |
| `delete-wins`                           | Yes                          | High              | Policy opt-in | Preserves tombstones                            |
| `manual-resolution`                     | User-driven                  | Low               | No            | Requires validated payload + reason (≥ 3 chars) |

## Complexity Summary

- `mergeThreeWay`: `O(|L| * |R|)` path-overlap bounded by `maxEntries = 500` + deep clone `O(N)`.
- `mergeQuantityAdjustments`: `O(K)` over explicit operations with `Set` receipt/duplicate tracking.
- `reconcileResolvedDependencies`: `O(D)` over direct descendants.

## Non-Goal Reminder (`RES-034`)

Conflict resolution does **not** mathematically guarantee full replica convergence across all topologies; CRDTs (Phase 19) and consistency/convergence verification (Phase 20) follow.
