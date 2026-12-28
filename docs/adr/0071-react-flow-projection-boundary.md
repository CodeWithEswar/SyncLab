# ADR-0071: React Flow as Read-Through Projection of Domain State

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 22 — Premium Interactive Network Topology Playground

## Context

Interactive topology canvases become fragile and buggy when React Flow state becomes a second device registry or stores mutable runtime/database handles directly inside node objects.

## Decision

1. Install **`@xyflow/react`** (`13.1.0`) exclusively inside `@synclab/web`.
2. Keep graph models, `projectTopologyGraph()`, `BoundedTrafficEventBuffer`, layout validation, and `PresentationUndoStack` strictly framework-independent inside **`@synclab/core/src/topology/`** and **`@synclab/algorithms/src/graphs/topology-layout.ts`**.
3. React Flow node data contains immutable projected snapshots only — never SQLite handles, tokens, or mutable runtime references (`TOP-001`–`003`).
4. Project only real SyncLab architecture components (`virtual-device`, `transport-boundary`, `synchronization-api`, `authoritative-database`, `realtime-service`) — no fictional brokers or peer-to-peer links (`TOP-028`).

## Consequences

- Dragging, hiding, or undoing layout changes updates presentation coordinates only and never alters device identity or sync state (`TOP-004`, `TOP-005`, `TOP-011`).
- Non-canvas table controls remain synchronized with the exact same `VirtualDeviceRuntimeManager` (`TOP-022`).
