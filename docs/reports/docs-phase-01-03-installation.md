# SyncLab Docs — Phase 01.03 Report: Installation

**Status:** Complete (all commands, versions, env vars, Supabase configuration, migrations, and scripts verified against repository source; automated tests, production build, and static gates passed; fresh isolated clone & live Docker/Supabase startup not executed in this session)  
**Date:** 2026-12-30  
**Canonical Route:** `/docs/getting-started/installation`  
**Browser Title:** `Installation | SyncLab Docs`

## Repository Discovery Summary

- **GitHub repository:** `https://github.com/CodeWithEswar/SyncLab.git` (current authoring branch: `feat/phase-40-r5-editorial-landing`).
- **Runtime & package manager (`package.json`, `.github/workflows/ci.yml`):**
  - `Node.js >= 22.0.0 < 25.0.0` (CI uses Node `24`; local verified `v24.18.0`).
  - `pnpm >= 10.0.0` (`packageManager: pnpm@12.23.0`; local verified `12.23.0`). Only `pnpm` is documented (no unsupported npm/Yarn/Bun tabs).
- **Environment files & Zod schemas (`apps/web/src/env.ts`, `apps/api/src/env.ts`, `.env.example`):**
  - Web: `apps/web/.env.example` → `apps/web/.env.local` (`envPrefix: 'VITE_'` in `apps/web/vite.config.ts`). Public keys only (`VITE_APP_NAME`, `VITE_APP_URL`, `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`).
  - API: `apps/api/.env.example` → `apps/api/.env` (`NODE_ENV`, `HOST`, `PORT`, `LOG_LEVEL`, `TRUST_PROXY`, `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`, `CORS_ORIGINS`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, server-only `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `DATABASE_SSL`).
  - No real `.env` / `.env.local` values were read or exposed.
- **Supabase & database (`supabase/config.toml`, `supabase/migrations/`, `supabase/seed.sql`):**
  - Local config: `project_id = "synclab-local"`, API port `54321`, PostgreSQL 15 port `54322`, Auth `site_url = "http://localhost:5173"`, callbacks `http://localhost:5173/auth/callback` and `http://127.0.0.1:5173/auth/callback`.
  - 16 ordered SQL migrations under `supabase/migrations/` (`20261228123500_phase04_identity_and_security.sql` through `20261228270000_phase25_datasets_and_domains.sql`).
  - `supabase/seed.sql` is intentionally a synthetic no-op; rollback-safe SQL verification suites live under `supabase/tests/`.
- **Local persistence (`packages/sqlite-adapter/package.json`):** Uses `@sqlite.org/sqlite-wasm` (`^3.55.0-build1`) — no system SQLite daemon installation required.
- **Dev & build ports/endpoints (`apps/web/vite.config.ts`, `apps/api/src/app.ts`, `turbo.json`):**
  - Web: `127.0.0.1:5173` (`strictPort: true`), preview `4173`.
  - API: `127.0.0.1:4000`, health `/health`, readiness `/ready`.
  - `pnpm build` runs Turborepo with `dependsOn: ["^build"]`. During `vite` dev, `@synclab/ui` resolves live to `packages/ui/src/index.ts`.

## Implemented Files

- `apps/web/src/features/docs/pages/InstallationPage.tsx` — Complete source-verified installation guide reusing Phase 00.01 MDX primitives (`DocsContent`, `DocsSteps`, `DocsStep`, `DocsCallout`, `DocsTable` with unique `aria-label` landmarks, `Tabs` for PowerShell vs POSIX and Hosted vs Local Supabase, `CodeBlock`, `InlineCode`, `DocsLinkCard`, `DocsPagination`). Zero custom SVGs and no trailing `#` heading links.
- `apps/web/src/features/docs/DocsArticleView.tsx` — Routes `article.id === 'installation'` to `<InstallationPage />`.
- `apps/web/src/features/docs/docs-registry.ts` — Updated Installation description/keywords and added `'installation'` to `CUSTOM_COMPONENT_PAGES`.
- `apps/web/src/features/docs/docs-published.ts` — Synced Installation TOC headings (10 H2 sections).
- `docs/planning/documentation-roadmap.md` — Updated roadmap progress note (`110` destinations, `20` published, `87` planned, `3` external).
- `apps/web/src/__tests__/docs-portal.test.tsx` — Added Installation verification test (metadata, unique landmarks, Supabase `Tabs` switch, Previous/Next pagination, `axe-core`).

## Security Audit

- Explicitly warns against committing `.env`/`.env.local` files or placing `SUPABASE_SECRET_KEY`/`DATABASE_URL` in browser `VITE_*` variables.
- Never recommends disabling `ProtectedRoute`, RLS policies, environment validation, or lockfile integrity checks.
- Distinguishes public browser config from privileged server-only credentials.

## Quality Gates

| Gate                                                           | Status    | Evidence                                                                                                                      |
| :------------------------------------------------------------- | :-------- | :---------------------------------------------------------------------------------------------------------------------------- |
| Formatting (`prettier --write` on touched files)               | `PASS`    | Clean across all modified TSX/TS/MD files                                                                                     |
| ESLint (`@synclab/web` scoped)                                 | `PASS`    | `ESLINT=0` (0 errors, 0 warnings on touched files)                                                                            |
| TypeScript (`pnpm --filter @synclab/web typecheck`)            | `PASS`    | `TYPECHECK=0`                                                                                                                 |
| Unit & `axe-core` tests (`vitest run`)                         | `PASS`    | `docs-registry.test.ts` (5/5), `docs-mdx.test.tsx` (11/11), `docs-portal.test.tsx` (6/6) — **22/22 passed, 0 axe violations** |
| Production build (`pnpm --filter @synclab/web build`)          | `PASS`    | `BUILD=0` (`1m 12s`), `PREVIEW_COUNT=0`                                                                                       |
| Repo gates (`check:boundaries`, `check:exports`, `check:docs`) | `PASS`    | 15 packages, 603 source files, 340 markdown files, 372 internal links, 0 violations                                           |
| Fresh isolated clone & live Docker/Supabase startup            | `BLOCKED` | Not executed inside this session (existing dev environment preserved untouched)                                               |
| Live multi-viewport screenshots / Playwright audit             | `BLOCKED` | Not executed in this CLI session                                                                                              |

## Next Documentation Task

Next planned Getting Started destination in sequence: **Phase 01.04 — Project structure** (`/docs/getting-started/project-structure`).
