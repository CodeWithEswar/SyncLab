# Database Engineering Standards (PostgreSQL & SQLite)

## PostgreSQL & Supabase

- Maintain version-controlled SQL migrations under `supabase/migrations/`; never make undocumented production schema changes.
- Define explicit primary keys, foreign keys, check constraints, and unique constraints to enforce integrity in the database itself.
- Enforce tenant/workspace isolation across every exposed table. Enable and explicitly test Row Level Security (RLS) policies.
- Use least-privilege database roles. Keep Supabase service-role keys strictly server-side, treating service-role access as privileged with explicit server-side authorization checks.
- Wrap related writes in transactions. Implement idempotency receipts and mutation application atomically.
- Design indexes around actual query patterns; avoid speculative or redundant indexes and N+1 queries.
- Use bounded cursor/keyset or limit-offset pagination. Define retention and deletion policies for change logs, tombstones, and audit records.
- Prefer expand-and-contract migrations for existing data. Never execute destructive production migrations without explicit approval.

## SQLite (Browser WASM/OPFS & Node.js `better-sqlite3`)

- Isolate local databases per virtual device so simulated clients never share state accidentally.
- Run browser SQLite operations off the main UI thread (Web Worker + OPFS) where practical.
- Execute local record mutations and outbox enqueue writes inside a single transaction.
- Track explicit local schema versions with deterministic upgrade paths.
- Detect missing browser capabilities (e.g., OPFS/SharedArrayBuffer/COOP+COEP) and handle storage quota exhaustion explicitly.
- Never silently discard pending outbox operations. Define crash/interruption recovery behavior and document browser storage eviction limits.
