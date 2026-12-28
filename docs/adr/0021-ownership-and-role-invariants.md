# ADR-0021: Ownership and Fixed Role Invariants

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 05 — Multi-Tenant Workspaces & Governance

## Context

Conflicting ownership columns (e.g., `workspaces.owner_id` alongside `workspace_members.role`) create split-brain bugs and concurrent transfer races.

## Decision

- Represent current ownership exclusively via `workspace_members.role = 'owner'` (`created_by` is immutable historical metadata only).
- Enforce at most one active owner per workspace via a PostgreSQL partial unique index on `workspace_members (workspace_id) WHERE role = 'owner' AND status = 'active'`.
- Keep exactly four fixed roles (`owner`, `admin`, `editor`, `viewer`); guest remains an isolated local access mode outside `workspace_members`.
- Execute ownership transfer atomically via `transfer_workspace_ownership_tx` (locks rows, verifies owner and active target member on a team workspace, demotes previous owner to `admin`, promotes target to `owner`, emits append-only audit event).
- Block owner removal, owner demotion, self-promotion, admin managing admins, and personal workspace transfers/invitations.

## Consequences

- **Positive:** Eliminates dual-source ownership drift and ownerless/multi-owner states under concurrency.
- **Negative:** Ownership transfer requires calling the atomic RPC rather than direct row updates.
