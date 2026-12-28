# Release Readiness Checklist

- [ ] All mandatory acceptance criteria for target phase/release are `PASS`.
- [ ] Zero unresolved P0 or P1 findings; P2 deferrals documented with approval.
- [ ] `pnpm install --frozen-lockfile`, `format:check`, `lint`, `typecheck`, `test`, and `build` pass.
- [ ] Dependency vulnerability audit reviewed and documented.
- [ ] Production environment variables documented and validated; no secrets in bundles/repo.
- [ ] Database migrations and rollback procedures reviewed (no unauthorized destructive steps).
- [ ] Health (`/health`), readiness (`/ready`), logging, and error handling verified.
- [ ] CI/CD permissions are least-privilege; local vs remote CI status reported separately.
- [ ] Changelog, README, known limitations, and operational recovery docs updated.
- [ ] Explicit human approval obtained before deployment, publishing, or infrastructure changes.
