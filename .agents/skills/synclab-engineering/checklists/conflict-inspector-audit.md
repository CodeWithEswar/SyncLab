# Conflict Inspector & Visual Merge Audit Checklist

- [ ] Evidence snapshots are immutable; missing base never substituted with current authoritative record (`INS-001`, `INS-003`, `INS-004`).
- [ ] Redacted fields are explicitly marked `redacted`, never treated as deleted (`INS-027`).
- [ ] Structural diff ignores property order and distinguishes missing vs `null` (`INS-005`, `INS-006`).
- [ ] Parent-child path overlaps (e.g. `/address` vs `/address/city`) detected accurately (`INS-007`).
- [ ] Myers text diff bounds input size and flags truncation honestly (`INS-009`, `INS-028`).
- [ ] Previews perform zero durable writes and validate `expectedAuthoritativeRevision` (`INS-011`, `INS-014`, `INS-015`).
- [ ] Draft undo/redo operates purely on transient draft state and never reverts committed history.
- [ ] Generic merge controls blocked for posted financial ledger entries, arbitrary inventory balance overwrites, and CRDT metadata (`INS-024`–`INS-026`).
- [ ] Bulk planner evaluates every conflict independently and flags overlapping records (`INS-022`).
- [ ] Every graph/diff exposes accessible non-color indicators and table alternatives (`INS-029`).
- [ ] Zero unresolved P0 or P1 findings (`INS-031`).
