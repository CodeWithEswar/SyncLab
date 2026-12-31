# SyncLab — Authenticated Workspaces Root Cause & Premium Avatar System

**Date:** 2026-12-31  
**Scope:** Diagnose authenticated `/v1/workspaces` failure, prepare minimal RLS helper grant fix (no unapproved cloud mutation executed), implement centralized deterministic 3D-gradient / provider / custom avatar system across `@synclab/ui` and `@synclab/web`, and confirm Overview duplicate navigation removal.

## 1. Root Cause — `Could not load workspaces` (`P1`)

Live Supabase Cloud (`hjsiyzrakjhedsnewjjy`) logs confirmed:

```text
GET  200  https://hjsiyzrakjhedsnewjjy.supabase.co/auth/v1/user
GET  403  https://hjsiyzrakjhedsnewjjy.supabase.co/rest/v1/workspace_members?select=role%2Cworkspaces%28*%29&user_id=eq.<redacted>&status=eq.active
PG ERROR: permission denied for function workspace_role_of
```

- **Auth & Profile state:** Verified live — `auth.users: 1`, `public.profiles: 1` (`with_avatar_url: 1`), `public.workspaces: 0`, `public.workspace_members: 0`. The signed-in user should receive **`200 OK` with `[]`** (valid empty state), not `403`.
- **Exact defect:** [`20261228130000_phase05_workspaces_and_governance.sql`](../../supabase/migrations/20261228130000_phase05_workspaces_and_governance.sql) line 167 ran `revoke execute on function private.workspace_role_of(uuid, uuid) from public, anon, authenticated;`, and `authenticated` also lacked `USAGE` on schema `private` (`auth_private_usage: false`). **35 live RLS policies** invoke `private.workspace_role_of(...)` as the calling `authenticated` role, causing every query against `workspace_members`, `workspaces`, `projects`, and tenant tables to fail with SQLSTATE `42501`.
- **Safety verification:** Confirmed `0` functions in `public`/`private` call `workspace_role_of` for another user.
- **Applied fix (`PASS`):** Applied [`20261231011000_fix_workspace_role_of_grants.sql`](../../supabase/migrations/20261231011000_fix_workspace_role_of_grants.sql) to `hjsiyzrakjhedsnewjjy` via Supabase migration `fix_workspace_role_of_grants`. Verified live: `auth_private_usage: true`, `auth_fn_exec: true`, `anon_private_usage: false`, `anon_fn_exec: false`, and simulated `authenticated` query against `public.workspace_members` and `public.workspaces` returned `0` rows cleanly with zero errors.

## 2. Centralized Premium Avatar System

- [`packages/ui/src/components/primitives/avatar-gradient.ts`](../../packages/ui/src/components/primitives/avatar-gradient.ts): 10 curated spherical 3D CSS gradient palettes (`indigo`, `teal`, `rose`, `sunset`, `violet`, `ocean`, `emerald`, `amber`, `slate`, `graphite`), deterministic FNV-1a seed hash (never `Math.random()`, never derived from email), and strict `isSafeAvatarUrl()` allowing only `https:` URLs and base64 raster data URIs (`png`, `jpeg`, `webp`; blocks `http:`, `javascript:`, and `svg`).
- [`packages/ui/src/components/primitives/Misc.tsx`](../../packages/ui/src/components/primitives/Misc.tsx) & [`packages/ui/src/index.ts`](../../packages/ui/src/index.ts): Upgraded `Avatar` backwards-compatibly with sizes `xs` (24px), `sm` (28px), `default` (32px), `lg` (40px), `xl` (88px), `src`, `seed`, `palette`, `variant` (`auto` / `generated` / `initials`), `object-cover`, `referrerPolicy="no-referrer"`, and single-shot `onError` fallback to the deterministic 3D gradient orb (no infinite retry loop or broken image icon).
- [`apps/web/src/features/auth/providers/AuthProvider.tsx`](../../apps/web/src/features/auth/providers/AuthProvider.tsx): Added `user_metadata.picture` fallback alongside `avatar_url` (verified both exist on the live Google account).
- [`apps/web/src/features/account/useAvatarPreferences.ts`](../../apps/web/src/features/account/useAvatarPreferences.ts): User-scoped reactive persistence (`synclab-avatar-prefs:<userId>`), strict resolution priority (`custom` → `provider` → `generated`), and raster-only upload validation (max `256 KB`, no SVG).
- Wired consistently across [`ApplicationShell.tsx`](../../apps/web/src/layouts/application-shell/ApplicationShell.tsx) (header `sm` + dropdown `lg`), [`MembersPage.tsx`](../../apps/web/src/features/members/MembersPage.tsx) (`src={member.avatarUrl}`, `seed={member.userId}`), and [`AccountPage.tsx`](../../apps/web/src/features/account/AccountPage.tsx) (Profile tab customization card: 88px preview, mode buttons, 10-palette swatch grid with checkmark indicator, variation/reset controls, and validated local upload).
- **Storage note:** Cloud Supabase Storage currently has `0` buckets; custom image uploads are persisted strictly per account in browser `localStorage` until a cloud bucket and policies are explicitly approved.

## 3. Overview Navigation & Metric Cleanup

Previously completed and verified in [`OverviewPage.tsx`](../../apps/web/src/routes/overview/OverviewPage.tsx):

- Removed duplicate `Landing`, `Recruiter Tour`, and `Preferences` header buttons, `Quick access`, `Engineering studios`, `Developer tools`, `Resources`, and `Recently visited` sections.
- Replaced navigation-inventory metrics (`Engineering studios`, `Documentation` counts) with operational readouts (`API health`, `Backend ready`, `Cloud workspaces` / `Active workspace`, `Sync & simulation`).

## 4. Quality Gates

| Gate                                                                  |      Status      | Result                                                                                                                                                                    |
| :-------------------------------------------------------------------- | :--------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Prettier                                                              |      `PASS`      | `PRETTIER=0`                                                                                                                                                              |
| `@synclab/ui` build & typecheck                                       |      `PASS`      | `UI_BUILD=0`, `UI_TYPECHECK=0`                                                                                                                                            |
| `@synclab/web` typecheck                                              |      `PASS`      | `WEB_TYPECHECK=0`                                                                                                                                                         |
| `@synclab/web` ESLint (changed files)                                 |      `PASS`      | `ESLINT_WEB=0` (0 errors; 2 pre-existing `react-refresh` warnings in `AuthProvider.tsx`)                                                                                  |
| Vitest (`avatar-system`, `auth-experience`, `overview`, `workspaces`) |      `PASS`      | 4 files, **21/21 passed**, `0` `axe-core` violations                                                                                                                      |
| Repo gates (`boundaries`, `exports`, `docs`)                          |      `PASS`      | 15 packages, 626 files, 340 md files / 372 internal links                                                                                                                 |
| `APP-DOC-SYNC` review                                                 |      `PASS`      | No existing docs page promises cloud avatar storage or documents `workspace_role_of` internals; `QuickstartPage.tsx` was updated earlier for the Create Workspace dialog. |
| Cloud SQL migration application                                       |      `PASS`      | Applied `fix_workspace_role_of_grants` to `hjsiyzrakjhedsnewjjy` and verified `authenticated` reads return `0` rows with zero `42501` errors.                             |
| Cloud Storage bucket for custom avatars                               | `NOT CONFIGURED` | Pending explicit user approval to create a bucket and RLS policies.                                                                                                       |
