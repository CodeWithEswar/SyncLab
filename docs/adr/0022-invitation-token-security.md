# ADR-0022: Cryptographic Invitation Token Security

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 05 — Multi-Tenant Workspaces & Governance

## Context

SyncLab needs team workspace invitations without exposing reusable bearer tokens in database dumps, URLs, logs, or referrers, and without falsely claiming an email provider exists.

## Decision

- Generate 256-bit CSPRNG raw tokens (`crypto.randomBytes(32).toString('base64url')`).
- Persist only the 64-character lowercase SHA-256 hex digest (`token_hash`) in `workspace_invitations` (DB check constraint enforces format; owner role cannot be invited).
- Bind acceptance strictly to the verified authenticated user email (`auth.email`), exact hash match, `status = 'pending'`, and `expires_at > now()` inside atomic RPC `accept_workspace_invitation_tx` (prevents replay and concurrent double-acceptance).
- Strip `?token=` from browser URLs immediately on `/invitations/accept` via `window.history.replaceState`.
- Support revocation and reissue (rotating `token_hash` immediately invalidates prior links).
- Honestly expose `emailDeliveryConfigured: false` with a one-time copy-link UI until an outbound email provider is configured.

## Consequences

- **Positive:** Database read leaks cannot redeem pending invitations; single-use acceptance is concurrency-safe.
- **Negative:** Administrators must deliver generated links through a trusted out-of-band channel until email delivery is added.
