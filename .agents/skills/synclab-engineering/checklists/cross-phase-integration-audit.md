# Bidirectional Sync & Cross-Phase Integration Audit Checklist

Use on Phase 12 and every subsequent phase (`INT-001`–`018`, `PULL-001`–`025`).

- [ ] Phase 01–N integration matrix documents real status (`VERIFIED` / `PARTIALLY IMPLEMENTED` / `BROKEN` / `MISSING` / `BLOCKED` / `NOT APPLICABLE`).
- [ ] Zero duplicate auth systems, database adapters, theme systems, or sync coordinators (`INT-003`).
- [ ] Pull endpoint enforces verified auth, active workspace membership, tenant-scoped cursor format, and bounded page size (`PULL-003`, `PULL-004`).
- [ ] Change-stream sequence allocator prevents commit-order skipping under concurrent writers (`PULL-005`).
- [ ] Remote change application, inbox record, conflict evidence, and checkpoint advancement commit in ONE SQLite transaction (`PULL-007`, `PULL-008`).
- [ ] Remote application never writes outgoing `local_outbox` rows (`PULL-012`).
- [ ] Pending local edits survive newer authoritative remote updates and tombstones (`PULL-011`, `PULL-017`).
- [ ] `executionGeneration` invalidates obsolete async responses after account/workspace/project/device switch (`INT-010`).
- [ ] Snapshot bootstrap stages consistently and preserves pending outbox operations on resync (`PULL-014`, `PULL-016`).
- [ ] Realtime wake-ups coalesce into bounded pulls and never mutate records directly (`PULL-002`, `PULL-024`).
- [ ] Push acknowledgements never advance pull checkpoints (`PULL-013`).
- [ ] All previous-phase regression tests remain green (`INT-013`).
