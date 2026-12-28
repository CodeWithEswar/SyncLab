# Database Architecture & Permanent Rules (`DB-001`–`DB-025`)

Authoritative cloud persistence governance for SyncLab. Load this reference whenever modifying schema, migrations, repositories, queries, transactions, indexes, storage adapters, or synchronization persistence.

Cross-references: [database.md](./database.md), [supabase-security.md](./supabase-security.md), [multi-tenancy.md](./multi-tenancy.md), [synchronization.md](./synchronization.md).

## Layering & Trust Boundaries

```text
apps/web (Graphite UI)
  -> apps/api (Fastify transport + Zod + AuthorizationService)
  -> Application use cases & domain services
  -> @synclab/storage-contracts (pure TS interfaces + Zod bounds + StorageError)
  -> @synclab/postgres-adapter (server-only pg pool, transactions, SQLSTATE mapper)
  -> Supabase PostgreSQL (RLS + composite FKs + atomic RPCs/transactions)
```

Browser bundles MUST NEVER import `@synclab/postgres-adapter`, `pg`, or any server database credentials.

## Permanent Database Rules

| Rule | Requirement |
| :--- | :--- |
| **DB-001** | PostgreSQL is the authoritative cloud persistence layer. |
| **DB-002** | Every schema modification requires a version-controlled SQL migration. |
| **DB-003** | Never edit an already-applied shared migration to conceal a new schema change. |
| **DB-004** | Every tenant-owned resource requires an authoritative `workspace_id`. |
| **DB-005** | Project-owned resources enforce consistent `(workspace_id, project_id)` ownership via composite foreign keys. |
| **DB-006** | Critical invariants are enforced by DB constraints or protected transactional operations. |
| **DB-007** | Related mutations must execute atomically inside one PostgreSQL transaction or RPC. |
| **DB-008** | Never expose privileged credentials (`SUPABASE_SECRET_KEY`, `DATABASE_URL`) to frontend code. |
| **DB-009** | All queries use strict parameterization — never interpolate untrusted input into SQL. |
| **DB-010** | Unknown `schema_version` / `protocol_version` values must fail safely. |
| **DB-011** | Database access follows least privilege (`revoke all`, explicit `grant`, column-level grants where appropriate). |
| **DB-012** | RLS policies are verified independently of API authorization. |
| **DB-013** | Never trust client-supplied ownership, revision, sequence, timestamp, or authorization fields. |
| **DB-014** | Synchronization ordering must never rely exclusively on wall-clock timestamps. |
| **DB-015** | Persistent change history must support deterministic, commit-safe incremental synchronization. |
| **DB-016** | Deletion obeys explicit tombstone, lifecycle, and retention policies. |
| **DB-017** | Idempotency guarantees document exact scope, fingerprint validation, and expiration window. |
| **DB-018** | Every database query and batch operation has bounded resource consumption (`LIMIT`, payload caps). |
| **DB-019** | Indexes correspond to measured or defined query patterns; avoid duplicate/redundant indexes. |
| **DB-020** | Never execute destructive migration, reset, or security tests against production data. |
| **DB-021** | Bound JSONB document sizes (`pg_column_size`) and avoid unbounded JSON aggregations. |
| **DB-022** | Never fabricate database health, capacity, replication, or query latency metrics. |
| **DB-023** | Translate PostgreSQL SQLSTATE errors into safe typed `StorageError` values (no raw SQL/stack leaks). |
| **DB-024** | Schema changes preserve backward compatibility (expand-and-contract) where existing data exists. |
| **DB-025** | Every new persistence module requires integrity, transaction, and cross-tenant security tests. |

## Authoritative Migration Workflow

- **Single source of truth:** Version-controlled SQL files in `supabase/migrations/`.
- Do **not** run competing ORM migration generators against the same schema.
- Generated types in `packages/database-types/src/generated/` mirror deployed migrations.
