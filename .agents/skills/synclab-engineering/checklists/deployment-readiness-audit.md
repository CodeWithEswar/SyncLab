# SyncLab — Deployment Readiness Audit Checklist (Phase 39)

Verify before requesting owner approval for public deployment or npm package publication (`DEPLOY-001`–`DEPLOY-030`).

## 1. Local Deployment Artifacts

- [ ] `infrastructure/docker/Dockerfile.api` uses pinned Node LTS, frozen lockfile, non-root `USER node`, zero embedded secrets, and `/health` check.
- [ ] `.dockerignore` excludes `.env*`, `node_modules`, `dist`, `.git`, and local SQLite files.
- [ ] `apps/web/vercel.json` configures SPA rewrites (excluding `/assets/*`), immutable asset caching, and security headers without blind COOP/COEP breaking Google OAuth.
- [ ] `.github/workflows/ci.yml` executes `check:boundaries`, `check:docs`, `check:security`, `check:perf`, and `npm pack --dry-run`.
- [ ] `pnpm release:manifest` produces a secret-free manifest with real git commit and artifact SHA-256 digest.

## 2. Explicit External Approvals & Blockers

- [ ] Owner approves hosting provider, domain, and INR/USD infrastructure budget.
- [ ] Owner authorizes live Supabase migration push (Phases 16–25) and staging RLS verification.
- [ ] Production Google OAuth Authorized Origins & Redirect URIs configured in Google Cloud + Supabase.
- [ ] Docker daemon image build, non-root runtime check, and container vulnerability scan executed.
- [ ] Backup and isolated restore drill executed (with recovery-epoch awareness).
- [ ] Separate explicit approval obtained before publishing `@synclab/sdk`, `@synclab/cli`, or `@synclab/react` to npm (after selecting license & removing `private: true`).
