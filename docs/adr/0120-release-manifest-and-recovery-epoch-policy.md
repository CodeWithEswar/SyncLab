# ADR 0120: Secret-Free Release Manifest & Database Restore Recovery-Epoch Policy

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 39 (Production Deployment & Release Engineering)

## Context

Promoting releases requires verifiable artifact digests without embedding credentials, and restoring an older PostgreSQL backup risks silently erasing previously committed idempotency receipts and `change_log` entries.

## Decision

Generate secret-free JSON release manifests via `scripts/generate-release-manifest.mjs` (`pnpm release:manifest`) recording git commit, Node version, package versions, migration count, and SHA-256 digests of built artifacts. Document mandatory recovery-epoch isolation in `infrastructure/runbooks/disaster-recovery.md` before accepting client replays after any authoritative DB restore.

## Consequences

- Honest separation between `prepared_local_not_deployed` artifacts and approved live production deployments (`DEPLOY-014`, `DEPLOY-015`, `DEPLOY-022`).
