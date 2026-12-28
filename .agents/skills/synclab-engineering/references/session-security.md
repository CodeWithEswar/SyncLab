# Session Security Standards

- Maintain **one** shared browser Supabase client and **one** authoritative `AuthProvider`. Do not build competing token-refresh timers or copy tokens into Zustand / arbitrary `localStorage` keys.
- **Session storage honesty:** Browser-managed Supabase SPA sessions are accessible to page JavaScript, making **XSS prevention and strict CSP critical**. Never claim HttpOnly cookie protection unless a BFF cookie architecture is actually implemented.
- **Account-switching isolation:** On sign-out or identity change, cancel in-flight user requests, close user-scoped subscriptions, clear user-scoped caches, reset sensitive UI state, and switch to a safe public route.
- **Revocation limits:** Revoking refresh tokens does **not** immediately invalidate already-issued short-lived JWT access tokens; document expiry windows and require recent authentication for future high-risk actions.
