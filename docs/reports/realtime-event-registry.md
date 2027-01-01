# Realtime Event Registry (`RT-02`)

Canonical contract: [realtime-events.ts](../../packages/permissions/src/realtime-events.ts) (exported from `@synclab/permissions`).

## Registered Tables (`REALTIME_ALLOWED_TABLES`)

`notifications` (already published live), `profiles`, `workspaces`, `workspace_members`, `workspace_invitations`, `projects`, `collections`, `devices`, `operation_receipts`, `change_log`, `sync_checkpoints`, `sync_conflicts`, `simulation_sessions`, `simulation_runs`, `project_settings`, `workspace_settings`, `workspace_audit_events`.

`status_checks` and `auth.*` tables are explicitly excluded from direct client Realtime subscriptions.

## Event Envelope (`RealtimeSignalEnvelope`, `schemaVersion: 1`)

- Minimal non-sensitive invalidation signal: `eventId`, `eventType`, `schemaVersion`, `scope`, optional `userId` / `workspaceId` / `projectId` / `entityId` / `entityRevision` / `sequence` / `actorId` / `correlationId`, `originTabId`, `occurredAt`, `executionScope` (`live` | `simulation` | `local`).
- Never includes tokens, secrets, cookies, passwords, or raw record payloads.
- Preserves `BigInt`-safe string `sequence` values for `change_log`, `operation_receipts`, and `sync_checkpoints`.
- Works safely under PostgreSQL `DEFAULT` replica identity (falls back to subscription scope IDs on `DELETE`).

## Deduplication & Loop Prevention

- `BoundedEventDeduplicator`: bounded capacity (`512` entries default) with TTL (`30_000ms` default).
- `parseCrossTabMessage`: rejects mismatched `accountId`, forbidden secret/token keys, wrong schema versions, and self-originated echoes (`originTabId === localTabId`).
- `computeReconnectBackoffMs`: bounded exponential backoff (`1s` base, `30s` cap) with symmetric jitter.
