# SyncLab — Production Readiness Audit Checklist (Phase 38)

Use this checklist before approving a release candidate for Phase 39 deployment (`QA-001`–`QA-030`).

## 1. Automated Verification Evidence

- [ ] `pnpm check` passes (boundaries, docs, security, performance bundle budgets).
- [ ] `pnpm -r build`, `pnpm -r typecheck`, `pnpm -r lint`, `pnpm format:check`, and `pnpm audit --prod` pass.
- [ ] Full sequential test suite passes with exact recorded per-package counts.
- [ ] Property-based (`fast-check`) tests pass with recorded deterministic seeds.
- [ ] Real file-backed WAL SQLite three-device durability & duplicate-delivery test passes.
- [ ] Public packages (`@synclab/sdk`, `@synclab/cli`, `@synclab/react`) verified via `pack --dry-run` (zero secrets/private files).

## 2. Correctness, Security & Accessibility

- [ ] Zero unresolved `P0` or `P1` defects.
- [ ] Zero duplicate authoritative effects in idempotency & response-loss scenarios.
- [ ] Inventory (`>= 0`) and double-entry ledger balance invariants verified.
- [ ] Tenant isolation verified in caches, queues, SQLite scopes, and RLS policies.
- [ ] `axe-core` accessibility checks pass on all studio routes.

## 3. Honest External Blockers (Must Be Resolved Before Public Production Launch)

- [ ] Live PostgreSQL migration push & RLS verification (Phases 16–25).
- [ ] Real browser Playwright E2E across Chromium, Firefox, WebKit + OPFS SQLite WASM.
- [ ] OWASP ZAP DAST baseline against staging environment.
- [ ] `SECURITY.md` private disclosure email & repository license selection.
- [ ] Remote GitHub Actions CI run on final release candidate commit.
