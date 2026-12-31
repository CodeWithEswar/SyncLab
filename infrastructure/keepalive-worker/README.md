# SyncLab Free-Tier Deployment Guide (Vercel + Render + Supabase + Cloudflare Cron)

Zero-cost architecture for running SyncLab online:

- **Frontend (`apps/web`)** → Vercel Free (`apps/web/vercel.json`)
- **Backend (`apps/api`)** → Render Free (`render.yaml`, 512 MB RAM, 750 free hrs/mo)
- **Database & Auth** → Existing Supabase project (IPv4 Session Pooler `:5432` + strict TLS)
- **Keep-alive Cron** → Cloudflare Workers Free Cron Trigger (`infrastructure/keepalive-worker/`, every 12 min → `GET /health`)

## 1. Deploy Backend (`apps/api`) on Render

1. Connect this repository in **Render → New → Blueprint** (picks up root `render.yaml`).
2. Set the required dashboard env vars (never commit real secrets):
   - `CORS_ORIGINS` = `https://your-web-domain.vercel.app`
   - `SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY` = your Supabase publishable key
   - `DATABASE_URL` = IPv4 Session Pooler URI (`postgresql://postgres.<ref>:<rotated-password>@aws-1-eu-west-1.pooler.supabase.com:5432/postgres`)
   - `DATABASE_SSL_CA` = full contents of `prod-ca-2021.crt` (raw PEM or `\n`-escaped)
3. Verify `https://<your-api>.onrender.com/health` returns `200` and `/ready` reports all checks `ready`.

## 2. Deploy Frontend (`apps/web`) on Vercel

1. Import the repository with **Root Directory:** `apps/web` (`apps/web/vercel.json` is preconfigured).
2. Set Vercel env vars:
   - `VITE_APP_URL` = `https://your-web-domain.vercel.app`
   - `VITE_API_BASE_URL` = `https://<your-api>.onrender.com`
   - `VITE_SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = your Supabase publishable key
3. Add `https://your-web-domain.vercel.app/auth/callback` to **Supabase → Auth → URL Configuration → Redirect URLs**.

## 3. Deploy Keep-Alive Cron on Cloudflare Workers

1. Update `vars.API_HEALTH_URL` in `infrastructure/keepalive-worker/wrangler.jsonc` to `https://<your-api>.onrender.com/health` (must be `https://` and end in `/health` — never `/ready`).
2. Deploy with Wrangler:

```bash
cd infrastructure/keepalive-worker
npx wrangler deploy
```

> **Note:** Render Free gives 750 instance hours/month (`31 × 24 = 744 hrs`). Run **only one** free web service in that Render workspace so it stays within the free quota.
