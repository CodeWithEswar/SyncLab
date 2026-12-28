# SyncLab Initial Threat Model

- **Last Updated:** 2026-12-28
- **Phase / Version:** Phase 01 — Monorepo & Engineering Foundation (v0.1.0)
- **Status:** Living document

> Automated scanning and Phase 01 hardening reduce baseline risk, but do **not** make SyncLab completely secure. Many runtime threats become active only when authentication, databases, sync, and public simulation demos are implemented in later phases.

## 1. Protected Assets

| Asset                                                     | Sensitivity | Integrity Impact                          | Availability Impact |
| :-------------------------------------------------------- | :---------- | :---------------------------------------- | :------------------ |
| Source code & CI pipelines                                | High        | Supply-chain compromise                   | Build/release halt  |
| Environment secrets & Supabase service-role keys (future) | Critical    | Full DB compromise                        | Outage              |
| Workspace user data & change logs (future)                | Critical    | Silent corruption / unauthorized mutation | Loss of sync        |
| Local device SQLite databases & outboxes (future)         | High        | Lost pending offline writes               | Data loss on device |
| API runtime availability                                  | Medium      | Degraded guarantees                       | Service outage      |
| Simulation & benchmark compute (future)                   | Medium      | Corrupt experiment outputs                | Resource exhaustion |

## 2. Trust Boundaries

1. **Developer / CI <-> Repository:** Pull requests, dependency updates, lockfiles, workflow permissions.
2. **Browser Client (`apps/web`) <-> API (`apps/api`):** Untrusted HTTP input, CORS origins, headers, body sizes.
3. **Browser Bundle <-> Build Environment:** Risk of server secrets leaking into Vite client bundles.
4. **API <-> Supabase PostgreSQL & Auth (Planned):** JWT verification, workspace authorization, RLS, privileged service-role operations.
5. **Browser UI <-> Local SQLite / OPFS (Planned):** Device isolation, storage quota, untrusted persisted records.
6. **Realtime Channels <-> Sync Engine (Planned):** Notification hints treated as untrusted wake-ups, never authoritative state.
7. **Public Demo / Simulator <-> Production Infrastructure (Planned):** Fault injection and heavy workloads must remain strictly isolated.
8. **SDK Consumers <-> Public SyncLab API (Planned):** Input bounds, schema validation, backward-compatible contracts.

## 3. Threats, Mitigations & Verification

| ID    | Boundary / Component     | Threat                                                   | Severity | Mitigation                                                                                                      | Status      | Verification                                                        |
| :---- | :----------------------- | :------------------------------------------------------- | :------: | :-------------------------------------------------------------------------------------------------------------- | :---------- | :------------------------------------------------------------------ |
| TM-01 | Secrets / Repo           | Committing `.env` secrets or keys to git                 |    P0    | `.gitignore` excludes `.env*` (except `.env.example`); secret-pattern scan in `check-boundaries.mjs`            | Implemented | `pnpm check:boundaries` + git review                                |
| TM-02 | Browser bundle           | Server secrets bundled into `apps/web`                   |    P0    | Explicit `envPrefix: 'VITE_'`, Zod `webEnvSchema`, ESLint + boundary script block server imports                | Implemented | `pnpm lint`, `pnpm check:boundaries`, `pnpm build`                  |
| TM-03 | API Gateway              | Cross-origin abuse via wildcard CORS                     |    P1    | Strict `CORS_ORIGINS` allowlist validated by Zod; rejects `*` and paths                                         | Implemented | `apps/api/src/__tests__/app.test.ts` & `env.test.ts`                |
| TM-04 | API Gateway              | Error/stack trace/secret leakage                         |    P1    | Centralized `handleApiError` and `handleNotFound`; pino header redaction; `EnvValidationError` omits raw values | Implemented | Unit/inject tests in `packages/config` & `apps/api`                 |
| TM-05 | API Gateway              | Oversized payloads & slow requests                       |    P2    | `bodyLimit` (1 MiB), `requestTimeout` / `connectionTimeout` (15 s)                                              | Implemented | 413 test in `app.test.ts`                                           |
| TM-06 | API Gateway              | Log injection / header spoofing via `x-request-id`       |    P2    | Regex validation (`^[a-zA-Z0-9_-]{8,128}$`), UUID fallback                                                      | Implemented | Request ID test in `app.test.ts`                                    |
| TM-07 | API Gateway              | Missing security headers / clickjacking                  |    P2    | `@fastify/helmet` with strict API CSP (`default-src 'none'`, `frame-ancestors 'none'`)                          | Implemented | Header assertion in `app.test.ts`                                   |
| TM-08 | CI/CD Infrastructure     | Compromised workflows or secret exfiltration on PRs      |    P1    | `permissions: { contents: read }`, frozen lockfile, no secrets exposed in CI                                    | Implemented | Manual review of `.github/workflows/ci.yml` (remote CI not yet run) |
| TM-09 | Supply Chain             | Vulnerable or malicious dependencies                     |    P1    | Committed `pnpm-lock.yaml`, pnpm default install-script blocking, `pnpm audit`                                  | Implemented | Local `pnpm audit`                                                  |
| TM-10 | API Auth / Authz         | BOLA/IDOR, BFLA, invalid JWTs                            |    P1    | Supabase Auth JWT verification + workspace membership checks                                                    | Deferred    | Planned auth/workspace phase                                        |
| TM-11 | Supabase DB              | Cross-workspace data exposure                            |    P0    | Mandatory RLS policies + negative cross-tenant tests                                                            | Deferred    | Planned database phase                                              |
| TM-12 | Local SQLite             | Data loss on crash, quota exhaustion, cross-device bleed |    P1    | Per-device DB isolation, transactional record + outbox writes, recovery                                         | Deferred    | Planned SQLite adapter phase                                        |
| TM-13 | Realtime Channels        | Forged/missed events corrupting state                    |    P1    | Treat Realtime as notification only; recover via persistent change log + checkpoints                            | Deferred    | Planned sync/Realtime phase                                         |
| TM-14 | Simulation / Public Demo | DoS / resource exhaustion / fault bleed into prod        |    P1    | Rate limits, duration/device/queue caps, strict prod isolation                                                  | Deferred    | Planned simulation & demo phases                                    |
| TM-15 | SDK Consumers            | Prototype pollution / deep JSON DoS                      |    P1    | Strict schema validation, bounded JSON depth & collection sizes                                                 | Deferred    | Planned protocol & SDK phases                                       |

## 4. Deferred Security Controls

- Rate limiting (`@fastify/rate-limit`) — deferred until public/authenticated endpoints exist.
- Supabase Auth JWT verification, session handling, OAuth redirect allowlists — deferred to Auth phase.
- PostgreSQL RLS policies and service-role authorization wrappers — deferred to Database phase.
- Full web-app CSP headers on static hosting edge — deferred to deployment/hosting phase.
- Automated secret-scanning action / SAST in GitHub Actions — evaluate once remote repo is connected.

## 5. Assumptions & Out-of-Scope Risks

- Phase 01 runs strictly locally with no production credentials, no exposed public network endpoint, and no persistent database.
- `apps/api` binds to `127.0.0.1` by default to prevent accidental LAN exposure during local development.
