# ADR-0051: Recovery Lifecycle State Machine & Non-Blocking Startup Ordering

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 15 — Advanced Crash Recovery Engine

## Context

Blocking all application startup on remote receipt reconciliation renders offline-first apps unusable when the network is unavailable or authentication has expired. Conversely, silently reporting full readiness on corrupted storage risks data loss.

## Decision

1. Implement a 17-state `RecoveryLifecycleMachine` inside `@synclab/core` distinguishing `localWritable` from `cloudSyncReady` (`REC-028`).
2. Execute startup stages strictly in order: `storage` → `ownership` → `journal` → `receipts` → `checkpoint` → `scheduler` → `verification`.
3. Halt writes immediately (`blocked` + `read_only_diagnostic_mode`) on schema mismatch, scope mismatch, or SQLite integrity failure; prohibit automatic database reset (`REC-016`–`REC-018`).
4. Degrade only remote synchronization when offline or unauthenticated while preserving safe local operations.

## Consequences

- Local-first reliability remains usable offline without masking integrity failures or bypassing authentication.
