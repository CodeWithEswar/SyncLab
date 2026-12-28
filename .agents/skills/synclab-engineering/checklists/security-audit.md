# Security Audit Checklist

- [ ] No secrets, tokens, private keys, or real `.env` files committed or logged.
- [ ] `.gitignore` excludes `.env*` (except sanitized `.env.example`), build outputs, and local DBs.
- [ ] No Supabase service-role credentials reachable from frontend code/bundles.
- [ ] External inputs, params, queries, bodies, and env vars strictly validated at boundaries.
- [ ] Authentication and server-side authorization enforced for every protected route/resource (BOLA/BFLA).
- [ ] Cross-workspace isolation and RLS policies verified (when DB tables exist).
- [ ] Parameterized queries only; XSS, SSRF, open redirect, path traversal, and prototype pollution addressed.
- [ ] Explicit CORS allowlist, security headers, CSP (as applicable), and body size limits configured.
- [ ] Safe error responses without stack traces or internal DB details.
- [ ] Rate limits, queue/dataset/duration caps, and cancellation applied where applicable.
- [ ] Dependency vulnerability audit run; lockfile committed; unresolved issues recorded with severity.
- [ ] Threat model (`docs/security/threat-model.md`) updated for new assets/trust boundaries.
