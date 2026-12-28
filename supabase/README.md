# SyncLab Supabase Infrastructure Setup Guide

Phase 04 defines version-controlled migrations and RLS verification scripts without committing any real project identifiers, API keys, or OAuth secrets.

## Prerequisites (External — Not Pre-Installed Locally)

- A Supabase project (free tier is sufficient for development) or local **Docker + Supabase CLI**.
- A Google Cloud project with OAuth 2.0 credentials.

## Manual Setup Steps

1. **Create or select a Supabase development project** in the Supabase Dashboard.
2. **Copy credentials** into local untracked `.env` files (never commit them):
   - `apps/web/.env.local`:
     - `VITE_SUPABASE_URL`
     - `VITE_SUPABASE_PUBLISHABLE_KEY` (publishable/anon key only — never a secret/service-role key!)
   - `apps/api/.env`:
     - `SUPABASE_URL`
     - `SUPABASE_PUBLISHABLE_KEY`
     - `SUPABASE_SECRET_KEY` (optional, server-only — used strictly for privileged server audit writes)
3. **Configure Google Cloud OAuth Consent & Client:**
   - Create an **OAuth 2.0 Client ID** (Web application).
   - Add the Supabase callback URL (`https://<project-ref>.supabase.co/auth/v1/callback`) to **Authorized redirect URIs**.
   - Request minimal scopes only (`openid`, `email`, `profile`).
   - Add test users if the consent screen is in Testing mode.
4. **Enable Google Provider in Supabase Dashboard:**
   - Authentication → Providers → Google → paste Client ID and Client Secret (stored in Supabase, never in git).
5. **Configure Allowed Redirect URLs in Supabase Dashboard:**
   - Site URL: `http://localhost:5173`
   - Additional Redirect URLs:
     - `http://localhost:5173/auth/callback`
     - `http://127.0.0.1:5173/auth/callback`
6. **Apply Database Migration:**
   - Local: `supabase db reset --local`
   - Hosted dev project: `supabase link --project-ref <ref>` then `supabase db push`
7. **Run RLS Security Verification:**
   - Execute `supabase/tests/rls_security.sql` against a **local or dedicated test** database (never production).
