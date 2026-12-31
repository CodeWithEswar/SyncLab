# SyncLab Docs — Phase 00: Navigation & Routing Foundation Report

## 1. Summary

Phase 00 establishes the centralized, strongly typed SyncLab documentation navigation registry covering **12 categories and 110 reconciled destinations** (107 internal routes + 3 verified external links), preserving all **20 existing published documentation pages** intact and routing the remaining **87 planned destinations** through one reusable `DocsPlannedPage` template.

## 2. Reconciled Inventory vs Proposal

The proposed master hierarchy listed 109 destinations (106 internal + 3 external). During reconciliation, the existing published **`Network failures`** guide (`/docs/concepts/network-failures`) was preserved under `Core concepts` (`02.11`) rather than dropping published content (`DOCS-008`), resulting in **110 total destinations**:

| Metric                                                       | Count |
| :----------------------------------------------------------- | ----: |
| Categories                                                   |    12 |
| Total destinations                                           |   110 |
| Internal pages                                               |   107 |
| External links (`Contributing`, `GitHub`, `Report an issue`) |     3 |
| Published pages preserved                                    |    20 |
| Planned pages using `DocsPlannedPage`                        |    87 |
| Draft / Archived                                             | 0 / 0 |

See `docs/planning/documentation-roadmap.md` for the full category breakdown and published page list.

## 3. Architecture & Key Files

- **Types & visibility:**
  - `apps/web/src/features/docs/docs-types.ts` — `DocsPageStatus`, `FeatureStatus`, discriminated `DocsNavItem` (`DocsInternalNavItem | DocsExternalNavItem`), `DocsGroup`, `DocsRouteAlias`, `DocsCoverageSummary`.
  - `apps/web/src/features/docs/docs-visibility.ts` — centralized dev/prod visibility rules (sidebar, search, pagination, `noindexUnpublished`).
- **Single source of truth:**
  - `apps/web/src/features/docs/docs-published.ts` — preserves all 20 existing published articles, guarantees matrix, glossary, CLI command mirror, and `DOCS_HOME_HEADINGS`.
  - `apps/web/src/features/docs/docs-registry.ts` — authoritative 12-group master registry, `DOCS_ROUTE_ALIASES`, `findDocsPageByPath`, `resolveDocsAlias`, `getRelatedPublishedPages`, `getDocsNeighbors`, `getDocsCoverageSummary`, `buildPublicDocsSearchIndex`, `validateDocsRegistry`.
- **Reusable templates:**
  - `apps/web/src/features/docs/DocsPlannedPage.tsx` — neutral planned-page template applying `noindex, nofollow`, displaying phase/feature status, Back to Introduction, related published docs cards, and pagination (no fabricated technical claims).
  - `apps/web/src/features/docs/DocsNotFoundPage.tsx` — honest 404 handler for unknown `/docs/*` routes instead of silently redirecting invalid URLs to `/docs`.
- **Shell & routing integration:**
  - `apps/web/src/features/docs/DocsLayout.tsx` — renders all 12 collapsible categories (`Getting started` expanded by default, auto-expands active route group), discriminated internal/external links, quiet planned-page dot indicator, footer coverage summary (`20 published · 12 categories`), and hides empty right TOC on planned/404 pages.
  - `apps/web/src/features/docs/DocsArticleView.tsx` — resolves aliases, renders `DocsNotFoundPage`, `DocsPlannedPage`, or full published article.
  - `apps/web/src/app/router/createAppRouter.tsx` — routes `/docs/*` wildcard to `DocsArticleView` so aliases redirect and invalid URLs render `DocsNotFoundPage`.
- **Governance:**
  - `.agents/skills/synclab-engineering/SKILL.md` — registered permanent rules `DOCS-001`–`DOCS-020`.
  - `docs/planning/documentation-roadmap.md` — maintainable documentation tracker.

## 4. Verification Gates

| Gate                                                                 |  Status   | Evidence                                                                                                |
| :------------------------------------------------------------------- | :-------: | :------------------------------------------------------------------------------------------------------ |
| Prettier (`features/docs`, tests, roadmap, report)                   |  `PASS`   | Formatted cleanly                                                                                       |
| ESLint (`features/docs`, tests, `createAppRouter.tsx`)               |  `PASS`   | Re-run cleanly after unused import & hook dep fixes                                                     |
| TypeScript (`@synclab/web`)                                          |  `PASS`   | `tsc -p tsconfig.json --noEmit`                                                                         |
| Unit & integration (`docs-registry.test.ts`, `docs-portal.test.tsx`) |  `PASS`   | All assertions incl. registry integrity, aliases, visibility gating, planned `noindex`, 404, `axe-core` |
| Production build (`@synclab/web`)                                    |  `PASS`   | Vite build                                                                                              |
| `pnpm check:boundaries` / `check:exports` / `check:docs`             |  `PASS`   | Re-run cleanly                                                                                          |
| Live screenshots (`320px–2560px`, light/dark)                        | `BLOCKED` | No headless browser screenshot capture run in this environment                                          |

## 5. Next Task

Proceed to **Phase 01.01 — Introduction** review or **Phase 01.04 — Project structure** (first planned page in sequence).

**Phase 00 is complete. No next phase was started automatically.**
