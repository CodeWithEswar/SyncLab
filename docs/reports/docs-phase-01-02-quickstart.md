# SyncLab Docs — Phase 01.02 Report: Quickstart

**Status:** Complete (verified against repository source code, automated unit/accessibility tests, and static gates; live browser walkthrough & multi-viewport screenshots blocked in CLI-only environment)  
**Date:** 2026-12-30  
**Canonical Route:** `/docs/getting-started/quickstart` (alias `/docs/getting-started/quick-start`)  
**Browser Title:** `Quickstart | SyncLab Docs`

## Existing Quickstart Audit

Prior to Phase 01.02, `/docs/getting-started/quickstart` was an SDK-first placeholder snippet (`createSyncClient` / `defineCollection`) rather than an actionable onboarding workflow through SyncLab's interactive simulator.

## Verified Onboarding Workflow (Source-Audited)

Every label, route, and guarantee documented in `QuickstartPage.tsx` was verified against actual repository source:

| Step                  | Verified Route                                             | Verified Controls & Behavior                                                                                                                                                                                                                                                                                                                                                   |
| :-------------------- | :--------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in / Guest entry | `/auth/sign-in` (`SignInPage.tsx`)                         | **Continue as guest** (local isolated mode, no account needed) or **Sign in with Google** (when Supabase OAuth is configured). Lands on `/overview` or validated `returnTo`.                                                                                                                                                                                                   |
| Workspaces            | `/workspaces` → `/workspaces/new` (`NewWorkspacePage.tsx`) | Cloud workspaces require authentication (**Workspace name**, **Slug**, **Description**, **Team workspace** / **Personal workspace**). Simulation studios run in isolated in-memory sandboxes without signing in.                                                                                                                                                               |
| Device Studio         | `/devices` (`DeviceStudioPage.tsx`)                        | Pre-seeded replicas: **Device Alpha** (desktop, `running`, `enabled`), **Device Beta** (laptop, `running`, `enabled`), **Device Gamma** (mobile, `running`, `isolated`). Controls: **Register device**, **Add record**, **Isolate** / **Enable transport**, **Sync now** (manual), **Pause** / **Start**, **Stop**, **Clone**. Tabs: **Devices**, **Templates**, **Activity**. |
| Operation inspection  | `/sync`, `/operations`                                     | Referenced for full `operationId`, SHA-256 request fingerprints, lost-response receipt replay, and trace inspection.                                                                                                                                                                                                                                                           |
| Local dev server      | `package.json` / `apps/web`                                | No public hosted demo exists; started locally via `pnpm --filter @synclab/web dev` (`http://localhost:5173`).                                                                                                                                                                                                                                                                  |

## Implemented Files

- `apps/web/src/features/docs/pages/QuickstartPage.tsx` — Application-first Quickstart built exclusively on Phase 00.01 MDX components (`DocsContent`, `DocsSteps`, `DocsStep`, `DocsCallout`, `DocsTable`, `DocsLinkCard`, `CodeBlock`, `InlineCode`, `DocsPagination`). Zero custom SVG illustrations.
- `apps/web/src/features/docs/DocsArticleView.tsx` — Routes `article.id === 'quickstart'` to `<QuickstartPage />` inside the shared `DocsLayout` shell.
- `apps/web/src/features/docs/docs-registry.ts` — Updated Quickstart metadata (`featureStatus: 'implemented'`, description, search keywords) and added `CUSTOM_COMPONENT_PAGES = new Set(['introduction', 'quickstart'])` for `validateDocsRegistry()`.
- `apps/web/src/features/docs/docs-published.ts` — Synced Quickstart TOC headings and `sourceFile` (`apps/web/src/features/devices/DeviceStudioPage.tsx`).
- `apps/web/src/features/docs/mdx/mdx-components.tsx` & `DocsPortalPage.tsx` — **P2 accessibility fix caught by `axe-core`:** Added `aria-label` pass-through on `DocsTable` and supplied unique landmark labels (`Quickstart verification results`, `Quickstart troubleshooting`, `Engineering problems and SyncLab approaches`, `SyncLab workspace packages`) to resolve `landmark-unique` violations on pages with multiple tables.
- `docs/planning/documentation-roadmap.md` — Updated roadmap progress note (total remains `110` destinations, `20` published, `87` planned, `3` external).
- `apps/web/src/__tests__/docs-portal.test.tsx` — Added end-to-end Quickstart rendering, Shiki command check, verified UI labels, unique table region checks, Previous/Next pagination, and `axe-core` assertion.

## Honest Scope & Limitations

- Device Studio holds replica state **in browser memory** for isolation; refreshing resets the lab session.
- Device Studio synchronization is **manual** (**Sync now**); restoring transport alone does not auto-drain `Outbox`.
- Attempting **Sync now** while `transport: isolated` blocks with `DEV-020` (**Action blocked**).
- No fabricated screenshots, hosted demo URLs, credentials, or exactly-once / immediate-consistency claims are included.

## Quality Gates

| Gate                                                           | Status    | Evidence                                                                                                                                                |
| :------------------------------------------------------------- | :-------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Formatting (`prettier --write` on touched files)               | `PASS`    | Clean across all modified TSX/TS/MD files                                                                                                               |
| ESLint (`@synclab/web` scoped)                                 | `PASS`    | `ESLINT=0` (0 errors; 2 expected `react-refresh` warnings in `mdx-components.tsx`)                                                                      |
| TypeScript (`pnpm --filter @synclab/web typecheck`)            | `PASS`    | `TYPECHECK=0`                                                                                                                                           |
| Unit & `axe-core` tests (`vitest run`)                         | `PASS`    | `docs-registry.test.ts` (5/5), `docs-mdx.test.tsx` (11/11), `docs-portal.test.tsx` (5/5) — **21/21 passed, 0 axe violations**                           |
| Production build (`pnpm --filter @synclab/web build`)          | `PASS`    | `BUILD=0` (`51.94s`), `PREVIEW_COUNT=0` (ran before the 2-line `aria-label` table landmark patch; `eslint`, `typecheck`, and all 21 tests re-ran after) |
| Repo gates (`check:boundaries`, `check:exports`, `check:docs`) | `PASS`    | 15 packages, 602 source files, 340 markdown files, 372 internal links, 0 violations                                                                     |
| Live interactive E2E walkthrough / Playwright screenshots      | `BLOCKED` | No headless Playwright / authenticated OAuth session executed in this CLI session                                                                       |

## Next Documentation Task

Phase 01.03 (`Installation`) is already published; the next planned Getting Started destination in sequence is **Phase 01.04 — Project structure** (`/docs/getting-started/project-structure`), followed by **Phase 01.05 — Your first simulation**.
