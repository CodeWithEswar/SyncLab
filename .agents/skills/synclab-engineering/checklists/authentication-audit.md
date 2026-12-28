# Authentication Audit Checklist

- [ ] Supabase Auth + Google OAuth (PKCE) configured without custom password/JWT crypto.
- [ ] Only minimal Google OAuth scopes requested; official button branding respected.
- [ ] Callback validates `returnTo` path (rejects `//`, external hosts, `javascript:`).
- [ ] Callback strips sensitive `code`/`state`/`error` params and guards duplicate processing.
- [ ] React Strict Mode causes no duplicate auth initialization or listeners.
- [ ] Mocked OAuth tests clearly distinguished from live Google OAuth verification.
