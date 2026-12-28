# SyncLab Distributed Logical Clock Engine Architecture

## Distributed Time Model (`CLK-021`)

| Dimension                    | Semantics                                                 | Mutable on Retry?         |
| :--------------------------- | :-------------------------------------------------------- | :------------------------ |
| Physical wall clock          | Approximate UTC time (`Date.now()`)                       | Diagnostic only           |
| Monotonic clock              | Elapsed durations (`performance.now()`)                   | Diagnostic only           |
| Lamport clock (`L`)          | Scalar logical counter: `max(L_local, L_remote) + 1`      | **No** (immutable per op) |
| Vector clock (`V`)           | Sparse map `replicaId → bigint` for concurrency detection | **No** (immutable per op) |
| Hybrid Logical Clock (`HLC`) | `(physicalMs, logical)` resilient to backward jumps       | **No** (immutable per op) |
| `local_revision`             | Device-local record mutation count                        | No                        |
| `server_revision`            | Authoritative PostgreSQL record version                   | Assigned on server commit |
| `change_log.sequence`        | Commit-safe pull cursor (`BigInt` decimal string)         | Assigned on server commit |
| Journal sequence             | Local execution-session evidence order                    | Per session transition    |

## Complexity Summary (`CLK-027`)

- `tickLamport` / `observeLamport`: `O(1)` counter operations (bounded counter size).
- `tickHlc` / `observeHlc`: `O(1)` timestamp operations.
- `mergeVectorClocks`: `O(|A| + |B|)` sparse map merge.
- `compareVectorClocksDetailed`: `O((|A| + |B|) log(|A| + |B|))` deterministic sorted comparison.
- `CausalGraph` ancestor/descendant traversal & Kahn sort: `O(V + E)`.

## Causality Guarantees & Limitations

- Lamport ordering `L(A) < L(B)` does **not** prove `A` caused `B` (`CLK-003`).
- Equal vector clocks do **not** prove identical operation IDs or payloads.
- Vector clocks detect concurrency only; Phase 17 handles conflict classification and Phase 18 handles resolution policies (`CLK-030`).
- Safe automatic vector pruning/compaction is deferred; hard bounds (`maxReplicas: 128`, `maxSerializedBytes: 16384`) guard against unbounded growth.
