# SyncLab Network Topology Playground Architecture

Phase 22 builds an interactive distributed systems playground under `TOP-001`–`030` ([`.agents/skills/synclab-engineering/references/topology-architecture.md`](../../.agents/skills/synclab-engineering/references/topology-architecture.md)).

## Layering & Components

1. **`@synclab/algorithms/src/graphs/topology-layout.ts`** — `buildUndirectedAdjacencyList`, `bfsReachableNodes`, `findConnectedComponents` (`O(V + E)`), `computeDeterministicLayout` (`layered-horizontal`, `layered-vertical`, `radial`, `manual`), `computeGraphBoundingBox`.
2. **`@synclab/core/src/topology/`** — `projectTopologyGraph()`, `BoundedTrafficEventBuffer`, `validateTopologyLayoutImport()`, `PresentationUndoStack`.
3. **`@synclab/sqlite-adapter`** — SQLite migration `0016-topology-layouts` + `NodeSqliteTopologyStore`.
4. **PostgreSQL (`supabase/migrations/20261228240000_phase22_topology_layouts.sql`)** — `topology_layouts` table with composite tenant FKs & RLS (**local SQL only**).
5. **`apps/api/src/modules/topology/routes.ts`** — Authenticated Fastify layout endpoints enforcing RBAC and 404 concealment.
6. **`apps/web/src/features/playground/NetworkPlaygroundPage.tsx`** — `@xyflow/react` (`13.1.0`) canvas with Graphite styling, minimap, fullscreen mode (`Escape` exit), **`ProjectScopeSelector`** (authenticated standalone `/playground?ws=<ws>&project=<proj>` loads real project devices directly without redirecting into `ProjectStudioHost`'s workspace/project hero chrome and never falls back to local sandbox UUID `00000000-0000-4000-8000-000000000002`), ref-counted **`useProjectRealtimeScope`** invalidation, project-scoped PostgreSQL operation observations separated from global service probes, human-readable node/edge inspector (using `ResponsiveInspector` on mobile with expandable `Technical details`), project-scoped studio links, live bounded traffic console, and accessible non-canvas node table (`TOP-022`).

## Complexity Summary

- `buildUndirectedAdjacencyList`: `O(V + E log deg)` (sorted neighbors).
- `bfsReachableNodes` / `findConnectedComponents`: `O(V + E)`.
- `computeDeterministicLayout`: `O(V log V)`.
- `BoundedTrafficEventBuffer.push`: `O(1)` amortized dedup & bound enforcement.

## Using Topology Studio

Select a node or a wire to inspect it. The accessible list offers the same selection without dragging. Right-click a card to focus it. The view menu controls layers, labels, grid, snapping, minimap and layout locking. Use Fit all for an overview. Narrow screens prioritize the first card when fitting everything would make text unreadable.

With the canvas focused, V selects, H pans, Space temporarily pans and plus/minus zoom. Shift+1 fits everything and Shift+2 focuses selection. Ctrl/Cmd+Z undoes layout changes and adding Shift redoes them. Escape clears selection or exits expanded mode. History holds 30 presentation changes. It cannot undo transport actions.

Coordinates, orientation, viewport and view preferences stay in this browser under the account, workspace and project key. Only final drag positions are saved. Layout storage has no authority over registry membership, synchronization, checkpoints or relationships. The Fastify layout endpoints do not provide live persistence. Clearing site data loses the personal layout.

Device controls act on the registered browser lab through its runtime manager. The inspector reads queue counts, inventory, recent push evidence and pull cursor from that lab. The comparison uses the first other registered device and applies only to the inventory captured at the indicated boundary. Studio links open separate tools. Scenario outcomes do not describe live network incidents.

Public monitoring reports API and database observations independently. Missing or stale evidence leaves connectivity unknown. Realtime is shown only with service evidence and represents wake-up signals. Links describe configured relationships. Lab runs do not establish activity on public service edges. No peer-to-peer links are supported.
