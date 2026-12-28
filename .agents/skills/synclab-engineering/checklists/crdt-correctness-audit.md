# CRDT Correctness, Algebra & Security Audit Checklist

Execute whenever registering CRDT types, modifying merge/serialization code, persisting CRDT state, or updating CRDT UI.

- [ ] **CRDT-001 – CRDT-004:** Merge satisfies commutativity, associativity, idempotency; local ops are inflationary under partial order.
- [ ] **CRDT-005 – CRDT-009:** Unique replica ownership enforced; command-level idempotency separate from merge idempotency.
- [ ] **CRDT-010 – CRDT-013:** Complete internal metadata persisted & serialized (never projected value alone); unknown versions fail closed.
- [ ] **CRDT-014 – CRDT-018:** Auth/schema preserved; exact `bigint` decimal-string counters; HLC+replica+event total order on registers.
- [ ] **CRDT-019 – CRDT-022:** OR-Set preserves dot/removal sets so stale states never resurrect removed additions; no unsafe time-based GC.
- [ ] **CRDT-023 – CRDT-031:** Atomic SQLite/PG writes; zero echo loops; cross-tenant RLS; no arbitrary user code; bounded maps/sets.
- [ ] **CRDT-032 – CRDT-036:** Isolated laboratory; honest PBT disclaimer (finite tests ≠ formal proof); financial/inventory caveat documented.
