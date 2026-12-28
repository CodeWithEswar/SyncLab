# Conflict Resolution Engine & Reconciliation Audit Checklist

Execute whenever registering resolution strategies, modifying merge algorithms, changing resolution policies, or committing conflict resolutions.

- [ ] **RES-001 – RES-004:** Versioned strategies stay separate from detection; deterministic total order uses logical clocks + stable tie-breakers (never wall clock alone).
- [ ] **RES-005 – RES-007:** Authorization, schema validation, and authoritative domain constraints run again on commit.
- [ ] **RES-008 – RES-012:** Original operations/fingerprints untouched; previews never mutate; stale plans fail safely.
- [ ] **RES-013 – RES-017:** Stable `resolutionRequestId` idempotency; atomic commit of record + receipt + lifecycle + evidence.
- [ ] **RES-018 – RES-022:** Tombstones protected; missing base never fabricated; explicit operation deltas never inferred from snapshots.
- [ ] **RES-023 – RES-028:** Dependencies reevaluated; superseded ops retained; tenant isolation enforced; events emitted post-commit.
- [ ] **RES-029 – RES-035:** Zero arbitrary client executable code; policy versioned; financial amounts use integer minor units; unsupported strategies fail closed; no automatic claim of full convergence.
