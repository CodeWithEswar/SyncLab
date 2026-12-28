# SyncLab CRDT Engine Architecture

Phase 19 implements reusable, framework-independent **state-based CRDTs (CvRDTs)** following `CRDT-001`–`036` in [`.agents/skills/synclab-engineering/references/crdt-architecture.md`](../../.agents/skills/synclab-engineering/references/crdt-architecture.md).

## Layering & Package Boundaries

1. **`@synclab/algorithms/src/crdt/`** — Pure, zero-I/O semilattice implementations (`G_COUNTER_V1`, `PN_COUNTER_V1`, `G_SET_V1`, `OR_SET_V1`, `LWW_REGISTER_V1`, `CRDT_MAP_V1`) with `bigint` exact counter precision, prototype-safe key guards, canonical equality/partial-order checks, and `fast-check` property-based tests.
2. **`@synclab/core/src/crdt/`** — `CrdtTypeRegistry` (fails closed on unknown type/version), `CRDT_TYPE_CATALOG`, `CrdtStateEnvelopeV1` scope/incarnation compatibility assertions, and runtime `verifySemilatticeProperties()` helper.
3. **`@synclab/sqlite-adapter`** — SQLite migration `0013-durable-crdt-state` (`local_crdt_states`, `local_crdt_commands`) and `NodeSqliteCrdtStore` enforcing atomic state + command-receipt commits and remote-merge isolation.
4. **PostgreSQL (`supabase/migrations/20261228210000_phase19_crdt_states.sql`)** — `crdt_states`, `crdt_replica_metadata`, and `crdt_command_receipts` with composite `(workspace_id, project_id)` tenant foreign keys and member-scoped RLS. **Local migration SQL only until authorized for live push.**
5. **`apps/web/src/features/crdt/CrdtStudioPage.tsx`** — Isolated CRDT Studio (`/crdt` and `/w/:workspaceSlug/p/:projectSlug/crdt`) reusing Graphite `@synclab/ui` primitives and live `@synclab/core` / `@synclab/algorithms` engines (`CRDT-032`).

## Supported Types & Complexity

| Type           | Version | State Representation                            | Merge Semantics                         | Safe Use Cases                | Explicit Limitation                        |
| :------------- | :------ | :---------------------------------------------- | :-------------------------------------- | :---------------------------- | :----------------------------------------- |
| `g-counter`    | `1`     | Map `replicaId → bigint ≥ 0`                    | Componentwise `max`                     | Sessions, monotonic counts    | Cannot decrement                           |
| `pn-counter`   | `1`     | Pair `(positive, negative)` G-Counters          | Componentwise `max` per half            | Unconstrained net counts      | Can go negative; unsafe for stock/ledgers  |
| `g-set`        | `1`     | Sorted unique element set                       | Set union                               | Achievements, immutable tags  | Elements can never be removed              |
| `or-set`       | `1`     | Element dots `(replicaId, seq)` + `removedDots` | Dot union + `removedDots` union         | Tags, group membership        | `removedDots` grow until causal compaction |
| `lww-register` | `1`     | Value + `(hlc, replicaId, eventId)`             | Total order `HLC → replicaId → eventId` | Preferences, display names    | Overwrites losing concurrent intent        |
| `crdt-map`     | `1`     | Fixed-schema map of supported CRDT fields       | Per-field typed CRDT merge              | Collaborative profile records | No cross-field invariant enforcement       |

## Correctness Scope & Non-Goals

- **Two distinct idempotency layers:** State-merge idempotency (`merge(A, A) = A`) is provided by the semilattice; command idempotency (retrying a local `+1`) is enforced separately via `commandId` receipts (ADR-0063).
- **Property tests ≠ formal proof (`CRDT-034`):** `fast-check` tests exercise actual engine implementations over finite generated inputs.
- **No automatic causal-stability compaction yet (`CRDT-021`, `CRDT-022`):** Time-based deletion of `removedDots` is prohibited; admission bounds cap runaway growth (`CRDT-031`).
- **Convergence scope (`CRDT-035`):** Full convergence requires compatible replicas, matching `recordIncarnation`, and eventual delivery of required states. Full topology/network convergence verification belongs to **Phase 20**.
