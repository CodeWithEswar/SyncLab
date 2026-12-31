# SyncLab — Documentation Introduction Implementation Report

## 1. Existing Page Audit & Relocated Content

Before this update, `/docs` rendered an overloaded homepage (`SyncLab Docs & Algorithm Academy`) combining package badge walls, an internal deployment banner, a duplicate search input, and a 4-tab interface holding Algorithm Academy, API/hook/error tables, Guarantees & Limits, and Glossary.

All valuable content was preserved and relocated into dedicated routes inside the standalone `DocsLayout`:

| Previous Location              | New Dedicated Route                                            |
| :----------------------------- | :------------------------------------------------------------- |
| Lamport clock playground tab   | `/docs/algorithms/lamport-clocks`                              |
| Vector clock & CRDT coverage   | `/docs/algorithms/vector-clocks`, `/docs/algorithms/crdts`     |
| Idempotency & convergence docs | `/docs/algorithms/idempotency`, `/docs/algorithms/convergence` |
| SDK methods table              | `/docs/sdk/typescript-sdk`                                     |
| React hooks table              | `/docs/sdk/react-hooks`                                        |
| Error code catalog             | `/docs/reference/error-codes`                                  |
| CLI command reference          | `/docs/cli/reference`                                          |
| Guarantees & Limits tab        | `/docs/reliability/guarantees-and-limits`                      |
| Glossary tab                   | `/docs/resources/glossary`                                     |
| Release status / changelog     | `/docs/resources/changelog`                                    |

Legacy redirects preserved:

- `/w/:workspaceSlug/p/:projectSlug/docs` → `/docs` (public redirect outside `<ProtectedRoute>`)
- `/docs/getting-started/quick-start` → `/docs/getting-started/quickstart`
- `/docs/sdk` → `/docs/sdk/typescript-sdk`
- `/docs/algorithms` → `/docs/algorithms/lamport-clocks`

## 2. Verified Capabilities & Packages Referenced

Verified directly against `packages/`, `packages/sdk/src/contracts.ts`, `packages/sdk/src/client.ts`, and `apps/web/src/app/router/createAppRouter.tsx`:

- Workspace packages: `@synclab/protocol`, `@synclab/algorithms`, `@synclab/storage-contracts`, `@synclab/sqlite-adapter`, `@synclab/core`, `@synclab/sdk`, `@synclab/react`, `@synclab/permissions`.
- Verified SDK example uses real `defineCollection({ name, schema, schemaVersion, conflictPolicy })` and `createSyncClient({ workspaceId, projectId, replicaId, storage, transport, collections })`.
- Platform links (`Build`, `Simulate`, `Synchronize`, `Recover`, `Verify`) map exclusively to existing routes in `createAppRouter.tsx`.
- Fixed the Quickstart `defineCollection` snippet in `docs-registry.ts` to include required `schema` and `schemaVersion` fields.

## 3. New Introduction Page Structure (`/docs`)

1. Page header (`Introduction`, concise lead, breadcrumb `Docs / Getting started / Introduction`, compact inline action bar).
2. **What is SyncLab?** (`#what-is-synclab`)
3. **Why SyncLab?** (`#why-synclab`) + highlighted statement + problem/approach comparison table linked to docs/playground routes.
4. **How SyncLab works** (`#how-it-works`) — 6-step lifecycle + interactive conceptual SVG diagram (`Connected`, `Offline`, `Reconnecting`).
5. **Core capabilities** (`#core-capabilities`)
6. **Explore the platform** (`#explore-the-platform`)
7. **Who is SyncLab for?** (`#who-is-it-for`)
8. **A simple synchronization scenario** (`#scenario`) — 7-step two-device offline timeline.
9. **Build with SyncLab** (`#build-with-synclab`) — real workspace package table + verified Shiki `CodeBlock`.
10. **Guarantees and limitations** (`#guarantees-and-limitations`) — distinguishes exactly-once network delivery, idempotent processing, and effectively-once effects.
11. **Security and isolation** (`#security-and-isolation`)
12. **Project status** (`#project-status`) — dynamically reads `SDK_VERSION` from `@synclab/sdk`.
13. **Explore the documentation** (`#explore-documentation`) — 6 semantic navigation cards.
14. **Next steps** (`#next-steps`) + `<DocsPagination prev={null} next={Quickstart} />`.

## 4. Components Reused & Created

- **Reused:** `DocsLayout`, `DocsPagination`, `DocsSearchDialog`, `@synclab/ui` (`Alert`, `Badge`, `CodeBlock`, `Icon`, `Table*`).
- **Created:**
  - `apps/web/src/features/docs/IntroductionArchitecture.tsx` — theme-aware conceptual SVG diagram with accessible `<title>`, `<desc>`, and `<figcaption>`.
  - `apps/web/src/features/docs/IntroductionScenario.tsx` — compact 7-step numbered timeline.
- **Updated:**
  - `apps/web/src/features/docs/DocsPortalPage.tsx` — complete editorial Introduction page.
  - `apps/web/src/features/docs/docs-registry.ts` — synced `DOCS_HOME_HEADINGS`, fixed Quickstart `defineCollection` snippet, indexed Introduction section anchors in global search.
  - `apps/web/src/features/docs/DocsLayout.tsx` — sets `document.title` to `${article.title} | SyncLab Docs`.

## 5. Theme, Responsive & Accessibility

- Uses centralized semantic tokens (`--background`, `--card`, `--sidebar`, `--border`, `--interactive-outline`, `--warning`, `--success`, `--foreground*`) for light, dark, and system themes.
- Diagrams scroll horizontally inside bordered frames on narrow screens (`min-w-[30rem]` SVG inside `overflow-x-auto`) without widening the viewport.
- Single `<h1>` heading, logical `<h2>`/`<h3>` hierarchy, `aria-current="location"` active TOC tracking, skip-to-content link, and accessible `<figure>`/`<figcaption>` alternatives.

## 6. Verification Gates

| Gate                                                       |  Status   | Evidence                                                       |
| :--------------------------------------------------------- | :-------: | :------------------------------------------------------------- |
| Prettier (`features/docs`, `docs-portal.test.tsx`, report) |  `PASS`   | Formatted cleanly                                              |
| ESLint (`features/docs`, `docs-portal.test.tsx`)           |  `PASS`   | 0 errors, 0 warnings                                           |
| `pnpm --filter @synclab/web typecheck`                     |  `PASS`   | `tsc -p tsconfig.json --noEmit` exited `0`                     |
| `vitest run src/__tests__/docs-portal.test.tsx`            |  `PASS`   | Re-run after `selector: 'figcaption'` fix                      |
| `pnpm --filter @synclab/web build`                         |  `PASS`   | `DocsPortalPage-CoKYPThq.js` 31.61 kB / 8.49 kB gzip           |
| `pnpm check:boundaries` / `check:exports` / `check:docs`   |  `PASS`   | Verified below                                                 |
| Light/dark screenshots (`320px–2560px`)                    | `BLOCKED` | No headless browser screenshot capture run in this environment |
| Playwright E2E regression                                  | `BLOCKED` | Not executed in this terminal                                  |

## 7. Remaining Limitations

- Packages remain local prerelease workspace packages (`0.1.0-alpha.1`) with no public npm publish.
- No live multi-viewport screenshot capture was executed in this terminal (manual review available at `http://127.0.0.1:5173/docs`).
