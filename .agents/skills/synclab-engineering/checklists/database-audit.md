# Database Audit Checklist

- [ ] Version-controlled migrations cover every PostgreSQL schema change (no manual drift).
- [ ] Primary keys, foreign keys, check constraints, and unique constraints enforce data integrity.
- [ ] Workspace isolation enforced and RLS enabled/tested on every exposed table.
- [ ] Least-privilege roles used; service-role operations explicitly authorized server-side.
- [ ] Related writes and idempotency receipts execute atomically in transactions.
- [ ] Indexes match actual query patterns; no N+1 queries or unbounded result sets.
- [ ] Retention/deletion policies defined for change logs, tombstones, and audit data.
- [ ] SQLite databases isolated per virtual device; local mutations + outbox writes are transactional.
- [ ] Local SQLite schema versioned; capability/quota/recovery limitations handled and documented.
- [ ] No destructive production migrations executed without explicit approval.
