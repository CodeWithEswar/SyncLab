# SyncLab — Production Deployment & Release Governance (`DEPLOY-001`–`DEPLOY-030`)

This reference defines permanent deployment, container, environment separation, CI/CD, npm publishing, backup, and disaster recovery standards across SyncLab.

## Permanent Deployment Rules

- **DEPLOY-001:** Never deploy an unverified release candidate.
- **DEPLOY-002:** Separate development, automated test, preview, staging, and production environments.
- **DEPLOY-003:** Never commit credentials or `.env` files containing real secrets.
- **DEPLOY-004:** Never expose service-role, database, or OAuth client secrets to browser clients.
- **DEPLOY-005:** Use least-privilege infrastructure identities and CI/CD token permissions.
- **DEPLOY-006:** Validate every environment variable with Zod at startup; fail closed when invalid.
- **DEPLOY-007:** Use reproducible builds with `--frozen-lockfile`.
- **DEPLOY-008:** Pin supported Node.js LTS versions (`24.x` / `node:24-alpine`).
- **DEPLOY-009:** Preserve immutable release artifacts and manifests with SHA-256 digests.
- **DEPLOY-010:** Verify database migration compatibility (prefer expand-and-contract evolution).
- **DEPLOY-011:** Preserve pending offline operations during client/server upgrades.
- **DEPLOY-012:** Preserve immutable operation fingerprints and authoritative receipts.
- **DEPLOY-013:** Preserve RLS and tenant isolation across staging and production.
- **DEPLOY-014:** Require explicit owner approval before any public deployment.
- **DEPLOY-015:** Require explicit owner approval before any npm package publication.
- **DEPLOY-016:** Never perform unauthorized destructive database migrations.
- **DEPLOY-017:** Maintain documented and tested recovery procedures.
- **DEPLOY-018:** Never assume an untested backup is recoverable.
- **DEPLOY-019:** Protect CI/CD credentials with environment scoping; never expose secrets to untrusted PRs.
- **DEPLOY-020:** Enforce bounded container, API payload, rate-limit, and guest-playground resource limits.
- **DEPLOY-021:** Monitor actual production health (`GET /health` liveness vs `GET /ready` readiness).
- **DEPLOY-022:** Never fabricate uptime, deployment URLs, published versions, or backup drill outcomes.
- **DEPLOY-023:** Document infrastructure costs, quotas, and free-tier limitations before provisioning.
- **DEPLOY-024:** Avoid unnecessary complexity (no Kubernetes, Redis, or Kafka without measured need).
- **DEPLOY-025:** Verify rollback compatibility against current DB schema and protocol versions.
- **DEPLOY-026:** Preserve protocol compatibility ranges across rolling deployments.
- **DEPLOY-027:** Sanitize operational diagnostics and public health responses.
- **DEPLOY-028:** Never expose unrestricted shell, SQL, or admin execution in UI tooling.
- **DEPLOY-029:** Document operational limitations (including restore-epoch invalidation risks).
- **DEPLOY-030:** Zero unresolved `P0` or `P1` release-blocking defects before deployment approval.

## Authoritative Database Restore Warning

Restoring PostgreSQL to an earlier point-in-time snapshot may erase previously committed operation receipts and `change_log` entries. Clients MUST NOT blindly replay cached checkpoints against a restored database without advancing a recovery epoch / stream incarnation and reconciling pending local operations safely.
