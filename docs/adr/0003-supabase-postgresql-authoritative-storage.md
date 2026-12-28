# ADR-0003: Supabase PostgreSQL as Authoritative Storage

- **Status:** Accepted (Implementation deferred to database phase)
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `packages/postgres-adapter`, `packages/supabase-adapter`, `apps/api`

## Context

SyncLab requires a durable, transactional, relational source of truth supporting workspace isolation, Row Level Security (RLS), atomic idempotency receipts, ordered change logs, and managed Auth/Realtime integration.

## Decision

Adopt **Supabase PostgreSQL** (accessed via Drizzle ORM and version-controlled migrations under `supabase/migrations/`) as the authoritative server-side database, paired with Supabase Auth for identity.

## Alternatives Considered

1. **NoSQL document store:** Weaker transactional guarantees for atomic mutation + idempotency receipt + change-log writes.
2. **Self-hosted raw PostgreSQL + custom auth:** Higher operational/security burden without corresponding benefit for SyncLab's core goals.

## Consequences & Trade-Offs

- **Positive:** ACID transactions, strong constraints, RLS tenant isolation, mature tooling.
- **Negative / Risks:** Service-role keys carry full privileges and must remain strictly server-side behind explicit authorization checks.

## Verification Plan

Schema migrations, constraint checks, transactional idempotency tests, and negative cross-workspace RLS tests will be executed in the database phase.
