# ADR-0007: Realtime Notifications with Persistent Change-Log Recovery

- **Status:** Accepted (Implementation deferred to Realtime/sync phases)
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `packages/supabase-adapter`, `packages/core`, `apps/web`

## Context

WebSocket/Realtime push channels can drop messages during reconnects, tab sleep, or transient outages. Relying on push events as authoritative state causes silent divergence.

## Decision

Treat **Supabase Realtime** strictly as a **low-latency wake-up/notification hint**. The **persistent PostgreSQL change log and durable client checkpoints** remain the sole authoritative source for catching up and recovering missed events.

## Alternatives Considered

1. **Realtime-only state streaming:** Loses updates whenever a client is briefly disconnected.
2. **Aggressive high-frequency polling:** Wastes bandwidth and battery with unnecessary server load.

## Consequences & Trade-Offs

- **Positive:** Fast updates when connected and guaranteed catch-up after disconnects or missed broadcasts.
- **Negative / Risks:** Requires persistent change-log indexing, checkpoint management, and full-resync fallback when a cursor expires past retention.

## Verification Plan

Future integration and chaos tests will drop Realtime notifications intentionally and verify clients converge via checkpoint pull.
