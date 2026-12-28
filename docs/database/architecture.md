# SyncLab Database Architecture & Domain Map

## Overview

PostgreSQL (hosted on Supabase) is SyncLab's authoritative cloud store (`DB-001`). Local browser/Node SQLite persistence is deferred to Phase 07.

```mermaid
erDiagram
  workspaces ||--o{ workspace_members : has
  workspaces ||--o{ projects : owns
  projects ||--o| project_settings : configures
  projects ||--o{ devices : registers
  projects ||--o{ collections : organizes
  projects ||--|| project_change_cursors : serializes
  projects ||--o{ change_log : records
  projects ||--o{ failure_scenarios : defines
  collections ||--o{ records : stores
  records ||--o{ record_versions : snapshots
  records ||--o{ sync_conflicts : tracks
  collections ||--o{ sync_operations : scopes
  devices ||--o{ sync_checkpoints : tracks
  failure_scenarios ||--o{ simulation_runs : executes
  simulation_runs ||--o{ simulation_events : emits
  simulation_runs ||--o{ benchmark_results : measures
```

## Schema Regeneration

When Supabase CLI is connected to the live project:

```bash
supabase gen types typescript --project-id <project-id> > packages/database-types/src/generated/database.types.ts
```

Never manually diverge `database.types.ts` from `supabase/migrations/`.

## Connection Management & Pooling

- `@synclab/postgres-adapter` maintains a single shared `pg.Pool` (`maxPoolSize: 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 5000`, `statement_timeout: 10000`).
- TLS certificate verification defaults to `rejectUnauthorized: true`.
- When deploying behind Supabase transaction pooling (PgBouncer), disable prepared statements if incompatibility arises and size `maxPoolSize` conservatively for serverless/container concurrency limits.
- `apps/api` shuts down the pool cleanly inside Fastify's `onClose` hook.
