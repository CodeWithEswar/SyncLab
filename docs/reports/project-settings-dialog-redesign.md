# Project Settings Dialog Redesign Report

> Status: **Local implementation complete (uncommitted, not pushed to GitHub)**
> Entry points: `Settings` button in `ProjectDetailsShell` (in-place dialog), `useProjectSettingsDialog()` context hook, and deep-link route `/w/:workspaceSlug/p/:projectSlug/settings?section=<id>`

## 1. Architecture Shift

Replaced the full-page Project Settings destination (`ProjectSettingsWorkspace.tsx`, removed) with a **centralized, lazy-loaded `ProjectSettingsDialog`** inspired by ChatGPT, Antigravity, and Linear:

| File                                                                | Responsibility                                                                                                                                                                                                                                                                                                                                                                                |
| :------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/features/projects/settings/ProjectSettingsDialog.tsx` | Centered desktop dialog (`max-w-[1080px]`, `h-[min(85dvh,780px)]`) with fixed 64px header, independent 232px 5-group left sidebar, and independent scrolling content. On `<lg`, transforms into a true `100dvh` full-screen dialog with safe-area padding, horizontally scrollable category `Tabs`, and a category-scoped section `Select`. Includes `AlertDialog` unsaved-change protection. |
| `apps/web/src/features/projects/settings/settings-registry.ts`      | Updated to 5 canonical groups: `Project`, `Engineering defaults`, `Lab & quality`, `Governance`, and `Lifecycle` (`Danger zone`), plus `getSectionsByGroup` and `getGroupForSection` helpers.                                                                                                                                                                                                 |
| `apps/web/src/features/projects/settings/GeneralAccessSections.tsx` | Added `onDirtyChange?: (dirty: boolean) => void` callback on `GeneralSettingsSection` so unsaved name/description edits trigger the discard guard on section switch, Escape, backdrop click, or close.                                                                                                                                                                                        |
| `apps/web/src/features/projects/ProjectDetailsShell.tsx`            | Converted `Settings` tab from a route `<Link>` into an in-place `<button aria-haspopup="dialog">` trigger so opening settings never unmounts the active studio, simulation, topology canvas, or benchmark state. Lazy-loads `ProjectSettingsDialog` only when open (`35.35 kB \| gzip: 10.16 kB`) and exposes `useProjectSettingsDialog()`.                                                   |
| `apps/web/src/features/projects/ProjectDetailPage.tsx`              | Preserves deep-link compatibility for `/w/:workspaceSlug/p/:projectSlug/settings?section=...` by mounting `ProjectOverviewPanel` underneath with the dialog controlled open to the requested section; closing navigates back to `/w/:workspaceSlug/p/:projectSlug`.                                                                                                                           |

## 2. Responsive Behavior

| Property       | Desktop (`lg+`)                                                            | Mobile & Tablet (`<lg`)                                                                       |
| :------------- | :------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| Container      | Centered modal (`min(1080px, calc(100% - 2rem))` × `min(85dvh, 780px)`)    | Full-screen (`inset-0`, `w-full`, `h-[100dvh]`, safe-area padding, `rounded-none`, zero gaps) |
| Navigation     | 232px vertical sidebar grouped by category                                 | Horizontally scrollable single-line category `Tabs` + category-scoped section `Select`        |
| Header         | Fixed 64px (`ProjectAvatar`, `Project settings`, project name, close icon) | Fixed 64px (`ProjectAvatar`, `Project settings`, project name, close icon)                    |
| Scrolling      | Sidebar & content scroll independently                                     | Content scrolls independently; tabs auto-scroll active category into view                     |
| Close & Guards | Escape, backdrop click, close icon + dirty-state `AlertDialog`             | Close icon, Escape + dirty-state `AlertDialog`                                                |

## 3. Verification Gates

| Gate                                                                 | Status | Result                                                                                                                                                           |
| :------------------------------------------------------------------- | :----: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prettier (`--write`)                                                 | `PASS` | `PRETTIER_EXIT=0`                                                                                                                                                |
| TypeScript (`@synclab/web`)                                          | `PASS` | `TC_EXIT=0`                                                                                                                                                      |
| ESLint (modified/new files)                                          | `PASS` | `ESLINT_EXIT=0` (0 errors, 1 fast-refresh warning on `useProjectSettingsDialog` in `ProjectDetailsShell.tsx`)                                                    |
| Docs check (`pnpm check:docs`)                                       | `PASS` | `340 markdown files, 372 internal links, 0 errors`                                                                                                               |
| Vitest (`project-settings`, `project-overview`, `permission-matrix`) | `PASS` | `3/3 files, 10/10 tests passed` (`axe-core` 0 violations)                                                                                                        |
| Production build (`@synclab/web`)                                    | `PASS` | `built in 1m` (`App` `594.31 kB \| gzip: 170.17 kB`, lazy `ProjectSettingsDialog` `35.35 kB \| gzip: 10.16 kB`, `ProjectDetailPage` `20.45 kB \| gzip: 5.23 kB`) |

## 4. Remaining Limitations

1. Global command search and individual studio contextual `Configure` buttons are not yet wired to `useProjectSettingsDialog()`, though the shared context hook is now exported and ready.
2. Per-project PostgreSQL policy overrides (sync, queue, device limits) remain read-only engine defaults until an approved schema migration adds a project settings table.
3. Unsaved-change tracking currently covers `GeneralSettingsSection` (the sole draft-based form); immediate-save toggles in `Notifications` persist directly via existing mutations.
