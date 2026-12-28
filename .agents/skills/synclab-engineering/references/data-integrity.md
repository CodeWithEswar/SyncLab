# Database Integrity, Error Taxonomy & Retention

## SQLSTATE Error Classification (`DB-023`)

| PostgreSQL SQLSTATE | `DatabaseErrorCode` | Retryable | Safe Meaning |
| :--- | :--- | :---: | :--- |
| `08xxx` / `57P01`–`57P03` | `CONNECTION_UNAVAILABLE` | Yes | Database unreachable or shutting down |
| `40001` | `SERIALIZATION_FAILURE` | Yes | Concurrent serialization conflict |
| `40P01` | `DEADLOCK_DETECTED` | Yes | Transaction deadlock aborted |
| `57014` | `QUERY_TIMEOUT` | No | Statement exceeded timeout budget |
| `23505` | `UNIQUE_CONFLICT` | No | Unique constraint violated |
| `23503` | `FOREIGN_KEY_VIOLATION` | No | Invalid or cross-tenant parent reference |
| `23514` / `23502` / `22P02` | `CONSTRAINT_VIOLATION` | No | Domain check, not-null, or syntax/type invariant failed |
| `42501` | `AUTHORIZATION_DENIED` | No | Insufficient privilege or RLS denial |
| `42P01` / `42703` | `SCHEMA_INCOMPATIBLE` | No | Missing table/column (migration drift) |
| `P0002` | `RESOURCE_NOT_FOUND` | No | Expected entity not found |
| Other | `UNKNOWN_DATABASE_ERROR` | No | Unclassified failure (never expose raw SQL) |

## Retention & Backup Rules

- Never delete `change_log` entries or tombstones solely by age without checking device checkpoints and triggering a documented full-resynchronization fallback (`DB-016`).
- Never claim permanent exactly-once deduplication when `idempotency_keys` have an `expires_at` horizon (`DB-017`).
- Never claim point-in-time recovery (PITR) or verified backups unless enabled and validated by a real restore test on the deployed Supabase plan.
- Detailed domain retention matrix lives in [`docs/database/retention-and-recovery.md`](../../../../docs/database/retention-and-recovery.md).
