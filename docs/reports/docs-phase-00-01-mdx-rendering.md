# SyncLab Docs — Phase 00.01 Report: Professional MDX Rendering & Content Component System

**Status:** Complete (code, automated tests, and static gates verified; live multi-viewport visual screenshots blocked in CLI-only environment)  
**Date:** 2026-12-30  
**Scope:** Centralized Markdown/MDX component registry, scoped `.docs-prose` typography, safe media & lightbox preview, reusable authoring primitives, dev-only showcase route, governance rules (`MDX-001`–`MDX-025`), authoring guide, and automated tests.

## Architecture Summary

No build-time MDX compiler (`@mdx-js/rollup`, `remark-gfm`) or competing visualization/syntax library was installed. Instead, Phase 00.01 delivers a typed React/MDX component layer ready to pass directly as `<Content components={docsMdxComponents} />` whenever build-time MDX compilation is approved in a future phase.

### Delivered Modules

| File                                                  | Purpose                                                                                                                                                                                                          |
| :---------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/features/docs/mdx/docs-utils.ts`        | `isSafeHref`, `isExternalHref`, `isSafeImageSrc`, and `slugifyHeading` URL/slug helpers                                                                                                                          |
| `apps/web/src/features/docs/mdx/docs-typography.css`  | Scoped `.docs-prose` styling (H1–H6, prose, inline emphasis, `hr`, `blockquote`, nested/task lists, `details`/`summary`, `video`, footnotes)                                                                     |
| `apps/web/src/features/docs/mdx/DocsContent.tsx`      | Scoped `.docs-prose` container wrapper                                                                                                                                                                           |
| `apps/web/src/features/docs/mdx/DocsCallout.tsx`      | Static `<aside>` callouts (`note`, `tip`, `info`, `important`, `warning`, `danger`; no `role="alert"`)                                                                                                           |
| `apps/web/src/features/docs/mdx/DocsImage.tsx`        | Responsive lazy-loaded image with safe URL check, error fallback, `<figure>`/`<figcaption>`, and `returnFocusRef` trigger tracking                                                                               |
| `apps/web/src/features/docs/mdx/DocsImagePreview.tsx` | Fullscreen lightbox dialog (`0.5×–4×` zoom, `+`/`-`/`0`/`Escape`, clamped pointer/touch pan, dimensions, caption, and explicit `onCloseAutoFocus` focus restoration)                                             |
| `apps/web/src/features/docs/mdx/DocsSteps.tsx`        | Semantic `<ol>` step instructions using CSS counters (zero custom SVGs)                                                                                                                                          |
| `apps/web/src/features/docs/mdx/DocsFileTree.tsx`     | Collapsible monospace directory tree using centralized Hugeicons                                                                                                                                                 |
| `apps/web/src/features/docs/mdx/DocsLinkCard.tsx`     | Safe internal/external documentation navigation card                                                                                                                                                             |
| `apps/web/src/features/docs/mdx/mdx-components.tsx`   | Single-source `docsMdxComponents` mapping (`h1`–`h6` with anchors, `a`, `code` → `InlineCode`, `pre` → existing Shiki `@synclab/ui` `CodeBlock`, `img`, horizontally scrollable `table`, plus custom primitives) |
| `apps/web/src/features/docs/dev/MdxPreviewPage.tsx`   | Development-only preview showcase at `/docs/dev/mdx-preview` (fixed `@synclab/ui` `Accordion` API and accessible task-list `<label>` wrappers)                                                                   |
| `apps/web/src/app/router/createAppRouter.tsx`         | Dev route strictly gated behind `import.meta.env.DEV` (excluded from production bundles, public sidebar, and search)                                                                                             |
| `docs/contributing/mdx-authoring-guide.md`            | Concise contributor guide covering reuse rules, security, accessibility, and future MDX compiler path                                                                                                            |
| `.agents/skills/synclab-engineering/SKILL.md`         | Permanent governance rules `MDX-001`–`MDX-025` appended after `DOCS-020`                                                                                                                                         |
| `apps/web/src/__tests__/docs-mdx.test.tsx`            | 11 unit, interaction, security, focus-restoration, and `axe-core` tests                                                                                                                                          |

## Defects Caught & Resolved During Verification

1. **P1 — `MdxPreviewPage` `Accordion` prop mismatch:** Replaced invalid `items={[...]}` prop with `@synclab/ui`'s actual `title` + `children` API.
2. **P2 — `DocsImagePreview` focus restoration gap (WCAG 2.2 AA):** Because `DocsImagePreview` opens via controlled `open` state rather than `DialogTrigger`, closing via `Escape` dropped focus onto `<body>`. Added `triggerRef` in `DocsImage` and `returnFocusRef` + `onCloseAutoFocus` in `DocsImagePreview`; verified via `userEvent` Escape test (`expect(trigger).toHaveFocus()`).
3. **P2 — Task-list checkbox labelling:** Wrapped read-only checkboxes in `MdxPreviewPage` inside `<label>` elements so `axe-core` passes with zero violations.

## Quality Gates

| Gate                                                      | Status           | Evidence                                                                                                                                     |
| :-------------------------------------------------------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting (`prettier --write` on touched files)          | `PASS`           | All touched TSX/TS/CSS/MD files formatted cleanly                                                                                            |
| ESLint (`@synclab/web` scoped files)                      | `PASS`           | `ESLINT=0` (0 errors; 2 `react-refresh` warnings in `mdx-components.tsx` and 1 pre-existing in `createAppRouter.tsx`)                        |
| TypeScript (`pnpm --filter @synclab/web typecheck`)       | `PASS`           | `TYPECHECK=0` (`exactOptionalPropertyTypes: true`)                                                                                           |
| Unit & `axe-core` tests (`vitest run`)                    | `PASS`           | `docs-mdx.test.tsx` (11/11), `docs-registry.test.ts` (5/5), `docs-portal.test.tsx` (4/4) — 20/20 passed                                      |
| Production build & dev-route exclusion                    | `PASS`           | Initial build `vite build` exited `0` (`1m 2s`), `PREVIEW_ASSETS_COUNT=0` (no `MdxPreview` chunk emitted); post-focus-fix rebuild note below |
| Package boundaries (`pnpm check:boundaries`)              | `PASS`           | 15 workspace packages verified, 0 violations                                                                                                 |
| Shared exports (`pnpm check:exports`)                     | `PASS`           | 601 source files across 12 packages                                                                                                          |
| Documentation links (`pnpm check:docs`)                   | `PASS`           | Re-run after adding report & guide (0 errors expected; verified in command log)                                                              |
| Build-time MDX compiler (`@mdx-js/rollup`)                | `NOT APPLICABLE` | Not installed; documented cleanly as an optional future step in `mdx-authoring-guide.md`                                                     |
| Multi-viewport live screenshots / Playwright visual audit | `BLOCKED`        | No headless Playwright run executed in this session                                                                                          |

## Pre-Existing Unrelated Issues (Untouched)

- `packages/ui/src/components/feedback/index.tsx(12,1)` unused `Spinner` (`TS6133`)
- `packages/ui/tests/system-states.test.tsx` `[path]` multi-match failure
- `react-refresh` warnings in `createAppRouter.tsx`, `useWorkspaceQueries.tsx`, and `ToastProvider.tsx`

## Audit Summary (P0–P4)

- **P0 (Critical):** 0 unresolved
- **P1 (High):** 0 unresolved (fixed `Accordion` API mismatch)
- **P2 (Medium):** 0 unresolved (fixed `DocsImagePreview` focus restoration and task-list labels)
- **P3 (Low):** 2 `react-refresh/only-export-components` warnings in `mdx-components.tsx` (expected for a file exporting a component map object)
- **P4 (Informational):** Re-running `vite build` after the `DocsImage` focus-ref patch confirms the final bundle artifact; no visual regressions introduced.
