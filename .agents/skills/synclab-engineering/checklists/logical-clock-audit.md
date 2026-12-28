# Distributed Logical Clock & Causality Audit Checklist

Execute whenever implementing or modifying logical clocks, causal metadata, protocol envelopes, version tracking, or causal visualizations.

- [ ] **CLK-001 – CLK-003:** Physical time never substitutes for causality; Lamport ordering never claimed as causal proof.
- [ ] **CLK-004 – CLK-006:** Vector comparison distinguishes `before`, `after`, `equal`, `concurrent`, and domain-level `unknown`/`incompatible`.
- [ ] **CLK-007 / CLK-008:** Stable replica identities; worker restarts do not mint new replicas; cloned/reset DBs do not reuse active counters.
- [ ] **CLK-009 / CLK-010:** Clock state persists atomically with durable mutations in SQLite and survives reopen/crash recovery.
- [ ] **CLK-011 / CLK-012:** Retries and duplicates preserve original immutable clock metadata without advancing counters.
- [ ] **CLK-013 – CLK-020:** Untrusted client clocks validated strictly (no dangerous keys, bounded replicas/counters/size, `bigint` decimal-string serialization, HLC regression & future-skew policy).
- [ ] **CLK-021 / CLK-022:** Server revisions and sync cursors stay separate from logical clocks; causal metadata never overwrites unresolved local edits.
- [ ] **CLK-023 / CLK-024:** Legacy operations handled explicitly as unavailable metadata (never fabricated zero vectors).
- [ ] **CLK-025 – CLK-029:** Deterministic tests, golden vectors, PBT invariants, isolated laboratories, and honest evidence-backed graphs.
- [ ] **CLK-030:** Logical clocks detect ordering/concurrency only — never auto-resolve financial or business conflicts.
