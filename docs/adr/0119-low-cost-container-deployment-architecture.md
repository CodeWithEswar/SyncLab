# ADR 0119: Low-Cost Container-Based Deployment Architecture

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 39 (Production Deployment & Release Engineering)

## Context

SyncLab is a portfolio and open-source distributed systems platform. Introducing Kubernetes, Redis, or Kafka adds significant cost and operational burden with zero current necessity.

## Decision

Target a simple low-cost topology: static Vite SPA hosting (`apps/web/vercel.json`) with SPA rewrites and security headers, single pinned multi-stage non-root Node 24 container (`infrastructure/docker/Dockerfile.api`) for `@synclab/api`, managed Supabase PostgreSQL/Auth/Realtime, and local client-side SQLite WASM + OPFS.

## Consequences

- Planning budget target stays modest (`₹150`/month API + `₹800`/year domain = `₹2,600`/year planning assumption, excluding taxes/overages).
- Deliberately avoids blind COOP/COEP headers in `vercel.json` until verified against Google OAuth popups/redirects.
