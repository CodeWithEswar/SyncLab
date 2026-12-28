# ADR-0027: Local Database Scope Isolation and Web Locks Coordination

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 07 — Offline-First SQLite Engine & Crash-Safe Persistence

## Context

Sharing one browser SQLite file across multiple accounts, workspaces, or virtual devices risks cross-account leakage and silent corruption when multiple tabs open the same persistent file simultaneously.

## Decision

- Partition every database strictly by `(accountId, workspaceId, projectId, deviceId, isGuest)`.
- Derive collision-resistant, path-traversal-proof database IDs (`synclab-acct-<16hex>` / `synclab-guest-<16hex>`) via `deriveDatabaseId()` — rejecting emails, slashes, and control characters.
- Store ownership metadata in `local_metadata` and reject reopens with `DATABASE_SCOPE_MISMATCH` if metadata conflicts.
- Coordinate exclusive writer access across tabs using the **Web Locks API** (`navigator.locks.request(..., { mode: 'exclusive', ifAvailable: true })`). Return `DATABASE_LOCK_UNAVAILABLE` if another tab owns the writer lock.
- Never use `localStorage` or `BroadcastChannel` as a locking primitive.

## Consequences

- **Positive:** Structural isolation across accounts, workspaces, guests, and devices; eliminates multi-tab write races.
- **Negative:** Second tabs cannot write concurrently to the same device database until the owning tab closes or releases the lock.
