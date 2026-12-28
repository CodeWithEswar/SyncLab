# SQLite Engineering, Migrations & Durability

## Dual-Runtime Adapter Strategy

| Runtime | Implementation | Persistence | Notes |
| :--- | :--- | :--- | :--- |
| Browser | `@sqlite.org/sqlite-wasm` (`opfs-sahpool` VFS preferred) | `opfs` (durable) / `memory` (explicit opt-in temporary) | Runs inside dedicated Web Worker; `opfs-sahpool` avoids mandatory COOP/COEP headers that can break Google OAuth popups/redirects |
| Node.js | Built-in `node:sqlite` (`DatabaseSync`, Node 22.5+ / 24 LTS) | `node-file` (durable) / `memory` (tests) | Zero native C++ addon build risk; strictly blocked from browser bundles |

## Pragmas & Configuration

- Always enforce `PRAGMA foreign_keys = ON`.
- **Node file-backed:** `PRAGMA journal_mode = WAL`, `PRAGMA synchronous = FULL`, `PRAGMA busy_timeout = 5000`.
- **Browser WASM:** Do not blindly apply desktop WAL settings across incompatible VFS implementations. Verify actual VFS support (`opfs-sahpool` supports durable ACID sync handles natively inside its dedicated worker pool).
- Never weaken durability (`synchronous = OFF`) merely to inflate benchmarks.

## Local Migrations

- Track migrations atomically inside both `local_migrations` and `PRAGMA user_version`.
- Execute each migration inside a single transaction (`BEGIN IMMEDIATE` ... `COMMIT`, `ROLLBACK` on error).
- Verify `local_metadata` scope (`account_id`, `workspace_id`, `project_id`, `device_id`) on every reopen; throw `DATABASE_SCOPE_MISMATCH` rather than silently overwriting ownership metadata.
- Reject unsupported newer schema versions safely (`SCHEMA_INCOMPATIBLE`).
