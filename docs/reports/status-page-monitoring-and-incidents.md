# Status Page, Monitoring Charts & Incident History Report

## 1. Executive Summary

Investigated the live `https://synclab-api.onrender.com/status/public` data pipeline and identified **two real backend bugs** causing the suspicious `0 ms` database latency readings and the `0.00%` availability figure for `auth`.

Fixed both issues at their source and upgraded the frontend charts with timestamp-based positioning, gap breaks, subtle theme-aware area fills, synchronized crosshairs, rich interactive tooltips, and accessible raw sample tables.

> All changes remain **local only** (not pushed to GitHub per user instruction).

## 2. Root Cause Analysis

1. **Hardcoded `0 ms` Database Latency (`apps/api/src/modules/monitoring/routes.ts:529`):**
   - Live `/status/public` showed real PostgreSQL timings (`756 ms`, `698 ms`, `718 ms`) through `09:12:47Z`, then dropped sharply to **`0 ms`** on every check from `09:24:47Z` onward.
   - Cause: `POST /internal/status/ingest` unconditionally called `deps.dbVerification?.recordSuccess(0)` right after ingesting checks, overwriting the cached DB verification latency with literal `0` right before `/ready` returned it!
   - Fix: Removed `recordSuccess(0)` and recorded the actual elapsed PostgreSQL ingest duration (`performance.now() - ingestStarted`) only when `> 0`.
2. **`unknown` Checks Counted as Outages (`apps/api/src/modules/monitoring/status-helpers.ts:103`):**
   - Because `SUPABASE_PUBLISHABLE_KEY` is still not configured on the Cloudflare Worker, `/auth/v1/health` returns `401` and is honestly recorded as `unknown`.
   - `buildDailyWindow()` previously divided `successfulChecks + degradedChecks` by **`totalChecks`** (including `unknown` checks), displaying `0.00%` even when checks were unverified rather than confirmed failures.
   - Fix: Compute `availabilityPercent` over **known outcome checks** (`successfulChecks + degradedChecks + failedChecks`), returning `null` when `knownChecks === 0`.

## 3. UI & Chart Upgrades

- **[`StatusLatencyCharts.tsx`](../../apps/web/src/features/status/StatusLatencyCharts.tsx):**
  - Timestamp-based X-axis positioning (no equal index spacing).
  - Automatic gap breaks when consecutive samples exceed `3×` median interval (never draws fake lines across missed runs).
  - Subtle theme-aware `linearGradient` area fill (`useId()`).
  - **Synchronized vertical crosshair** across API and Database charts when hovering/focusing points.
  - Compact headers displaying **Latest**, **Median**, **P95**, and an icon-only `(i)` **`Popover`** with **Min**, **Max**, **Samples**, and metric definition.
  - Viewport-safe tooltips showing full timestamp, latency, semantic status badge, and check type.
  - Honest caveat label if historical readings still contain cached `0 ms` values.
  - Collapsible accessible **View raw samples** table (`<details>`).
- **[`UptimeBars.tsx`](../../apps/web/src/features/status/UptimeBars.tsx):** Displays `Unverified` when `availabilityPercent === null` and shows `Failed checks` explicitly in daily tooltips.

## 4. Verification Gates

| Gate                                   | Status    | Result                                                                         |
| :------------------------------------- | :-------- | :----------------------------------------------------------------------------- |
| `@synclab/api` typecheck, lint, test   | `PASS`    | `tsc`, `eslint src` (`0` errors), `monitoring.test.ts` (`8/8` passed)          |
| `@synclab/web` typecheck, lint, test   | `PASS`    | `tsc`, `eslint` (`0` errors), `status-page.test.tsx` (`5/5` passed, `axe` `0`) |
| `@synclab/web` & `@synclab/api` builds | `PASS`    | Both built cleanly (`StatusPage`: `33.35 kB` / `8.83 kB` gzip)                 |
| `pnpm check:docs`                      | `PASS`    | `340` markdown files, `372` internal links, `0` errors                         |
| GitHub push                            | `SKIPPED` | Kept local per user instruction                                                |

## 5. Pending User Actions for Live Production

1. Add **`SUPABASE_PUBLISHABLE_KEY`** (`sb_publishable_...` from `apps/api/.env`) in **Cloudflare Dashboard → `synclab-api-keepalive` → Settings → Variables and Secrets** so `/auth/v1/health` flips to **`operational`**.
2. When ready to deploy the `0 ms` DB latency fix and `unknown`-rollup fix to Render, tell me to commit and push to GitHub.
