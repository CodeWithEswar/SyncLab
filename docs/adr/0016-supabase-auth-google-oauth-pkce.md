# ADR-0016: Supabase Auth & Google OAuth PKCE

- **Status:** Accepted (external project setup pending)
- **Date:** 2026-12-28
- **Scope:** `apps/web`, `apps/api`, `supabase/`

## Context

SyncLab needs production-grade identity without custom password storage, custom JWT signing, or unnecessary third-party identity vendors.

## Decision

Use **Supabase Auth** with **Google OAuth (PKCE flow)** as the sole sign-in provider, requesting minimal scopes (`openid email profile`).

## Consequences

- No passwords or custom token cryptography maintained by SyncLab.
- Real Google OAuth verification requires external Google Cloud + Supabase Dashboard configuration.
