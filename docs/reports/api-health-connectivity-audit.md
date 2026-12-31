# SyncLab — API Health & Infrastructure Connectivity Audit

**Date:** 2026-12-30  
**Scope:** Diagnose and resolve `API (/health): Unreachable` on `/overview`, verify live backend readiness and CORS alignment, fix frontend health-check timeout handling, and synchronize installation documentation (`APP-DOC-SYNC`).

## 1. Executive Summary

The Overview dashboard reported `API (/health): Unreachable` and `API version: Unavailable` because the separate Fastify backend service (`@synclab/api`) was **not listening on port `4000`**. The previous background `pnpm --filter @synclab/api dev` process (`tsx watch src/server.ts`) hung on Windows with zero output. In addition, three contributing defects were identified and fixed:

1. **Missing `.env` loading in `@synclab/api` scripts (`P1`):** Neither `dev` nor `start` loaded `apps/api/.env`, causing `CORS_ORIGINS` (defaulting to `http://localhost:5173` only, excluding Vite's `http://127.0.0.1:5173`), `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY` to be ignored at runtime.
2. **Stuck-in-`checking` timeout bug in `useApiHealth` (`P2`):** When the 4-second `REQUEST_TIMEOUT_MS` timer aborted the fetch request, the `catch` block skipped updates whenever `controller.signal.aborted` was `true`, leaving the UI stuck on `Checking…`. Success branches also lacked active-controller guards against overlapping requests.
3. **Incomplete `CORS_ORIGINS` default in `apps/api/.env.example` (`P3`):** The template listed only `http://localhost:5173`, whereas `apps/web/vite.config.ts` serves on `host: '127.0.0.1', port: 5173`.

`Authentication: Guest (local)` is **not** a missing-config error: `apps/web/.env.local` exists with all 5 `VITE_*` keys populated (including `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`). Guest mode reflects the active local browser session rather than missing frontend Supabase configuration.

## 2. Environment & Architecture Findings (Sanitized)

| Surface               | Status          | Evidence (no secrets exposed)                                                                                                                                                                                                      |
| :-------------------- | :-------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js runtime       | `v24.18.0`      | Matches root `engines.node` (`>=22.0.0 <25.0.0`); supports `--env-file-if-exists=.env`.                                                                                                                                            |
| `apps/web/.env.local` | Present         | All 5 keys set: `VITE_APP_NAME`, `VITE_APP_URL` (`http://localhost:5173`), `VITE_API_BASE_URL` (`http://localhost:4000`), `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.                                                    |
| `apps/api/.env`       | Present         | `NODE_ENV=development`, `HOST=127.0.0.1`, `PORT=4000`, `CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`, `SUPABASE_URL` (set), `SUPABASE_PUBLISHABLE_KEY` (set), `SUPABASE_SECRET_KEY` (empty), `DATABASE_URL` (absent). |
| Vite web dev server   | Running         | Listening on `http://127.0.0.1:5173`; `GET /overview` returned `HTTP 200`.                                                                                                                                                         |
| Fastify API server    | Fixed & running | Previously hung with no listener on `:4000`; now running via `node --env-file-if-exists=.env --watch --import tsx src/server.ts` (PID `5644`).                                                                                     |

## 3. Root-Cause Fixes Applied

- [`apps/api/package.json`](../../apps/api/package.json):
  - Updated `dev` from `tsx watch src/server.ts` to `node --env-file-if-exists=.env --watch --import tsx src/server.ts` (fixes Windows hang and loads `apps/api/.env` automatically without failing when `.env` is absent in CI).
  - Updated `start` from `node dist/server.js` to `node --env-file-if-exists=.env dist/server.js`.
- [`apps/api/.env.example`](../../apps/api/.env.example):
  - Updated `CORS_ORIGINS` example to `http://localhost:5173,http://127.0.0.1:5173` and noted automatic `.env` loading.
- [`apps/web/src/hooks/useApiHealth.ts`](../../apps/web/src/hooks/useApiHealth.ts):
  - Added `let timedOut = false` so request timeouts transition cleanly to `'unreachable'` instead of staying stuck in `'checking'`, while unmount aborts remain silent.
  - Added `controllerRef.current !== controller` guards on post-`await` response and JSON parsing paths to prevent stale overlapping probes from overwriting newer state.
- [`apps/web/src/__tests__/use-api-health.test.ts`](../../apps/web/src/__tests__/use-api-health.test.ts):
  - Added 5 unit tests covering `reachable` with version, `unreachable` on HTTP `503` (clearing stale version), `unknown` on unexpected payload, timeout transitioning to `unreachable`, and silent unmount abort.
- [`apps/web/src/features/docs/pages/InstallationPage.tsx`](../../apps/web/src/features/docs/pages/InstallationPage.tsx) (`APP-DOC-SYNC`):
  - Clarified `CORS_ORIGINS` should include `http://127.0.0.1:5173` to match Vite dev.
  - Noted automatic `--env-file-if-exists=.env` loading for backend variables.
  - Added troubleshooting row for `Overview shows API health as Unreachable`.

## 4. Before vs. After Live Endpoint Verification

### Before

- `netstat -ano | findstr :4000`: no listening socket.
- `curl.exe -i http://localhost:4000/health`: `curl: (7) Failed to connect`.
- `curl.exe -i http://127.0.0.1:4000/health`: `curl: (7) Failed to connect`.
- `curl.exe -i http://127.0.0.1:4000/ready`: `curl: (7) Failed to connect`.

### After (PID `5644` listening on `127.0.0.1:4000`)

| Probe                                                                       | HTTP Status     | Key Response / Header Evidence                                                                                                                                                                                                                               |
| :-------------------------------------------------------------------------- | :-------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET http://localhost:4000/health`                                          | `200 OK`        | `{"status":"ok","service":"synclab-api","version":"0.1.0",...}`                                                                                                                                                                                              |
| `GET http://127.0.0.1:4000/health`                                          | `200 OK`        | `{"status":"ok","service":"synclab-api","version":"0.1.0",...}`                                                                                                                                                                                              |
| `GET http://127.0.0.1:4000/ready`                                           | `200 OK`        | `runtime: ready` (required), `auth: ready` (`Supabase Auth token verifier configured.`), `database: ready` (`User-scoped Supabase profile repository initialized (connection unverified).`), `postgres: not_configured` (`DATABASE_URL is not configured.`). |
| `GET http://localhost:4000/health` (`Origin: http://127.0.0.1:5173`)        | `200 OK`        | `access-control-allow-origin: http://127.0.0.1:5173`, `access-control-allow-credentials: true`, `access-control-expose-headers: X-Request-Id`.                                                                                                               |
| `GET http://localhost:4000/health` (`Origin: http://localhost:5173`)        | `200 OK`        | `access-control-allow-origin: http://localhost:5173`, `access-control-allow-credentials: true`.                                                                                                                                                              |
| `OPTIONS http://localhost:4000/health` (`Origin: https://evil.example.com`) | `404 Not Found` | Untrusted origin rejected; no `access-control-allow-origin` header emitted.                                                                                                                                                                                  |
| `GET http://127.0.0.1:5173/overview`                                        | `200 OK`        | Vite dev server healthy.                                                                                                                                                                                                                                     |

## 5. Quality Gates

| Gate                                               | Status           | Command / Result                                                                                                                                                                      |
| :------------------------------------------------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Prettier (`format:check` on changed files)         | `PASS`           | `npx prettier --check ...` → `PRETTIER=0`                                                                                                                                             |
| ESLint (`@synclab/web` changed files)              | `PASS`           | `eslint src/hooks/useApiHealth.ts src/__tests__/use-api-health.test.ts src/features/docs/pages/InstallationPage.tsx` → `ESLINT_WEB=0`                                                 |
| Typecheck (`@synclab/api`)                         | `PASS`           | `pnpm --filter @synclab/api typecheck` → `TYPECHECK_API=0`                                                                                                                            |
| Typecheck (`@synclab/web`)                         | `PASS`           | `pnpm --filter @synclab/web typecheck` → `TYPECHECK_WEB=0`                                                                                                                            |
| API test suite                                     | `PASS`           | `pnpm --filter @synclab/api test` → 20 test files, 37 tests passed (`TEST_API=0`)                                                                                                     |
| Web health & overview tests                        | `PASS`           | `vitest run src/__tests__/use-api-health.test.ts src/__tests__/overview.test.tsx` → 2 test files, 7 tests passed, 0 `axe-core` violations (`TEST_WEB=0`)                              |
| Documentation link check                           | `PASS`           | `pnpm check:docs` → 340 markdown files, 372 internal links, 0 errors                                                                                                                  |
| Boundary & hygiene check                           | `PASS`           | `pnpm check:boundaries` → 15 workspace packages, 0 violations                                                                                                                         |
| Shared package export check                        | `PASS`           | `pnpm check:exports` → 619 source files across 12 packages                                                                                                                            |
| Live API build (`dist/`)                           | `NOT APPLICABLE` | No TypeScript source changes in `apps/api/src/`; existing `apps/api/dist/server.js` preserved.                                                                                        |
| Live browser DevTools Network screenshot           | `BLOCKED`        | No browser automation performed in this CLI audit turn; refresh `/overview` in the browser to confirm live green `Reachable` dot and version `0.1.0`.                                 |
| Live Supabase database query / `DATABASE_URL` pool | `BLOCKED`        | `/ready` explicitly notes Supabase connection is unverified by configuration initialization, `SUPABASE_SECRET_KEY` is empty, and `DATABASE_URL` is not configured in `apps/api/.env`. |

## 6. Follow-Up Notes

- If you need direct PostgreSQL adapter endpoints (sync push/pull/collections backed by `@synclab/postgres-adapter`), set `DATABASE_URL` in `apps/api/.env`.
- If you need persistent server-side `security_events` auditing, set the server-only `SUPABASE_SECRET_KEY` in `apps/api/.env` (never in `apps/web/.env.local`).
- Refresh `http://127.0.0.1:5173/overview` and click **Recheck API** to verify the live browser shows `API health: Reachable` and `API version: 0.1.0`.
