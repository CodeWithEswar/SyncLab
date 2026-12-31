# SyncLab Production Infrastructure Report

**Date:** 2026-12-31
**Latest Deployed Commit:** `01fe19e` (`main` & `feat/phase-40-r5-editorial-landing`)
**Cost Tier:** \$0 / month (Vercel Hobby + Render Free + Supabase Free + Cloudflare Workers Free)

> **Security note:** No secrets, database passwords, tokens, or certificate payloads are stored in this report.

---

## 1. Architecture Overview

```mermaid
flowchart LR
  User["User Browser"] --> Web["Vercel (apps/web)\nhttps://synclb.vercel.app"]
  Web -->|"Bearer JWT + CORS"| Api["Render Web Service (apps/api)\nhttps://synclab-api.onrender.com"]
  Web -->|"OAuth PKCE + Realtime"| SupaAuth["Supabase Auth & Realtime\nhjsiyzrakjhedsnewjjy"]
  Api -->|"Strict TLS + prod-ca-2021.crt\nIPv4 Session Pooler :5432"| SupaPG["Supabase PostgreSQL 17.12"]
  Api -->|"User-JWT Fallback / Profiles"| SupaREST["Supabase PostgREST"]
  CFCron["Cloudflare Worker\nsynclab-api-keepalive"] -->|"*/12 * * * * GET /health"| Api
  CFCron -->|"0 */6 * * * POST /internal/keepalive"| Api
  CFCron -->|"0 */6 * * * GET /auth/v1/health"| SupaAuth
```

---

## 2. Live Verification Snapshot (`2026-12-31T08:13Z`)

| Service / Endpoint                          | Status | Live Result                                                                                                                              |
| :------------------------------------------ | :----: | :--------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend (`https://synclb.vercel.app`)      | `PASS` | HTTP `200 OK`                                                                                                                            |
| Render Liveness (`/health`)                 | `PASS` | HTTP `200 OK` · `ACAO: https://synclb.vercel.app`                                                                                        |
| Render Readiness (`/ready`)                 | `PASS` | HTTP `200 OK` · **All 5 checks `ready`** (`database` & `postgres` verified live at **`723ms`**, `collections` via **Direct PostgreSQL**) |
| Render Monitoring (`/status/monitoring`)    | `PASS` | HTTP `200 OK` · returns `render_api` and `supabase_db` rows from `public.service_keepalive_status`                                       |
| CORS Preflight (`OPTIONS /v1/workspaces`)   | `PASS` | HTTP `204` · `ACAO: https://synclb.vercel.app` · `ACAC: true`                                                                            |
| Auth Guard (`GET /v1/workspaces`)           | `PASS` | HTTP `401 AUTH_REQUIRED`                                                                                                                 |
| Cloudflare Worker (`synclab-api-keepalive`) | `PASS` | 2 cron triggers active, Logs `true`, Traces `true`, `workers.dev` disabled                                                               |

---

## 3. Component-by-Component Breakdown

### A. Frontend — Vercel (`apps/web`)

- **Live URL:** `https://synclb.vercel.app`
- **Branch:** `main` (`01fe19e`)
- **Root Directory:** `apps/web`
- **Config:** [`apps/web/vercel.json`](../../apps/web/vercel.json) — SPA rewrites, immutable `/assets/*` cache, security headers (`nosniff`, `DENY`, `strict-origin-when-cross-origin`, `Permissions-Policy`).
- **Environment variables (public `Config`, zero server secrets):**
  - `VITE_APP_NAME=SyncLab`
  - `VITE_APP_URL=https://synclb.vercel.app`
  - `VITE_API_BASE_URL=https://synclab-api.onrender.com`
  - `VITE_SUPABASE_URL=https://hjsiyzrakjhedsnewjjy.supabase.co`
  - `VITE_SUPABASE_PUBLISHABLE_KEY` _(public publishable key)_
- **Overview health updates:** `OverviewPage.tsx` reflects live-verified `Ready` (green) for `Supabase profiles` and `Direct PostgreSQL`, and **`Cloud + Local`** for `Sync engine` once Direct PostgreSQL verification succeeds.

### B. Backend API — Render (`apps/api`)

