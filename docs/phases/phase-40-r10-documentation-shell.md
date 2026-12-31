# SyncLab — Phase 40-R10: Standalone Documentation Shell

## 1. Summary

Phase 40-R10 moves SyncLab documentation out of `ApplicationShell` into a dedicated, publicly accessible, Expo-inspired documentation shell (`DocsLayout`). It preserves 100% of the Phase 35 `DocsPortalPage` features (live Lamport clock playground, source-derived `@synclab/sdk` & `@synclab/react` API references, Guarantees & Limits, and Glossary) while adding multi-page documentation routing, a stationary CSS Grid three-panel desktop layout, independent article scrolling, `IntersectionObserver` scroll spy, public-only documentation search (`Ctrl+K`), and permanent `DOCUI-001`–`DOCUI-015` design governance.

## 2. Architecture Decision (Standalone Shell inside `apps/web`)

Discovery confirmed that the monorepo contains only `apps/api`, `apps/cli`, and `apps/web` — there is no `apps/docs` package and no Fumadocs, MDX, or Next.js dependencies installed.

Rather than introducing Next.js or a competing documentation app into the existing Vite workspace without an ADR:

- Documentation runs inside a dedicated top-level lazy-loaded `DocsLayout` route in `apps/web`, completely outside `ApplicationShell` and `<ProtectedRoute>`.
- Public docs reuse `@synclab/ui` (Phase 40-R8 zinc & black dark theme, functional blue focus/active indicators, Phase 40-R9 rounded shape system), Shiki `CodeBlock`, Hugeicons, and live workspace metadata (`@synclab/sdk`, `@synclab/react`, `@synclab/algorithms`).
- No private workspace engines, SQLite workers, synchronization coordinators, or authenticated Realtime subscriptions are mounted when visiting `/docs`.

## 3. Route Structure & Legacy Redirect

In `apps/web/src/app/router/createAppRouter.tsx`:

| Route                                   | Layout          | Access | Target                                                         |
| :-------------------------------------- | :-------------- | :----- | :------------------------------------------------------------- |
| `/docs`                                 | `DocsLayout`    | Public | `DocsPortalPage` (Docs Home & Algorithm Academy)               |
| `/docs/:section/:slug`                  | `DocsLayout`    | Public | `DocsArticleView` (source-derived article renderer)            |
| `/docs/*`                               | `DocsLayout`    | Public | Redirects to `/docs`                                           |
| `/w/:workspaceSlug/p/:projectSlug/docs` | Public redirect | Public | `<Navigate to="/docs" replace />` (outside `<ProtectedRoute>`) |

Moving `/w/:workspaceSlug/p/:projectSlug/docs` to the top-level public route prevents unauthenticated visitors following legacy documentation URLs from being bounced through `/auth/sign-in`.

### Validated Documentation Routes (`docs-registry.ts`)

- `/docs` — SyncLab Docs & Algorithm Academy
- `/docs/getting-started/quick-start` — Quick start
- `/docs/concepts/synchronization` — Synchronization
- `/docs/concepts/conflict-resolution` — Conflict resolution
- `/docs/sdk/typescript-sdk` — TypeScript SDK
- `/docs/cli/reference` — CLI reference
- `/docs/security/guarantees` — Guarantees & limits

## 4. Layout, Scroll Ownership & Interactive Controls

- **Stationary CSS Grid (`apps/web/src/features/docs/docs.css`):**
  - Shell height: `100dvh`, `grid-template-rows: var(--docs-header-height) minmax(0, 1fr)`, scoped strictly to `.docs-shell` (never applies global `overflow: hidden` to other routes).
  - Stationary header: `60px` (`3.75rem`).
  - Stationary left navigation sidebar (`>= 1024px`): `280px` (`17.5rem`), collapsible independently via `synclab-docs-sidebar-collapsed`.
  - Stationary right Table of Contents (`>= 1280px`): `248px` (`15.5rem`), replaced by a collapsible **On this page** control below `1280px`.
  - Independent scrolling on `.docs-sidebar`, `.docs-main`, and `.docs-toc` with `overscroll-behavior-y: contain`; `.docs-main` uses `scrollbar-gutter: stable` and `scrollbar-premium`.
  - Article reading width: `max-w-[56rem]`, body typography `1rem` / `1.7` line-height, `scroll-margin-top: 1.5rem` on `h2`/`h3`.
