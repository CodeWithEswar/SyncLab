# SyncLab — Known Limitations & Technical Debt

- Browser OPFS/SQLite databases are origin-isolated but **not application-layer encrypted at rest**.
- PostgreSQL migrations for Phases 16–25 (including the `P36-RLS-01` fix on `public.dataset_templates`) exist locally only and have not yet been pushed to live Supabase.
- Real browser E2E (Playwright), Firefox/WebKit OPFS compatibility, Docker daemon image builds, OWASP ZAP DAST, StrykerJS mutation testing, and remote GitHub Actions CI remain unexecuted locally.
- Per-row Zod validation dominates `NodeSqliteAdapter.insertRecord()` runtime (`~60 ms` of `64.41 ms` per 2,000-row batch); intentionally retained to protect data integrity.
- Rate limiting in `@synclab/api` is process-local (sufficient for single-container portfolio hosting; distributed store required before horizontal scaling).
- No React Native or Android native SQLite adapter exists yet.
- Repository license and private security disclosure email remain reserved for the repository owner.
