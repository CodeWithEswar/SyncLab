# ADR-0017: Browser-Managed SPA Sessions & API Token Verification

- **Status:** Accepted
- **Date:** 2026-12-28
- **Scope:** `apps/web/src/lib/supabase/`, `apps/api/src/modules/auth/`

## Context

React SPA + Fastify API must share identity reliably while remaining honest about XSS and revocation trade-offs.

## Decision

Use Supabase's managed browser session persistence (never copying tokens into Zustand) and verify every API bearer token server-side via official `supabase.auth.getUser(token)`.

## Trade-Offs & Limitations

- Browser-managed SPA tokens are accessible to page JS (NOT HttpOnly cookies), so XSS prevention and strict CSP remain critical.
- Revoking refresh tokens does not instantly invalidate already-issued short-lived access tokens.
- A Backend-for-Frontend HttpOnly cookie proxy may be evaluated in a future hardening phase if required.
