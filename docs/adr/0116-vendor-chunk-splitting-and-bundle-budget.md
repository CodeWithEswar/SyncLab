# ADR 0116: Vendor Chunk Splitting and Automated Bundle Budget Gate

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 37 (Performance Engineering)

## Context

Baseline Phase 36 production builds bundled `@supabase/supabase-js`, `zod`, `@tanstack/react-query`, and React runtime code into a single `862.45 kB` raw (`251.66 kB` gzip) initial `index-*.js` entry chunk, forcing clients to re-download stable vendor code on every application edit.

## Decision

Configure exact path-bounded `manualChunks` in `apps/web/vite.config.ts` (separating `react-vendor`, `motion-vendor`, `supabase-vendor`, `query-vendor`, and `validation-vendor` while excluding `@xyflow/` so React Flow remains lazily split) and enforce a `220 kB` gzipped initial-entry budget via `scripts/check-performance.mjs` (`pnpm check:perf`).

## Consequences

- Initial entry chunk dropped from `862.45 kB` raw / `251.66 kB` gz to **`306.73 kB` raw / `92.26 kB` gz** (**−64.4% raw / −63.3% gz**), zero circular-chunk warnings.
- Trade-off: total cold asset bytes shifted slightly (`2184.73 kB` → `2188.88 kB` raw; `671.28 kB` → `672.18 kB` gz, `+0.19%`) in exchange for long-term vendor HTTP caching across deploys.
