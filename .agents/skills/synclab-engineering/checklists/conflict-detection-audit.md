# Conflict Detection & Evidence Integrity Audit Checklist

Execute whenever modifying diff algorithms, conflict classification, tombstones, schema checks, domain constraints, or conflict persistence/UI.

- [ ] **CON-001 / CON-002:** Detection never silently overwrites concurrent edits or executes automatic resolution.
- [ ] **CON-003 – CON-006:** Causal comparison respects domains; missing metadata is `unknown`; server revisions remain authoritative.
- [ ] **CON-007 – CON-010:** Operation IDs/fingerprints unchanged; base/local/remote versions preserved; missing base explicitly marked.
- [ ] **CON-011 – CON-013:** Deterministic dedup key (no volatile timestamps); atomic DB persistence; unique constraint enforced.
- [ ] **CON-014 – CON-016:** Pending ops preserved; conflicted ops excluded from retry loops; dependent ops blocked without blocking unrelated records.
- [ ] **CON-017 – CON-020:** Tombstones never resurrected; non-overlapping diffs marked merge candidates (`requiresValidation: true`); domain constraints authoritative.
- [ ] **CON-021 – CON-023:** Tenant-isolated RLS; client classifications untrusted; evidence bounded & privacy-safe.
- [ ] **CON-024 – CON-027:** Checkpoints safe; WAL durability across reopen; laboratories isolated from production state.
- [ ] **CON-028 – CON-030:** Complexity documented; all conflict types tested; detection never claims convergence/resolution.
