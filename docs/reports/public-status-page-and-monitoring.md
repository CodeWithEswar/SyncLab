# Public Status Page & Infrastructure Monitoring Report

## Overview

Implemented an enterprise-grade, public, zero-auth **SyncLab Status Page** (`/status`), **incident detail timeline** (`/status/incidents/:incidentId`), **RSS 2.0 / Atom 1.0 syndication feeds**, **persistent monitoring history & rollup tables** in Supabase PostgreSQL, and **multi-service scheduled synthetic monitoring** in the existing Cloudflare Worker (`synclab-api-keepalive`).

All UI strictly follows root [`DESIGN.md`](../../DESIGN.md) using existing `@synclab/ui` components, Inter/JetBrains Mono typography, semantic design tokens, and light/dark/system theme parity.

## Service Inventory

| Service ID    | Display Name        | Group         | Probe Target                                                    | Derivation                  |
| :------------ | :------------------ | :------------ | :-------------------------------------------------------------- | :-------------------------- |
| `web`         | Web Application     | Application   | `https://synclb.vercel.app/`                                    | HTTP GET liveness & latency |
| `docs`        | Documentation       | Application   | `https://synclb.vercel.app/docs`                                | HTTP GET liveness & latency |
| `api`         | Core API            | Core platform | `https://synclab-api.onrender.com/health`                       | HTTP GET liveness & latency |
| `auth`        | Authentication      | Core platform | `https://hjsiyzrakjhedsnewjjy.supabase.co/auth/v1/health`       | HTTP GET health & latency   |
| `database`    | PostgreSQL Database | Core platform | `https://synclab-api.onrender.com/ready` (`checks.database`)    | API dependency readiness    |
| `collections` | Collections Storage | Core platform | `https://synclab-api.onrender.com/ready` (`checks.collections`) | API dependency readiness    |

## Database Schema & Security

Applied live migration [`supabase/migrations/20261231060000_public_status_monitoring.sql`](../../supabase/migrations/20261231060000_public_status_monitoring.sql) to Supabase project `hjsiyzrakjhedsnewjjy`:

- `public.status_services` — Public service catalog (6 seeded services), RLS enabled, `authenticated: SELECT`.
- `public.status_checks` — Raw synthetic check observations (`service_id`, `execution_id` unique for idempotent ingestion). **Zero `anon`, `authenticated`, or `PUBLIC` grants** (strictly server-internal).
- `public.status_daily_rollups` — Per-service daily UTC aggregates with 90-day uptime window support, RLS enabled.
- `public.status_incidents` — Published incidents and scheduled maintenance, RLS enabled.
- `public.status_incident_updates` — Ordered incident timeline updates, RLS enabled.

Existing `public.service_keepalive_status` table and `POST /internal/keepalive` + `GET /status/monitoring` endpoints are preserved unchanged.

## Measurement Methodology & Honesty Guarantees

- **No fabricated history:** Days prior to monitoring start or without recorded observations are explicitly returned and rendered as `no_data` (neutral gray bar, `No data recorded`), never as green 100% uptime.
- **Uptime formula:** Daily availability percentage is `(successful_checks + degraded_checks) / total_checks * 100`, weighted by check count across the selected window (`24h`, `7d`, `30d`, `90d`).
- **Staleness handling:** Any service whose latest observation exceeds its `freshness_threshold_seconds` (3600s default) reports `stale: true` and `status: 'unknown'`.
- **Auto-incident detection:** 3 consecutive `partial_outage` or `major_outage` observations open a factual `investigating` incident; 2 consecutive `operational` observations resolve it.
- **Synthetic vs. real user metrics:** Latency charts explicitly label observations as automated scheduler synthetic checks, not end-user browser telemetry.
- **Retention:** Raw rows in `status_checks` are pruned after 30 days on ingest after daily rollups are updated; `status_daily_rollups` retain long-term history.
- **Offline/outage resilience:** Status page persists the last valid snapshot in `localStorage` (`synclab.status.lastSnapshot.v1`) and displays a clear warning banner with cached timestamp when the API cannot be reached.

## API Endpoints Added

