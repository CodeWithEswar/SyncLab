# ADR-0072: Deterministic Layered & Radial Graph Layouts Without Extra Layout Libraries

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 22 — Premium Interactive Network Topology Playground

## Context

SyncLab's real architecture topology has a clean 4-layer DAG (`virtual-device` → `transport-boundary` → `synchronization-api` / `realtime-service` → `authoritative-database`). Adding heavy external layout packages (ELK/Dagre) would increase bundle size unnecessarily.

## Decision

Implement deterministic zero-dependency `computeDeterministicLayout()` supporting `manual`, `layered-horizontal`, `layered-vertical`, and `radial` modes inside `@synclab/algorithms/src/graphs/topology-layout.ts` (`TOP-027`). Sort nodes strictly by `(layer, UTF-16 id)` and preserve user-pinned coordinates.

## Consequences

- Zero extra runtime bundle dependencies.
- Identical input sets always produce identical coordinates regardless of retrieval order (verified with `fast-check` PBT).
- Automatic layout runs only on explicit user action, never after every sync event.
