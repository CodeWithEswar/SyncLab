# ADR-0037: Single-Operation PostgreSQL Transactions & Locked Change-Log Sequencing

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 11 — Real Push Synchronization Engine

## Context

Separate Supabase REST API calls (update record, insert receipt, insert change log) do not execute atomically. Partial failures leave orphaned records or missing change-log entries, breaking incremental pull consistency.

## Decision

1. Process every operation inside ONE dedicated PostgreSQL transaction via `withTransaction()` (`READ COMMITTED`, `SET LOCAL statement_timeout = '10000ms'`, `SELECT ... FOR UPDATE`).
2. Inside the same transaction, atomically execute: receipt lookup, dependency verification, record mutation/tombstone, `record_versions` snapshot, `private.next_project_change_sequence()` row-locked sequence allocation, `change_log` insert, and `operation_receipts` insert.
3. Process operations within a batch individually and sequentially (preserving causal order) — never claim batch-wide atomicity when each operation commits independently.

## Consequences

- Pre-commit failures roll back all authoritative side effects atomically.
- Commit-ordered `change_log.sequence` prevents future cursor-skipping gaps under concurrent writers.
