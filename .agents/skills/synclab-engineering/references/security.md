# Security & Threat Modeling Standards

Align engineering decisions with OWASP Top 10, OWASP API Security Top 10, and ASVS controls appropriate to each phase.

## Identity & Access Control

- Use **Supabase Auth**; validate JWTs server-side on every protected endpoint. Handle token expiry and refresh failure cleanly. Validate OAuth redirect destinations against explicit allowlists.
- Never log access tokens, refresh tokens, API keys, or session cookies. Do not write custom cryptography or password hashing.
- Enforce authorization server-side for every object and function (prevent BOLA/IDOR and BFLA). Validate workspace membership and verify cross-workspace isolation with negative tests.

## Input, Output & Browser Security

- Parameterized queries only (no SQL concatenation).
- Prevent XSS; sanitize any rendered Markdown or untrusted HTML; avoid `eval`/`new Function`.
- Validate uploaded files (type, size) and guard against path traversal, SSRF, open redirects, and prototype pollution (`__proto__`, `constructor`, `prototype`).
- Bound JSON nesting depth, array/collection sizes, and request body sizes.
- Configure strict CORS allowlists (never `*` with credentials), CSP, HTTPS in production, secure cookie flags, CSRF protection where cookie credentials are used, and security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` / `frame-ancestors`, etc.).
- Keep sensitive data out of URL query strings.

## Secrets, Abuse & Supply Chain

- Never commit `.env` files containing real secrets; maintain sanitized `.env.example` templates.
- Never bundle Supabase service-role keys into frontend builds.
- Redact sensitive values in logs, error payloads, and reports. Rotate any accidentally exposed secret rather than only deleting it from git history.
- Apply rate limiting, simulation duration limits, virtual device/dataset/queue caps, storage quotas, and cancellation to prevent resource exhaustion and retry storms.
- Commit `pnpm-lock.yaml`, audit dependencies (`pnpm audit`), review licenses and provenance, avoid unsafe install scripts, and document unfixed vulnerabilities with severity and mitigation.

## Threat Modeling Scope

Maintain `docs/security/threat-model.md` covering: browser clients, auth, API gateway, workspace boundaries, Supabase PostgreSQL, local SQLite storage, Realtime channels, simulation engine, SDK consumers, public demo, and CI/CD infrastructure. Document assets, trust boundaries, threats, mitigations, and verification tests.
