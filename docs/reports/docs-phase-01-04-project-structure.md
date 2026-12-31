# SyncLab Docs — Phase 01.04 Report: Project Structure

**Status:** Complete (all 15 workspace packages, directory layouts, public exports, dependency boundaries, and component reuse verified against repository source; automated tests, production build, and static gates passed; live multi-viewport screenshots blocked in CLI-only environment)  
**Date:** 2026-12-30  
**Canonical Route:** `/docs/getting-started/project-structure`  
**Browser Title:** `Project structure | SyncLab Docs`

## Repository Structure Audit

- **Layout:** `pnpm` + Turborepo monorepo (`pnpm-workspace.yaml`: `apps/*`, `packages/*`).
- **Applications (3, all `private: true`):** `apps/web` (`@synclab/web`), `apps/api` (`@synclab/api`), `apps/cli` (`@synclab/cli`).
- **Workspace packages (12, all `private: true`):** `core`, `protocol`, `algorithms`, `sdk`, `react`, `sqlite-adapter`, `postgres-adapter`, `storage-contracts`, `permissions`, `config`, `database-types`, `ui`.
- **Supporting directories:** `supabase/` (`config.toml`, 16 ordered SQL migrations, synthetic no-op `seed.sql`, `tests/`), `scripts/` (6 governance/check scripts), `docs/` (`adr/`, `contributing/`, `planning/`, `reports/`), `infrastructure/docker/Dockerfile.api`, `.github/workflows/ci.yml`, `tests/`.

## Mandatory Component Reuse Inventory

| Component                                  | Existing Source Path                                 | Usage on Page                                                                 | Status                                  |
| :----------------------------------------- | :--------------------------------------------------- | :---------------------------------------------------------------------------- | :-------------------------------------- |
| `CodeBlock`                                | `packages/ui/src/components/code/CodeBlock.tsx`      | Embedded inside `CodeWorkspace` for Shiki highlighting                        | Reused                                  |
| `TerminalBlock`                            | `packages/ui/src/components/code/TerminalBlock.tsx`  | Read-only local inspection commands (`git ls-files`, `pnpm check:boundaries`) | Reused & registered in MDX (`Terminal`) |
| `CodeWorkspace` (File View)                | `packages/ui/src/components/code/CodeWorkspace.tsx`  | Interactive multi-file viewer for verified source excerpts                    | Reused & registered in MDX (`FileView`) |
| `DocsFileTree` / `DocsFolder` / `DocsFile` | `apps/web/src/features/docs/mdx/DocsFileTree.tsx`    | Expandable repository overview tree                                           | Reused                                  |
| `DocsContent` / `docsMdxComponents`        | `apps/web/src/features/docs/mdx/`                    | Scoped `.docs-prose` wrapper and MDX component registry                       | Reused                                  |
| `DocsTable`                                | `apps/web/src/features/docs/mdx/mdx-components.tsx`  | 5 uniquely labeled, keyboard-focusable scrollable tables                      | Reused                                  |
| `DocsCallout`                              | `apps/web/src/features/docs/mdx/DocsCallout.tsx`     | Security & persistence boundary callout                                       | Reused                                  |
| `Accordion`                                | `packages/ui/src/components/navigation/Controls.tsx` | Expandable GitHub Actions CI summary                                          | Reused                                  |
| `DocsLinkCard`                             | `apps/web/src/features/docs/mdx/DocsLinkCard.tsx`    | Next-steps links to published documentation                                   | Reused                                  |
| `DocsPagination`                           | `apps/web/src/features/docs/DocsPagination.tsx`      | Registry-driven `Installation` ← → `Your first simulation` links              | Reused                                  |
| `ThemeProvider` & Hugeicons (`Icon`)       | `packages/ui/src/`                                   | Light/dark/system themes and semantic file/folder/nav icons                   | Reused                                  |

Zero duplicate components, zero new dependencies, zero custom SVGs, and zero trailing `#` heading links were introduced.

## Implemented Files

- `apps/web/src/features/docs/mdx/mdx-components.tsx` — Registered existing `TerminalBlock` as `Terminal` and `CodeWorkspace` as `FileView` (`DOC-COMP-015`).
- `apps/web/src/features/docs/pages/ProjectStructurePage.tsx` — Source-verified Project Structure guide with verified excerpts from `pnpm-workspace.yaml`, `package.json`, `packages/sdk/src/index.ts`, and `packages/react/src/index.ts`.
- `apps/web/src/features/docs/DocsArticleView.tsx` — Routes `article.id === 'project-structure'` to `<ProjectStructurePage />`.
- `apps/web/src/features/docs/docs-registry.ts` — Updated metadata/search keywords and added `'project-structure'` to `CUSTOM_COMPONENT_PAGES`.
- `apps/web/src/features/docs/docs-published.ts` — Promoted `'project-structure'` to **published** with 10 TOC headings (`21 published`, `86 planned`, `3 external`).
- `docs/planning/documentation-roadmap.md` — Updated roadmap summary and published table (`Getting started`: 4 published, 1 planned).
- `apps/web/src/__tests__/docs-registry.test.ts` & `docs-portal.test.tsx` — Updated coverage assertions (`21` published, `86` planned) and added a dedicated Project Structure test (`DocsFileTree`, `CodeWorkspace`, `TerminalBlock`, unique table landmarks, pagination, `axe-core`).

## Security Audit

- Only approved documentation-safe files and excerpts are embedded (`pnpm-workspace.yaml`, sanitized `package.json` excerpt, public `sdk`/`react` barrels).
- No `.env`, `.env.local`, credentials, tokens, `node_modules`, `.git`, or private workspace data appear in any tree or viewer.
- Read-only `TerminalBlock` examples execute nothing.

## Quality Gates

| Gate                                                           | Status    | Evidence                                                                                                                      |
| :------------------------------------------------------------- | :-------- | :---------------------------------------------------------------------------------------------------------------------------- |
| Formatting (`prettier --write` on touched files)               | `PASS`    | Clean across all modified files                                                                                               |
| ESLint (`@synclab/web` scoped)                                 | `PASS`    | `ESLINT=0` (0 errors; 2 expected `react-refresh` warnings in `mdx-components.tsx`)                                            |
| TypeScript (`pnpm --filter @synclab/web typecheck`)            | `PASS`    | `TYPECHECK=0`                                                                                                                 |
| Unit & `axe-core` tests (`vitest run`)                         | `PASS`    | `docs-registry.test.ts` (5/5), `docs-mdx.test.tsx` (11/11), `docs-portal.test.tsx` (7/7) — **23/23 passed, 0 axe violations** |
| Production build (`pnpm --filter @synclab/web build`)          | `PASS`    | `BUILD=0` (`1m`), `PREVIEW_COUNT=0`                                                                                           |
| Repo gates (`check:boundaries`, `check:exports`, `check:docs`) | `PASS`    | 15 packages, 604 source files, 340 markdown files, 372 internal links, 0 violations                                           |
| Live multi-viewport screenshots / Playwright audit             | `BLOCKED` | Not executed in this CLI session                                                                                              |

## Next Documentation Task

Final Getting Started destination: **Phase 01.05 — Your first simulation** (`/docs/getting-started/first-simulation`).
