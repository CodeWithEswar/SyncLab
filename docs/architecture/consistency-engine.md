# SyncLab Distributed Consistency & Convergence Architecture

Phase 20 completes the distributed systems algorithms milestone (Phases 16–20) under `CONS-001`–`037` ([`.agents/skills/synclab-engineering/references/distributed-consistency.md`](../../.agents/skills/synclab-engineering/references/distributed-consistency.md)).

## Supported Consistency Model (`CONS-001`, `CONS-002`)

| Property                             | Status in SyncLab             | Notes                                                                                      |
| :----------------------------------- | :---------------------------- | :----------------------------------------------------------------------------------------- |
| Local durability                     | Supported                     | SQLite WAL + atomic mutation/outbox commits (Phases 07, 09)                                |
| Authoritative server consistency     | Supported (when PG connected) | Transactional PG revisions + change log (Phases 06, 11)                                    |
| Eventual replica convergence         | Conditional                   | Requires compatible schemas, valid replica IDs, conflict resolution, and eventual delivery |
| Causal metadata tracking             | Supported                     | Lamport, Vector Clocks, and HLC (Phase 16)                                                 |
| Strong consistency / linearizability | **Not implemented**           | Offline-first architecture; no Raft/Paxos consensus                                        |
| Byzantine fault tolerance            | **Not implemented**           | Assumes authenticated, authorized participants                                             |

## Complexity Analysis

| Algorithm                      | Time Complexity             | Space Complexity | Assumptions                                     |
| :----------------------------- | :-------------------------- | :--------------- | :---------------------------------------------- |
| `canonicalizeStateValue`       | `O(B)` serialized bytes     | `O(B)`           | Bounded depth, keys, and bytes                  |
| `computeRecordFingerprint`     | `O(B)` SHA-256              | `O(B)`           | Single record payload                           |
| `computeCollectionFingerprint` | `O(N log N + B)`            | `O(N)`           | Unique UTF-16 sorted record IDs                 |
| `buildMerkleTree`              | `O(N·D + N log(N/B^D) + M)` | `O(N + M)`       | Materializes non-empty radix buckets only       |
| `compareMerkleTrees`           | `O(k · D + L_mismatched)`   | `O(D)` stack     | Worst case `O(N + M)` when every branch differs |
| `reconcileRecordSets`          | `O(N log N + M log M)`      | `O(N + M)`       | Sorted merge scan                               |
| `groupEquivalentManifests`     | `O(R)` replicas             | `O(R)`           | Reduces redundant pairwise comparisons          |
| `runInvariantEvaluators`       | `O(I · N)`                  | `O(findings)`    | Trusted compiled evaluators only                |

## Layering

- **`@synclab/algorithms`** — Pure zero-dep hashing, fixed-prefix Merkle radix tree, set reconciliation, causal comparison, invariant runner.
- **`@synclab/core/src/consistency/`** — `ConsistencyEngine`, `evaluateQuiescence`, `BUILTIN_CONSISTENCY_INVARIANTS`, `buildReconciliationPlan`.
- **`@synclab/sqlite-adapter`** — SQLite migration v14 + `NodeSqliteConsistencyStore`.
- **`supabase/migrations/20261228220000_phase20_consistency_engine.sql`** — Tenant-scoped PG tables with RLS (**local SQL only**).
- **`apps/api/src/modules/consistency/routes.ts`** — Authenticated Fastify endpoints honoring RBAC and 404 concealment.
- **`apps/web/src/features/consistency/ConvergenceStudioPage.tsx`** — Isolated Convergence Studio (`/convergence`) powered by real Web Crypto SHA-256 and Merkle algorithms.
