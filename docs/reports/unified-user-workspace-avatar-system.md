# SyncLab — Unified User & Workspace Avatar System

**Date:** 2026-12-31  
**Scope:** Extend SyncLab's circular user avatar system with a visually distinct **rounded-square geometric 3D-gradient workspace avatar system** (`WorkspaceAvatar`), wired consistently across the application shell, workspace creation dialog, workspaces list, workspace overview, authenticated Overview dashboard, and workspace settings.

## 1. Visual Distinction & Shared Engine

| Identity Type | Component                                                                            | Shape          | Generation                                                                                                                                                                                             |
| :------------ | :----------------------------------------------------------------------------------- | :------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User accounts | [`Avatar`](../../packages/ui/src/components/primitives/Misc.tsx)                     | Circular       | Provider image → custom local upload → spherical 3D CSS gradient orb → initials fallback                                                                                                               |
| Workspaces    | [`WorkspaceAvatar`](../../packages/ui/src/components/primitives/WorkspaceAvatar.tsx) | Rounded square | Custom local upload / safe logo URL → deterministic geometric inline `<svg viewBox="0 0 32 32">` over 3D gradient (seeded by immutable `workspace.id`, zero `<defs>` IDs, zero external network calls) |

- **Expanded shared palette engine ([`avatar-gradient.ts`](../../packages/ui/src/components/primitives/avatar-gradient.ts)):** Expanded from 10 to **16 curated palettes** (`indigo`, `teal`, `rose`, `sunset`, `violet`, `ocean`, `emerald`, `amber`, `slate`, `graphite`, `cyan`, `azure`, `amethyst`, `forest`, `copper`, `coral`). Both user and workspace avatars share the same deterministic FNV-1a seed hash and strict `isSafeAvatarUrl()` validation (`https:` and base64 raster `png`/`jpeg`/`webp` only; rejects `http:`, `javascript:`, and `svg`).
- **Workspace geometry families ([`WorkspaceAvatar.tsx`](../../packages/ui/src/components/primitives/WorkspaceAvatar.tsx)):** Added **10 geometry families** (`cubes`, `blocks`, `panels`, `orbit`, `prism`, `grid`, `ribbon`, `diamond`, `waves`, `beacon`) with deterministic seed-based selection and rotation, sizes `xs`–`2xl`, and single-shot `onError` fallback to the generated geometric tile.
- **Public exports ([`packages/ui/src/index.ts`](../../packages/ui/src/index.ts)):** Exported `WORKSPACE_GEOMETRIES`, `WORKSPACE_GEOMETRY_IDS`, `WorkspaceAvatar`, `resolveWorkspaceGeometry`, and supporting TypeScript types.

## 2. Persistence & Reactive Wiring

- [`useWorkspaceAvatarPreferences.ts`](../../apps/web/src/features/workspaces/useWorkspaceAvatarPreferences.ts): Per-workspace reactive browser `localStorage` preferences keyed by `synclab-workspace-avatar:<workspaceId>`, synced across components via custom event `synclab-workspace-avatar-prefs-updated` and `storage` events. Renaming a workspace does not change its generated avatar because the base seed is `workspace.id`.
- [`SyncedWorkspaceAvatar.tsx`](../../apps/web/src/features/workspaces/SyncedWorkspaceAvatar.tsx): Shared wrapper binding `WorkspaceAvatar` to reactive per-workspace preferences.
- **Wired surfaces:**
  - [`ApplicationShell.tsx`](../../apps/web/src/layouts/application-shell/ApplicationShell.tsx): Sidebar workspace switcher trigger (`default`) and every dropdown menu item (`xs`) with active checkmark.
  - [`CreateWorkspaceDialog.tsx`](../../apps/web/src/features/workspaces/CreateWorkspaceDialog.tsx): Provisional `xl` live preview banner with variation shuffle button; persists the preview variation on workspace creation.
  - [`WorkspacesPage.tsx`](../../apps/web/src/features/workspaces/WorkspacesPage.tsx): Workspace cards render `SyncedWorkspaceAvatar` (`lg`) with `/slug` tucked beneath the title.
  - [`OverviewPage.tsx`](../../apps/web/src/routes/overview/OverviewPage.tsx): Authenticated workspace list rows render `SyncedWorkspaceAvatar` (`default`).
  - [`WorkspaceOverviewPage.tsx`](../../apps/web/src/features/workspaces/WorkspaceOverviewPage.tsx) & [`PageLayout.tsx`](../../apps/web/src/layouts/page-layout/PageLayout.tsx): Added an optional `leading?: ReactNode` slot to `PageHeaderProps` so `h1` stays strictly typed as `string` (preserving accessible heading text) while displaying `SyncedWorkspaceAvatar` (`lg`) alongside the workspace title.
  - [`WorkspaceSettingsPage.tsx`](../../apps/web/src/features/workspaces/WorkspaceSettingsPage.tsx): Added **Workspace avatar** customization panel inside the **General** tab (`2xl` preview, mode toggle, validated local raster upload/remove, 10 geometry selectors, 16 palette swatches, variation shuffle, and reset to default), gated by `canUpdate`.

## 3. Cloud Storage Scope Note

No Supabase Cloud schema migrations, columns, or Storage buckets were created or modified without explicit user approval. Custom workspace avatar images and style overrides persist strictly per workspace ID in browser `localStorage` until a shared cloud Storage bucket or database column is approved.

## 4. Verification & Quality Gates

| Gate                                                                  |  Status   | Evidence                                                                                                          |
| :-------------------------------------------------------------------- | :-------: | :---------------------------------------------------------------------------------------------------------------- |
| Prettier formatting                                                   |  `PASS`   | Formatted all touched `@synclab/ui` and `@synclab/web` files (zero errors).                                       |
| `@synclab/ui` build & typecheck                                       |  `PASS`   | `tsc -p tsconfig.build.json` and `tsc -p tsconfig.json --noEmit` exited `0`.                                      |
| `@synclab/web` typecheck                                              |  `PASS`   | `tsc -p tsconfig.json --noEmit` exited `0` (fixed `PageHeader.leading` slot for `WorkspaceOverviewPage.tsx`).     |
| `@synclab/web` ESLint (touched files)                                 |  `PASS`   | `eslint` exited `0` across all 10 touched `apps/web` files.                                                       |
| Vitest `@synclab/web`                                                 |  `PASS`   | 4 files, **21/21 passed** (`avatar-system`, `workspace-avatar`, `overview`, `workspaces`), `axe-core` clean.      |
| Vitest `@synclab/ui`                                                  |  `PASS`   | 4 files, **30/30 passed** (`exports`, `system-states`, `code-system`, `components`).                              |
| Boundary, export & doc gates                                          |  `PASS`   | `boundaries`: 15 packages / 0 violations; `exports`: 632 files / 12 packages; `docs`: 340 md / 372 links / 0 err. |
| `APP-DOC-SYNC` review                                                 |  `PASS`   | No existing docs page claims cloud-synced workspace avatar storage; no unrelated docs rewritten.                  |
| Live visual screenshot inspection                                     | `BLOCKED` | Dev server was not started inside Antigravity during this verification pass; verified via Vitest + `axe-core`.    |
| Shared cloud workspace avatar storage (Supabase Storage / DB columns) | `BLOCKED` | Intentionally deferred pending explicit user approval to add Storage buckets / schema migrations.                 |
