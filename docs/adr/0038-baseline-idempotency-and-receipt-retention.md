# ADR-0038: Baseline Authoritative Idempotency & Operation Receipt Retention

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 11 — Real Push Synchronization Engine

## Context

Under at-least-once HTTP transport, timeouts or lost post-commit responses cause clients to replay identical operations. Without durable server-side duplicate protection, retries double-apply mutations.

## Decision

1. Enforce `UNIQUE (workspace_id, project_id, operation_id)` on `public.operation_receipts` with a 64-char SHA-256 `operation_fingerprint` and explicit `expires_at` retention horizon (default 90 days).
2. On duplicate `operation_id` (including `23505` unique conflict under concurrent requests): matching fingerprint returns `duplicate` with original `resulting_revision` and `receiptId`; mismatched fingerprint rejects with `OPERATION_ID_REUSED` without modifying the original receipt.
3. Production push remains disabled if authoritative duplicate protection is unavailable (`PUSH-029`).

## Consequences

- Duplicate-effect protection is guaranteed only within the active receipt retention window (never claimed as unlimited forever).
