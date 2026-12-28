# Deterministic Time Machine & Replay Audit Checklist

- [ ] Historical mode is prominently badged and disables live mutations (`TIME-001`, `TIME-017`).
- [ ] Recorded events and parent experiment histories remain strictly immutable after forking (`TIME-003`, `TIME-019`).
- [ ] Snapshot lookup uses binary search over ordered boundaries and verifies SHA-256 canonical checksums (`TIME-014`, `TIME-015`).
- [ ] Virtual time remains strictly isolated from `Date.now()` and auth expiry (`TIME-008`, `TIME-009`).
- [ ] Incompatible recording/engine format versions fail explicitly (`TIME-023`).
- [ ] Divergence search uses linear scan without assuming monotonicity.
- [ ] Breakpoints use bounded declarative predicates only — zero `eval`/`Function`.
- [ ] Replay sandbox blocks production transport adapters and external side effects (`TIME-002`, `TIME-022`).
- [ ] Accessible event-list table accompanies the timeline scrubber (`TIME-001`).
- [ ] Zero unresolved P0 or P1 findings (`TIME-030`).
