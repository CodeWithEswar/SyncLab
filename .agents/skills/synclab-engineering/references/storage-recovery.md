# Local Storage Recovery, Quota & Integrity Verification

## Integrity Checks

- `PRAGMA quick_check` — lightweight structural verification on explicit user check or post-recovery.
- `PRAGMA integrity_check` — deep B-tree verification (never run on every React render).
- `PRAGMA foreign_key_check` — relational consistency verification.
- Never report a database as healthy if no check has actually executed.

## Controlled Corruption Recovery (`OFF-017`, `OFF-018`)

1. Halt unsafe writes immediately (transition lifecycle to `recovering` / `failed`).
2. Preserve the existing database file (never auto-delete).
3. Record safe diagnostic metadata (no raw record payloads).
4. Close active handles and release Web Locks.
5. Attempt non-destructive verification (`quick_check` / `integrity_check`).
6. Offer export or future cloud resync options (explicitly noting unsynchronized local edits may be unrecoverable).
7. Require explicit user confirmation via `AlertDialog` before any destructive reset/deletion.

## Storage Quota & Eviction

- Read real `navigator.storage.estimate()` and `navigator.storage.persisted()`.
- Distinguish **origin-wide** usage/quota from individual database file sizes.
- Requesting persistent storage does not guarantee immunity from user clearing browser data or extreme OS storage pressure.
- Handle `QuotaExceededError` safely without silently deleting local databases.