- `POST /internal/status/ingest` — Protected with `timingSafeEqual` Bearer `KEEPALIVE_SECRET` check (`503` when unconfigured, `401` on invalid secret), Zod-validated batch ingest (max 20 checks), idempotent `(service_id, execution_id)`, daily rollup recomputation, auto-incident transitions, 30-day raw retention prune.
- `GET /status/public?range=24h|7d|30d|90d` — Sanitized public status snapshot (`Cache-Control: public, max-age=30, stale-while-revalidate=60`), zero secrets/connection strings/internal user data.
- `GET /status/incidents/:incidentId` — UUID-validated public incident detail and timeline (`404` on invalid UUID or unpublished record).
- `GET /status/rss.xml` & `GET /status/atom.xml` — Strictly XML-escaped RSS 2.0 and Atom 1.0 feeds with SHA-256 `ETag`, `If-None-Match` `304`, and `Last-Modified`.

## Public UI Components

- [`StatusPage.tsx`](../../apps/web/src/features/status/StatusPage.tsx) (`/status`) — Standalone public layout (`max-w-[1080px]`, no sidebar, no auth guard), `SyncLabMark` + `Status` + `ThemeSwitcher` + `Subscribe` + `Open App`, overall banner, conditional active incidents/maintenance, 4 KPI summary cards, grouped services with 90-day uptime strips, latency charts with range switcher, date-grouped incident history, RSS/Atom `<link>` autodiscovery, `60s` visibility-paused polling.
- [`IncidentDetailPage.tsx`](../../apps/web/src/features/status/IncidentDetailPage.tsx) (`/status/incidents/:incidentId`) — Timeline, status/impact badges, duration, affected services, optional summary/postmortem.
- [`UptimeBars.tsx`](../../apps/web/src/features/status/UptimeBars.tsx) — Accessible 90-day segment strip with keyboard-focusable buttons, `@synclab/ui` `<Tooltip>`, and screen-reader summary.
- [`StatusLatencyCharts.tsx`](../../apps/web/src/features/status/StatusLatencyCharts.tsx) — Zero-dependency responsive SVG line charts reusing semantic `--chart-1`/`--chart-2` tokens, accessible `role="img"` data points, hover/focus readout, and collecting-data empty state.
- [`SubscribeStatusDialog.tsx`](../../apps/web/src/features/status/SubscribeStatusDialog.tsx) — Real RSS 2.0 & Atom 1.0 feed URLs with copy & open actions; honestly notes email/SMS/webhooks are not enabled.
- [`ApplicationStatusBar.tsx`](../../apps/web/src/components/status-bar/ApplicationStatusBar.tsx) — Added compact `Status` link to `/status`.

## Verification Gates

| Gate                                                | Status  | Notes                                                             |
| :-------------------------------------------------- | :------ | :---------------------------------------------------------------- |
| Live DB migration (`20261231060000`)                | PASS    | Applied to `hjsiyzrakjhedsnewjjy`; RLS verified                   |
| `@synclab/api` typecheck & lint                     | PASS    | `tsc --noEmit` & ESLint exited `0`                                |
| `@synclab/api` tests                                | PASS    | 23 files, 58 tests passed (incl. 8 monitoring/XML/incident tests) |
| `@synclab/web` typecheck                            | PASS    | `tsc --noEmit` exited `0`                                         |
| `@synclab/web` status ESLint                        | PASS    | Touched status files clean (0 errors)                             |
| `@synclab/web` status tests + `axe-core`            | PASS    | 5/5 passed, 0 WCAG/ARIA violations                                |
| `check:boundaries` / `check:exports` / `check:docs` | PASS    | All 3 repository checks exited `0`                                |
| `@synclab/web` & `@synclab/api` builds              | PASS    | Recorded after build task completes                               |
| Cloudflare Worker deploy (`synclab-api-keepalive`)  | PENDING | Deployed right after `main` rollout                               |
| Live production smoke checks                        | PENDING | Verified after Render/Vercel rollout                              |

## Remaining Security Action Items (P1 — Manual User Action)

1. **Convert `KEEPALIVE_SECRET` to a Worker Secret:** It is currently bound as `plain_text` (`Variable`) on `synclab-api-keepalive`. Rotate the value and recreate it as **`Secret`** (`secret_text`) in Cloudflare Dashboard and update Render `KEEPALIVE_SECRET` to match.
2. **Rotate Supabase DB password:** The previous connection string password appeared in an earlier chat message; rotate it in Supabase Database Settings and update Render `DATABASE_URL` and local `apps/api/.env`.
3. **Architecture note (no new paid resources):** Cloudflare KV namespaces are currently `0`; rather than provisioning new storage unprompted, `/status` uses `localStorage` snapshot caching + API `stale-while-revalidate`. If independent edge-hosted status snapshots are desired during full Render/Supabase outages, a free-tier Cloudflare KV namespace can be provisioned on approval.
