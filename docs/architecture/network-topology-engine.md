# SyncLab Network Topology Playground Architecture

Phase 22 builds an interactive distributed systems playground under `TOP-001`–`030` ([`.agents/skills/synclab-engineering/references/topology-architecture.md`](../../.agents/skills/synclab-engineering/references/topology-architecture.md)).

## Layering & Components

1. **`@synclab/algorithms/src/graphs/topology-layout.ts`** — `buildUndirectedAdjacencyList`, `bfsReachableNodes`, `findConnectedComponents` (`O(V + E)`), `computeDeterministicLayout` (`layered-horizontal`, `layered-vertical`, `radial`, `manual`), `computeGraphBoundingBox`.
2. **`@synclab/core/src/topology/`** — `projectTopologyGraph()`, `BoundedTrafficEventBuffer`, `validateTopologyLayoutImport()`, `PresentationUndoStack`.
3. **`@synclab/sqlite-adapter`** — SQLite migration `0016-topology-layouts` + `NodeSqliteTopologyStore`.
4. **PostgreSQL (`supabase/migrations/20261228240000_phase22_topology_layouts.sql`)** — `topology_layouts` table with composite tenant FKs & RLS (**local SQL only**).
5. **`apps/api/src/modules/topology/routes.ts`** — Authenticated Fastify layout endpoints enforcing RBAC and 404 concealment.
6. **`apps/web/src/features/playground/NetworkPlaygroundPage.tsx`** — `@xyflow/react` (`13.1.0`) canvas with Graphite styling, minimap, fullscreen mode (`Escape` exit), contextual node/edge inspector, live bounded traffic console, and accessible non-canvas node table (`TOP-022`).

## Complexity Summary

- `buildUndirectedAdjacencyList`: `O(V + E log deg)` (sorted neighbors).
- `bfsReachableNodes` / `findConnectedComponents`: `O(V + E)`.
- `computeDeterministicLayout`: `O(V log V)`.
- `BoundedTrafficEventBuffer.push`: `O(1)` amortized dedup & bound enforcement.

## Non-Goals

No latency/jitter/packet-loss/duplication/reordering fault injection (Phase 23), no Chaos Studio (Phase 24), no Time Machine (Phase 28), and no peer-to-peer routing edges (`TOP-028`).
