# ADR-0073: Bounded Traffic Event Buffering & Console Isolation

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 22 — Premium Interactive Network Topology Playground

## Context

High-frequency synchronization activity can easily freeze browser rendering or exhaust DOM/SVG memory if every event triggers unbounded console rows or permanent edge animations.

## Decision

1. Route all canvas traffic observations through **`BoundedTrafficEventBuffer`** (`maxSize = 150`, deduplication by `eventId`, explicit `droppedCount`) (`TOP-017`, `TOP-018`).
2. Keep edge animations disabled by default and never fabricate background requests for animation (`TOP-007`, `TOP-008`, `TOP-024`).
3. Pausing or clearing the live traffic console affects visualization only and never pauses device synchronization or deletes authoritative audit history.

## Consequences

- Canvas memory and DOM row count remain strictly bounded regardless of traffic volume.
- Dropping visual observations cannot lose authoritative operations or receipts.
