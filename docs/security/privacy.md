# SyncLab Privacy & Data Minimization Summary (Phase 04)

> This document describes actual implemented data handling. It does **not** claim GDPR, SOC 2, ISO 27001, or any formal compliance certification.

## Stored Identity Data (`public.profiles`)

- `id` — Supabase Auth UUID (`auth.users.id`)
- `display_name` — user-editable name (1–80 chars)
- `avatar_url` — optional `https://` URL (<= 512 chars)
- `created_at` / `updated_at` — immutable creation and update timestamps

Passwords, OAuth access/refresh tokens, email addresses, contacts, files, and calendar data are **not** stored in SyncLab application tables.

## Guest Mode

- Local-only (`sessionStorage` flag `synclab-guest-mode`).
- Zero cloud account creation, zero private workspace access, zero silent transfer into authenticated accounts.

## Security Event Retention (`public.security_events`)

- Records only minimal event metadata (`event_type`, optional `actor_id`, `request_id`, `outcome`, optional `resource_type`/`resource_id`, server `occurred_at`).
- Target retention: **90 days** (automated pruning job deferred to operations phase).

## Account Deletion & Workspace Transfer

- Self-service account deletion is deferred until multi-tenant workspace ownership and transfer rules are implemented in Phase 05+.