- **Live URL:** `https://synclab-api.onrender.com`
- **Plan / Region:** Free (`512 MB RAM`, `0.1 CPU`, `750 hrs/mo`) · Frankfurt (EU Central, close to Supabase `eu-west-1`)
- **Branch:** `main` (`01fe19e`) · **Root Directory:** _(repo root)_
- **Build Command:** `corepack enable && pnpm install --frozen-lockfile && pnpm --filter @synclab/api... build`
- **Start Command:** `node apps/api/dist/server.js`
- **Health Check Path:** `/health`
- **Blueprint file:** [`render.yaml`](../../render.yaml)
- **Strict-TLS PostgreSQL wiring:**
  - Added inline `DATABASE_SSL_CA` support (raw PEM or `\n`-escaped) in [`env.ts`](../../apps/api/src/env.ts), [`app.ts`](../../apps/api/src/app.ts), [`postgres-adapter/src/config.ts`](../../packages/postgres-adapter/src/config.ts), and [`postgres-adapter/src/client.ts`](../../packages/postgres-adapter/src/client.ts) so PaaS hosts work without mounted cert files while preserving `rejectUnauthorized: true`.
  - Uses IPv4 Session Pooler (`aws-1-eu-west-1.pooler.supabase.com:5432`, user `postgres.hjsiyzrakjhedsnewjjy`) because the direct `db.*.supabase.co` host is IPv6-only.
- **Monitoring & verification endpoints:**
  - [`apps/api/src/modules/monitoring/routes.ts`](../../apps/api/src/modules/monitoring/routes.ts)
  - `POST /internal/keepalive` — constant-time `crypto.timingSafeEqual` check on `KEEPALIVE_SECRET`; executes `SELECT 1` latency probe + atomic upsert into `public.service_keepalive_status`.
  - `GET /status/monitoring` — public safe aggregate JSON (`Cache-Control: no-store`, zero secrets/raw errors).
  - Non-blocking startup warm probe (`SELECT 1 AS ok`) + per-app `DbVerificationTracker` feeds `/ready` honestly without adding DB queries per `/ready` poll.
- **Collections fallback resilience:**
  - [`supabase-collection-repository.ts`](../../apps/api/src/modules/collections/supabase-collection-repository.ts) provides user-JWT PostgREST fallback when `DATABASE_URL` is absent; in production on Render, `collections` runs over **Direct PostgreSQL**.

### C. Database & Auth — Supabase (`hjsiyzrakjhedsnewjjy`, `eu-west-1`, PG 17.12)

- **Connection Mode:** IPv4 Session Pooler (`:5432`) with strict TLS (`prod-ca-2021.crt` — local copy gitignored at `apps/api/certs/`).
- **Migrations applied & recorded in `supabase_migrations.schema_migrations`:**
  - `20261231011000` — `fix_workspace_role_of_grants`
  - `20261231012200` — `security_and_rls_hardening`
  - `20261231021000` — `governance_audit_triggers`
  - `20261231024000` — `workspace_avatar_config`
  - `20261231025500` — `rls_lifecycle_guard_triggers`
  - `20261231031000` — `invitation_lifecycle_rpcs`
  - `20261231032500` — `invitation_summary_and_decline`
  - `20261231033000` — `invitation_summary_workspace_id`
  - `20261231033500` — `profiles_select_workspace_comembers`
  - `20261231034000` — `member_lifecycle_rpcs`
  - `20261231040000` — `notifications_system`
  - `20261231043000` — `profiles_select_notification_actors`
  - `20261231050000` — `service_keepalive_status`
- **Monitoring table (`public.service_keepalive_status`):**
  - Bounded to 2 rows (`render_api`, `supabase_db`); tracks `status`, `http_status`, `latency_ms`, `last_checked_at`, `last_healthy_at`, `consecutive_failures`, `total_pings`, `last_error`, `updated_at`.
  - RLS enabled; `PUBLIC` and `anon` revoked; verified **`authenticated: SELECT` only**.
  - Currently seeded (`total_pings: 0`, awaiting first scheduled `0 */6 * * *` tick at `12:00 UTC` / `17:30 IST`, or manual POST with `-ContentType 'application/json' -Body '{}'`).

### D. Keep-Alive Scheduler — Cloudflare Workers (`synclab-api-keepalive`)