- **Table of Contents Scroll Spy (`DocsLayout.tsx`):** `IntersectionObserver` rooted at the article scroll container (`mainScrollRef`), with jsdom-safe `typeof root.scrollTo === 'function'` guards and `root.scrollTop` fallback for heading navigation, mount reset, and **Back to top**.
- **Responsive Mobile Drawer:** Auto-closes the mobile navigation `Sheet` when viewport matches `min-width: 1024px`.
- **Public Documentation Search (`DocsSearchDialog.tsx`):** `24px` dialog opened via `Ctrl+K` or the rounded search trigger, indexing only public documentation metadata and `@synclab/sdk` / `@synclab/react` registries with keyboard navigation and `Escape` dismissal.
- **Article View (`DocsArticleView.tsx`):** Breadcrumbs, rounded badges, **Copy page** (readable Markdown export without executable markup), **View source**, **Changelog**, heading anchors, Shiki `CodeBlock`, and Previous/Next navigation cards.

## 5. Production Build Artifacts (`apps/web/dist/assets`)

| Asset                         | Size (bytes) |
| :---------------------------- | -----------: |
| `DocsLayout-C_Jfvmke.css`     |          905 |
| `DocsArticleView-CUyuFc2R.js` |        4,788 |
| `docs-registry-CPpywzdq.js`   |       10,662 |
| `DocsPortalPage-M82Rf-rA.js`  |       13,840 |
| `DocsLayout-D_ZyMN7N.js`      |       18,042 |

## 6. Design Governance Updates

Added under `.agents/skills/synclab-design-system/` and indexed in `.agents/skills/synclab-design-system/SKILL.md`:

- `references/documentation-shell.md` (`DOCUI-001`–`DOCUI-015`)
- `references/mdx-components.md`
- `references/documentation-navigation.md`
- `references/documentation-typography.md`
- `references/documentation-code-blocks.md`
- `checklists/documentation-ui-audit.md`

## 7. Verification Gates

| Gate                                         | Command / Scope                                                                                                                                 |          Status          | Evidence                                                                                                                                     |
| :------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------: | :------------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting (test file)                       | `prettier --check apps/web/src/__tests__/docs-portal.test.tsx`                                                                                  |          `PASS`          | All matched files use Prettier code style                                                                                                    |
| ESLint (docs & router)                       | `pnpm --filter @synclab/web exec eslint src/features/docs/DocsLayout.tsx src/app/router/createAppRouter.tsx src/__tests__/docs-portal.test.tsx` |          `PASS`          | 0 errors (1 pre-existing `react-refresh` warning on `createAppRouter.tsx:84`)                                                                |
| Unit & a11y tests (`@synclab/web`)           | `pnpm --filter @synclab/web exec vitest run src/__tests__/docs-portal.test.tsx src/__tests__/app.test.tsx src/__tests__/landing-page.test.tsx`  |          `PASS`          | 32/32 passed (`docs-portal` 2/2 incl. standalone shell, article nav, search, legacy redirect, `axe-core`; `app` 15/15; `landing-page` 15/15) |
| Typecheck (`@synclab/web`)                   | `pnpm --filter @synclab/web typecheck`                                                                                                          |          `PASS`          | Passed earlier in this phase prior to test-only assertion edit                                                                               |
| Production build (`@synclab/web`)            | `pnpm --filter @synclab/web build`                                                                                                              |          `PASS`          | Produced standalone lazy docs chunks listed in Section 5                                                                                     |
| Package boundaries                           | `pnpm check:boundaries`                                                                                                                         |          `PASS`          | 15 workspace packages, 0 violations                                                                                                          |
| Shared package exports                       | `pnpm check:exports`                                                                                                                            |          `PASS`          | 579 source files across 12 packages                                                                                                          |
| Documentation integrity                      | `pnpm check:docs`                                                                                                                               |          `PASS`          | Re-run after adding this report                                                                                                              |
| Live screenshots (`320px–1920px`, 200% zoom) | Headless browser visual audit                                                                                                                   |        `BLOCKED`         | No live browser screenshot capture run in this environment                                                                                   |
| Pre-existing `@synclab/ui` failures          | `feedback/index.tsx` unused `Spinner` TS6133; `system-states.test.tsx` `[path]` multi-match                                                     | `BLOCKED / PRE-EXISTING` | Unrelated to Phase 40-R10; left untouched                                                                                                    |

## 8. Remaining Follow-Ups

- Optional future ADR if SyncLab later moves documentation to a dedicated standalone Fumadocs/MDX deployment (`apps/docs`) outside `apps/web`.
- Visual browser verification across `320px`, `390px`, `768px`, `1024px`, `1440px`, `1920px`, and 200% browser zoom in both light and dark themes.
- Resolve the pre-existing unused `Spinner` import in `packages/ui/src/components/feedback/index.tsx` and the pre-existing `packages/ui/tests/system-states.test.tsx` assertion failure in a dedicated maintenance task.

**No next phase was started automatically.**
