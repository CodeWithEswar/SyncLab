# SyncLab — Disaster Recovery & Operational Runbooks

> Status: Prepared documentation (`DEPLOY-017`, `DEPLOY-018`). Live staging restore drills remain `BLOCKED` until production/staging Supabase credentials and Docker infrastructure are provisioned.

## 1. API Outage / Corrupted Deployment

1. Confirm failure via `GET /health` (liveness) and `GET /ready` (readiness).
2. Verify whether the issue is a bad release vs database unavailability.
3. Roll back to the previous verified container image digest **only after verifying protocol and DB schema compatibility** (`DEPLOY-025`).
4. Note: Interrupted sync requests may yield unknown outcomes; clients recover safely via idempotent operation replay and receipt lookup (`OP_ID`).

## 2. Failed Database Migration

1. Stop deployment promotion immediately; do **not** force-cancel an active transactional migration without checking lock/transaction state.
2. Classify migration as reversible, forward-recoverable, or irreversible.
3. Apply a reviewed forward-fix migration whenever possible; restore from backup only if data corruption occurred and owner approves downtime.

## 3. Authoritative PostgreSQL Restore (Recovery-Epoch Safety)

A point-in-time restore may remove previously committed `idempotency_keys`, receipts, and `change_log` entries. **Never allow clients to blindly replay cached checkpoints after an older restore:**

1. Place API in maintenance mode (`GET /ready` returns `503`).
2. Restore backup into an **isolated** database first; verify schema version, row counts, RLS policies, and domain invariants (double-entry ledger balance, non-negative inventory).
3. Record a new stream recovery epoch / notify clients to re-bootstrap authoritative snapshots while preserving pending local outbox operations for explicit operator review.
4. Resume traffic only after owner sign-off and post-restore smoke verification.

## 4. Compromised Credentials / Secrets

1. Follow [`docs/security/incident-response.md`](../../docs/security/incident-response.md).
2. Rotate affected Supabase service-role, OAuth client secret, DB password, or CI token in provider console (never commit rotated values to git).
3. Invalidate active sessions where required and record sanitized incident timeline.

## 5. Offline Local Replica Recovery

Server backups **cannot** recover offline mutations that never reached the API. Never wipe a user's browser OPFS/SQLite database or clone active replica identities across multiple devices during troubleshooting.
