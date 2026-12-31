# SyncLab — Workspace Invitation Acceptance, Auth & Smart Redirects

**Date:** 2026-12-31  
**Scope:** Deliver a dedicated public invitation acceptance & decline experience (`AuthLayout`, no dashboard sidebar) supporting both `/invitations/accept?token=...` and `/invite/:token`, backed by safe read-only summary lookup, recipient-verified decline (`invitation_status = 'declined'`), atomic acceptance returning `workspaceSlug`, and `sessionStorage` invitation continuation across Google OAuth PKCE redirects.

## 1. Key Changes

### Database & Audit (`supabase/migrations/` & `packages/permissions/`)

- [`20261231032500_invitation_summary_and_decline.sql`](../../supabase/migrations/20261231032500_invitation_summary_and_decline.sql) — Applied live to `hjsiyzrakjhedsnewjjy` and recorded in `supabase_migrations.schema_migrations`:
  - Added `'declined'` to `public.invitation_status` enum (distinct from inviter `'revoked'`).
  - Added `public.get_invitation_summary_by_token_hash(text)` (`SECURITY DEFINER`, locked `search_path = ''`, callable by `anon`/`authenticated`) returning strictly minimal summary (`status`, `role`, `expires_at`, masked recipient email `a***v@example.test`, workspace identity/avatar config, inviter display name/avatar URL) — never returning `token_hash`, raw `email_normalized`, or private workspace lists.
  - Added `public.decline_workspace_invitation_tx(text, text, text)` (`SECURITY DEFINER`, locked `search_path = ''`, `anon` execute revoked, `authenticated` execute granted) enforcing exact recipient email match (`42501`), setting `status = 'declined'`, and writing `invitation.declined` atomically.
- [`packages/permissions/src/index.ts`](../../packages/permissions/src/index.ts) & [`audit-events.ts`](../../packages/permissions/src/audit-events.ts): Added `'declined'` to `InvitationStatus` and registered `'invitation.declined'` in `AUDIT_EVENT_REGISTRY`.

### Backend API (`apps/api/src/modules/workspaces/`)

- [`routes.ts`](../../apps/api/src/modules/workspaces/routes.ts), [`types.ts`](../../apps/api/src/modules/workspaces/types.ts), [`supabase-governance-repository.ts`](../../apps/api/src/modules/workspaces/supabase-governance-repository.ts), & [`memory-governance-repository.ts`](../../apps/api/src/modules/workspaces/memory-governance-repository.ts):
  - Added **`GET /v1/invitations/summary?token=...`** (`Cache-Control: no-store`, `Referrer-Policy: no-referrer`, never consumes token).
  - Added **`POST /v1/invitations/decline`** (auth required, recipient email verified, records `invitation.declined`).
  - Enhanced **`POST /v1/invitations/accept`** to return `{ workspaceId, workspaceSlug }` so recipients navigate directly to `/w/:workspaceSlug` (and map `MEMBERSHIP_ALREADY_EXISTS`, `INVITATION_IDENTITY_MISMATCH`, `INVITATION_REVOKED`, and `INVITATION_EXPIRED` accurately).

### Frontend Onboarding & Smart Redirect (`apps/web/`)

- [`createAppRouter.tsx`](../../apps/web/src/app/router/createAppRouter.tsx): Moved `/invitations/accept` out of `ApplicationShell` and added `/invite/:token` alias so unauthenticated recipients see the focused public `AuthLayout` (no dashboard sidebar).
- [`invitation-continuation.ts`](../../apps/web/src/features/invitations/invitation-continuation.ts): Centralized short-lived (30-min TTL) `sessionStorage` continuation helper storing `{ token, action, workspaceName, workspaceSlug }` across Google OAuth redirects (never written to `localStorage`; saved strictly when explicitly clicking Join or **Sign in to decline permanently**).
- [`AcceptInvitationPage.tsx`](../../apps/web/src/features/invitations/AcceptInvitationPage.tsx): Strips raw token from the browser URL immediately via `history.replaceState`, seeds `WorkspaceAvatar` with `summary.workspace.id` via `resolveWorkspaceAvatar()` (matching the rest of SyncLab), displays inviter `Avatar` + display name, canonical `ROLE_DESCRIPTIONS[role]`, masked email, expiration, signed-in account context + **Switch**, independent **Join workspace** and **Decline invitation** handlers (unauthenticated/expired-session/wrong-account recipients dismiss locally into a refresh-safe public `Invitation dismissed.` view with `clock` icon, or may explicitly choose **Sign in to decline permanently** inside the dialog; verified authenticated recipients permanently decline via `POST /v1/invitations/decline` into `Invitation declined.` with `error` danger icon), intended-action reminder banner after OAuth return, and dedicated public states returning to `/`.
- [`SignInPage.tsx`](../../apps/web/src/features/auth/pages/SignInPage.tsx): Reuses existing Google OAuth PKCE sign-in and shows contextual copy (_"Continue to join [Workspace]"_ / _"Continue to decline the invitation to [Workspace]"_) when an active continuation exists.
- [`InvitationsPage.tsx`](../../apps/web/src/features/invitations/InvitationsPage.tsx): Added `'declined'` filter option (`danger` status badge tone) and ensured declined invitations cannot be reissued or revoked.

## 2. Authentication Method Honesty Note

SyncLab currently configures **Google OAuth PKCE** as its sole authentication provider (`AuthProvider.tsx`); there is no separate email/password registration form yet. Both existing and new Google accounts complete sign-in via the single existing `GoogleSignInButton`, automatically initializing their user profile & avatar before returning straight to `/invitations/accept`.

## 3. Verification & Quality Gates

| Gate                                             |  Status   | Evidence                                                                                                                                                                                                                                                                     |
| :----------------------------------------------- | :-------: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live Supabase migration (`20261231032500`)       |  `PASS`   | `invitation_status` now includes `'declined'`. Rollback test verified `email_masked`, zero `token_hash`/`email_normalized` leakage, wrong-account decline rejected (`42501`), matching decline succeeded, `summary_anon: true`, `decline_anon: false`, `decline_auth: true`. |
| `@synclab/permissions` build & tests             |  `PASS`   | `tsc -p tsconfig.build.json` exit `0`; Vitest **3 files, 42/42 passed**.                                                                                                                                                                                                     |
| `@synclab/api` typecheck, build, ESLint & tests  |  `PASS`   | All exit `0`; `workspace-governance.test.ts` **10/10 passed** (incl. summary headers/masking, recipient-bound decline, `workspaceSlug` on accept, and audit events without tokens).                                                                                          |
| `@synclab/web` typecheck                         |  `PASS`   | `tsc -p tsconfig.json --noEmit` exit `0`.                                                                                                                                                                                                                                    |
| `@synclab/web` ESLint & Vitest                   |  `PASS`   | ESLint exit `0`; Vitest **3 files, 15/15 passed** (`accept-invitation.test.tsx`: 3, `invitation-qr.test.tsx`: 5, `workspaces.test.tsx`: 7), `axe-core` clean (`0` violations).                                                                                               |
| Cross-device physical QR scan & localhost origin | `BLOCKED` | No physical device attached inside Antigravity; automated `jsQR` decode tests passed. Cross-device links require a reachable public/LAN `VITE_APP_URL` instead of `localhost`.                                                                                               |
