# ADR-0110: Source-Derived `/docs` Portal Inside Monorepo Shell

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 35 — Developer Documentation

## Context

Installing Next.js + Fumadocs requires online dependencies and introduces a second theme/layout stack while our monorepo is operating offline without deployment approval. Manually copying API tables creates documentation drift.

## Decision

1. Ship the searchable SyncLab Docs & Algorithm Academy at `/docs` inside `apps/web` reusing `@synclab/ui`, reading live registries directly from `@synclab/sdk`, `@synclab/react`, and `@synclab/algorithms` (`DOC-001`–`003`, `DOC-018`).
2. Add `scripts/check-docs.mjs` (`pnpm check:docs`) to verify required open-source files, internal links, and secret hygiene (`DOC-028`).
3. Defer standalone Next.js + Fumadocs `apps/docs` deployment until online package installation and hosting are approved (`DOC-029`).

## Consequences

- Zero documentation drift, zero untrusted MDX execution, fast offline build, and honest scope.
