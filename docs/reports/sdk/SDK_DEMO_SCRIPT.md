# SyncLab SDK — Live Demonstration Script

Total runtime: **5–7 minutes**. Clearly announces whenever memory/mock adapters are used vs durable SQLite.

## Pre-Flight Checklist

- Ensure `@synclab/sdk`, `@synclab/react`, and `@synclab/cli` are built (`pnpm --filter @synclab/sdk --filter @synclab/react --filter @synclab/cli build`).
- Never paste or display real `.env` secrets or Supabase access tokens on screen.

## Part A — Browser SDK Explorer (`/sdk`, Non-Durable Memory Demo, ~2 min)

1. Open `/sdk` in the web app. Point out the explicit label indicating **in-memory storage and mock receipts** (non-durable demo mode).
2. Click **Initialize** → **Start** → observe lifecycle transition `created → ready → running`.
3. Click **Go offline**, then **Create** a task. Show:
   - Local record saved immediately (`revision: 1`)
   - Outbox shows `1` pending operation (`status: pending_sync`)
4. Click **Sync** while offline. Show structured error `NETWORK_UNAVAILABLE` and confirm the operation stays queued (never dropped).
5. Click **Go online**, then **Sync**. Show `acknowledgedCount: 1`, `pendingCount: 0`, and execution console timing rows.
6. Navigate to `/sdk/api` (show auto-generated method signatures), `/sdk/errors` (show 18 redacted error codes), and `/sdk/readiness` (point out `12/12` static snapshot + **Production limits** section honestly listing unencrypted local DB, `10,000`-row cap, and unverified soak/mobile tests).

## Part B — Terminal: Real Durable SQLite & Packed Consumer (~3 min)

Run from repository root (`d:\SyncLab`):

```powershell
# 1. Read-only CLI diagnostics (no network, no credentials)
node apps/cli/dist/bin/synclab.js doctor --format json

# 2. Honest convergence check without attached replicas (exits 10 = inconclusive)
node apps/cli/dist/bin/synclab.js verify convergence --format json
echo "Exit code: $LASTEXITCODE"

# 3. Full 9-tarball packed consumer test:
#    - Zero workspace: refs
#    - Strict NodeNext compile of quick-start.ts, node-example.ts, react-example.tsx
#    - All 5 ESM entry points imported
#    - React SSR render
#    - Real Node 24 file-backed SQLite reopen preserving pendingCount === 1
#    - CLI scaffold (`synclab init sdk-demo --template node`) + execution
pnpm exec node scripts/verify-sdk-consumer.mjs
```

Expected final line: `Isolated ESM, declarations, examples, SSR and SQLite restart PASS`

## Part C — Optional Live DB Proof (Read-Only, ~30 sec)

```powershell
# Safe aggregate RLS check — no writes, no secret values printed
Remove-Item Env:SUPABASE_ACCESS_TOKEN -ErrorAction SilentlyContinue
npx supabase db query --remote --read-only "SELECT count(*) AS total_tables, count(*) FILTER (WHERE rowsecurity) AS rls_enabled_tables FROM pg_tables WHERE schemaname = 'public';"
```

Expected output: `total_tables: 69`, `rls_enabled_tables: 69`.

## Local Fallback (If Web App or Network Is Unavailable)

If the dev server or Supabase link is offline during a presentation:

1. Show the saved raw evidence logs directly under [`docs/reports/sdk/evidence/`](./evidence/):
   - `sdk-test.log` (`19/19` SDK, `5/5` React, `6/6` CLI)
   - `sdk-consumer.log` (9-tarball isolated consumer proof)
   - `sdk-measure.log` (Memory & durable SQLite microbenchmarks)
   - `supabase-rls-readonly.json` (`69/69` public tables with RLS)
2. Run `node packages/sdk/measure.mjs` offline to demonstrate live SQLite creation, `10,000`-record overflow rejection (`RESOURCE_LIMIT_EXCEEDED`), and reopen recovery.
3. Explicitly tell reviewers: *"This fallback runs 100% locally against Node 24 SQLite and saved sanitized logs; no live network requests are made."*
