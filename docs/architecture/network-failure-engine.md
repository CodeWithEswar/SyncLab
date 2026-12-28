# SyncLab Network Failure Injection Engine Architecture

Phase 23 implements controlled, deterministic, device-scoped transport fault injection under `NET-001`–`035` ([`.agents/skills/synclab-engineering/references/network-failure-architecture.md`](../../.agents/skills/synclab-engineering/references/network-failure-architecture.md)).

## Reused Primitives & Layering

1. **`@synclab/algorithms/src/networking/`** — `deriveStreamSeed`, `createIsolatedRandomStream` (reusing `createSeededRng`), `sampleBernoulli`, `sampleUniformJitteredDelayMs`, `VirtualClockScheduler` (reusing `PriorityQueue`), `BandwidthThrottleBucket` (reusing `TokenBucketBudget`), `BoundedReorderBuffer`, `measureApplicationPayloadBytes`.
2. **`@synclab/core/src/networking/`** — `NetworkFailureEngine`, `validateNetworkPolicy`, `NETWORK_PRESETS_V1`, `NETWORK_SAFETY_LIMITS`, `estimateFirstAttemptResponseRate`.
3. **`@synclab/sqlite-adapter`** — SQLite migration `0017-network-condition-policies` + `NodeSqliteNetworkPolicyStore`.
4. **PostgreSQL (`supabase/migrations/20261228250000_phase23_network_policies.sql`)** — `network_condition_policies` and `network_fault_events` with composite tenant FKs & RLS (**local SQL only**).
5. **`apps/api/src/modules/network/routes.ts`** — Authenticated Fastify routes serving presets and enforcing RBAC + 404 concealment.
6. **`apps/web/src/features/network-conditions/NetworkConditionsStudioPage.tsx`** — Isolated Network Conditions Studio (`/network`) with preset selector, numeric controls, emergency disable all, and signature **Response-Loss Replay Lab**.

## Complexity Summary

- `VirtualClockScheduler`: `O(log n)` insert/extract; `O(k log n)` `advanceTo()`.
- `BandwidthThrottleBucket.tryAdmit`: `O(1)`.
- `BoundedReorderBuffer.flushReady`: `O(B log B)` where `B <= 64`.
- `deriveStreamSeed`: `O(L)` over short label string length.

## Non-Goals

No chaos scenario timeline editor (Phase 24), no Time Machine historical replay (Phase 28), no OS network manipulation, and no production endpoint targeting (`NET-001`, `NET-002`, `NET-026`).
