# Data Retention, Tombstones & Backup Readiness

## Retention & Lifecycle Matrix (`DB-016`, `DB-017`)

| Table / Entity               | Retention Policy                                                                      | Deletion / Compaction Implications                                             | Enforcement Status                         |
| :--------------------------- | :------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------- | :----------------------------------------- |
| `records` (active)           | Indefinite while active                                                               | Managed via tombstone (`deleted_at`) on delete                                 | Schema ready (mutation protocol Phase 08+) |
| `records` (tombstones)       | Retain until all active checkpoints pass deletion `sequence` or full resync is forced | Premature purge causes deleted records to resurrect on stale devices           | Documented; compaction deferred            |
| `record_versions`            | Full snapshot per revision; retain for active replay/audit window                     | Storage grows linearly with mutations × payload size (`<= 64 KiB`)             | Schema ready (retention job deferred)      |
| `change_log`                 | Must outlive slowest supported offline device window                                  | Purging below a device checkpoint requires full snapshot resync                | Schema ready (compaction deferred)         |
| `sync_operations`            | Operational ledger retained with project                                              | Never claim permanent history if pruned later                                  | Schema ready                               |
| `idempotency_keys`           | Explicit `expires_at` horizon (`CHECK (expires_at > created_at)`)                     | Deduplication applies **only** before `expires_at` (not infinite exactly-once) | Schema ready (cleanup job deferred)        |
| `sync_conflicts`             | Open conflicts retained indefinitely; resolved retained for audit                     | `CHECK` enforces `resolved_at` consistency with `status`                       | Schema ready                               |
| `simulation_runs` / `events` | Retained with project; bounded JSONB caps                                             | Separate `virtual_time_ms` from wall-clock `recorded_at`                       | Schema ready                               |
| `benchmark_results`          | Retained with explicit methodology/environment metadata                               | Never store fabricated numbers                                                 | Schema ready                               |
| `workspace_audit_events`     | Project/workspace governance history (target 90+ days)                                | Append-only for backend; zero client writes                                    | Active (cleanup deferred)                  |

## Backup & Recovery Readiness

- **Current status:** No automated backup restore test has been executed yet. Do **not** claim verified backups or point-in-time recovery (PITR) until enabled and restore-tested on the target Supabase plan.
- **Plan dependency:** Supabase Free tier does not include PITR; daily automated backups / PITR require appropriate plan configuration (not provisioned in this phase to avoid unauthorized cost).
- **Migration recovery:** Forward-fix migrations are preferred; down migrations never replace tested backups.
- **Security:** Keep database dumps and exported private tenant data strictly encrypted and outside git.
