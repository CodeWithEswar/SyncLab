# Mutation Integrity & Outbox Atomicity Audit Checklist

- [ ] Record write, `local_record_versions` row, `local_sequence`, and `local_outbox` row execute in ONE transaction.
- [ ] Pre-commit failures verified across fault-injection points (zero partial rows).
- [ ] Post-commit response loss returns `unknown-outcome` and recovers via `operationId` lookup.
- [ ] Duplicate `operationId` returns prior committed result if fingerprint matches, or rejects `OPERATION_ID_REUSED`.
- [ ] `localRevision` increments locally; `serverRevision` never mutated locally.
- [ ] `predecessorOperationId` links sequential offline mutations on the same record.
- [ ] Deletes create tombstones (`deleted_at`) hidden from ordinary active queries.
- [ ] Collection schema validation rejects unknown/invalid fields without `eval` or arbitrary JS.
- [ ] Local authorization reuses `@synclab/permissions` (no competing RBAC system).
- [ ] Reactive event listeners fire only post-commit; listener errors never undo commits.
- [ ] No fake cloud-sync success indicators shown for pending local mutations.
