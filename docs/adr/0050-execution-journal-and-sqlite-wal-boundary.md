# ADR-0050: Execution Journal Boundary vs. SQLite Write-Ahead Log

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 15 — Advanced Crash Recovery Engine

## Context

A local database write-ahead log (WAL) ensures atomic page durability on a single device, but cannot express distributed workflow boundaries (such as whether an in-flight HTTP request reached the server or whether a local acknowledgement was committed from a receipt).

## Decision

1. Never implement an application-level replacement for SQLite WAL or PostgreSQL WAL.
2. Add SQLite migration `0009-execution-journal-and-recovery-sessions` (`LOCAL_SCHEMA_VERSION = 9`) introducing `local_execution_sessions`, `local_execution_journal`, and `local_recovery_sessions`.
3. Explicitly classify every journal event as `authoritative_durable` or `observational_diagnostic` (`REC-003`) and strip sensitive keys/payloads via `redactSafeMetadata()` (`REC-024`).
4. Treat clean-shutdown markers as advisory; startup recovery always inspects durable operation and receipt state (`REC-026`).

## Consequences

- Critical distributed transitions carry durable evidence without bloating the journal with private payloads or confusing WAL page recovery with workflow recovery.
