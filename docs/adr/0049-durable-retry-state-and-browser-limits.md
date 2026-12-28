# ADR-0049: Durable SQLite Retry State & Browser Background Limitations

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 14 — Intelligent Retry & Resilience Engine

## Context

Browser JavaScript timers are throttled in hidden tabs and destroyed on reload or tab closure. In-memory retry timers alone lose schedules on interruption.

## Decision

1. Extend `local_outbox` via SQLite migration `0008-retry-scheduling-metadata` (`LOCAL_SCHEMA_VERSION = 8`) with `retry_policy_version`, `previous_backoff_delay_ms`, `first_attempt_at`, `last_error_classification`, `blocked_reason`, `retry_state`, and index `idx_local_outbox_retry_due`.
2. Treat timers strictly as wake-up hints; SQLite holds authoritative `next_eligible_at` timestamps so scheduling resumes honestly after reload or foreground activation.
3. Explicitly document that closed tabs do not execute background JavaScript retries (`RET-027`).

## Consequences

- Zero lost retry metadata across reloads; honest reliability guarantees without overclaiming browser background sync.
