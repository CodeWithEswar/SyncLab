# ADR-0112: Automated Static Security Gate (`pnpm check:security`)

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 36 — Comprehensive Security & Privacy Hardening

## Context

Manual checklist reviews miss regressions such as new `public` tables created without `ENABLE ROW LEVEL SECURITY`, `SECURITY DEFINER` functions omitting `search_path`, or accidental dangerous JS sinks (`eval`, `dangerouslySetInnerHTML`, `shell: true`).

## Decision

Add `scripts/check-security.mjs` (`pnpm check:security`), stripping source comments to avoid false positives, validating every Supabase SQL migration table and `SECURITY DEFINER` function, and scanning `apps/web/dist` for secret patterns.

## Consequences

- Caught and remediated missing RLS on `public.dataset_templates` immediately in Phase 36.
- Runs cleanly offline alongside `pnpm check:boundaries` and `pnpm check:docs`.