- **Account:** **NXTQR** (`f4ea9d850221308d2cbf9d2164778138`)
- **Source & Config:** [`infrastructure/keepalive-worker/src/index.ts`](../../infrastructure/keepalive-worker/src/index.ts), [`wrangler.jsonc`](../../infrastructure/keepalive-worker/wrangler.jsonc), [`README.md`](../../infrastructure/keepalive-worker/README.md)
- **Compatibility Date:** `2026-04-01`
- **Exposure:** `workers.dev` **disabled** (private cron-only Worker).
- **Observability:** Workers **Logs** `enabled` (`persist: true`, `head_sampling_rate: 1`), **Traces** `enabled` (`persist: true`, `head_sampling_rate: 1`).
- **Bindings (verified names & types only):**
  - `API_HEALTH_URL` (`plain_text`) → `https://synclab-api.onrender.com/health`
  - `API_KEEPALIVE_URL` (`plain_text`) → `https://synclab-api.onrender.com/internal/keepalive`
  - `SUPABASE_HEALTH_URL` (`plain_text`) → `https://hjsiyzrakjhedsnewjjy.supabase.co/auth/v1/health`
  - `KEEPALIVE_SECRET` (**currently `plain_text`** — see Section 4 action item)
- **Cron Triggers:**
  - `*/12 * * * *` → `GET /health` (keeps Render Free awake within 750 hrs/mo quota)
  - `0 */6 * * *` → `POST /internal/keepalive` (real PostgreSQL read+write every 6 hrs to prevent Supabase Free 7-day pause) + `GET /auth/v1/health` fallback heartbeat

### E. Repository & Git History

- Remote: `https://github.com/CodeWithEswar/SyncLab.git`
- Both `main` and `feat/phase-40-r5-editorial-landing` are fast-forwarded to **`01fe19e`**.
- Commits pushed during deployment setup:
  - `318bf0e` — design system, governance, notifications, project integration, `render.yaml`, `infrastructure/keepalive-worker/`, inline `DATABASE_SSL_CA`
  - `f05b1c3` — live Render URL & compatibility date synced in `wrangler.jsonc`
  - `31433cb` — `service_keepalive_status` migration, `/internal/keepalive`, `/status/monitoring`, dual-cron Worker
  - `01fe19e` — live-verified DB readiness snapshot in `/ready` + `Cloud + Local` Overview indicator
- Secret safety: `.env`, `apps/api/.env`, `apps/web/.env.local`, and `apps/api/certs/` are all gitignored; secret scan returned **`0` hits**.

---

## 4. Remaining Security Hardening & Follow-Ups

| Priority | Action                                                                                                                                                                      | Where                                                           |
| :------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------- |
|  **P1**  | Rotate Supabase DB password (previously shared in chat) and update `DATABASE_URL`                                                                                           | Supabase → Database Settings, Render Env, local `apps/api/.env` |
|  **P1**  | Convert `KEEPALIVE_SECRET` on Cloudflare from `plain_text` to **`Secret` (`secret_text`)** and rotate to a fresh 64-char secret (earlier value appeared in screenshot)      | Cloudflare Worker Settings + Render Env                         |
|  **P2**  | Confirm Supabase Auth **Site URL** = `https://synclb.vercel.app` and **Redirect URLs** include `https://synclb.vercel.app/auth/callback`                                    | Supabase → Auth → URL Configuration                             |
|  **P2**  | Optionally enable **Enforce SSL on incoming connections** (strict TLS with `prod-ca-2021.crt` is already verified)                                                          | Supabase → Database → SSL Configuration                         |
|  **P2**  | Run one manual `POST /internal/keepalive` check (with `-ContentType 'application/json' -Body '{}'`) or wait for `12:00 UTC` tick to confirm `total_pings` increments to `1` | PowerShell / Supabase Table Editor                              |
|  **P3**  | Back `@fastify/rate-limit` with a shared store (e.g. Upstash Redis) before scaling Render past 1 instance                                                                   | Future scaling                                                  |
|  **P3**  | Add `public.collections` audit trigger + `collection.*` registry entries so collection edits appear in Project Overview Recent Activity                                     | Future migration                                                |
|  **P3**  | Clean up local scratch files `.api-probe.err` and `.api-probe.out` (untracked)                                                                                              | Local workspace                                                 |
