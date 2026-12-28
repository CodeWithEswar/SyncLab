# Network Topology, Graph Integrity & Canvas Accessibility Audit Checklist

Use alongside [`topology-architecture.md`](../references/topology-architecture.md) (`TOP-001`–`TOP-030`).

## Projection & Integrity

- [ ] Node IDs derive from stable resource IDs + node kinds, never array indexes (`TOP-015`).
- [ ] Only real architecture nodes (`virtual-device`, `transport-boundary`, `synchronization-api`, `authoritative-database`, `realtime-service`) are projected (`TOP-028`).
- [ ] No dangling edges, duplicate IDs, non-finite coordinates, or cross-tenant references accepted (`TOP-012`, `TOP-013`).
- [ ] Dragging/hiding a node updates presentation metadata only; never deletes device DBs (`TOP-004`, `TOP-005`, `TOP-011`).

## Live Traffic & Backpressure

- [ ] Traffic events come from actual domain actions (never fake request loops, `TOP-007`, `TOP-008`).
- [ ] Visualization buffer is strictly bounded with omission counter (`TOP-017`, `TOP-018`).
- [ ] Pausing/clearing the console never pauses synchronization or deletes authoritative audit logs.
- [ ] Stale execution generations cannot overwrite current node status (`TOP-026`).

## Accessibility, Theme & Security

- [ ] Non-canvas accessible table provides equivalent essential controls (`TOP-022`).
- [ ] Fullscreen mode provides an accessible Exit button & `Escape` handling (`TOP-023`).
- [ ] Reduced-motion preference disables pulsing/edge animations (`TOP-024`).
- [ ] Imported topology layouts reject prototype keys, unknown resource refs, oversized counts, and non-finite coordinates (`TOP-013`, `TOP-014`).
- [ ] Layout persistence contains zero tokens, headers, or record payloads.
