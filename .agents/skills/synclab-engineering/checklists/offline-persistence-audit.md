# Offline Persistence & SQLite Integrity Audit Checklist

- [ ] Browser persistence capabilities detected dynamically (no UA sniffing).
- [ ] Temporary (`memory`) storage never presented as durable; no silent downgrade from `opfs`.
- [ ] Local DB scoped strictly by `(accountId, workspaceId, projectId, deviceId)` with safe hashed IDs (no emails, no path traversal).
- [ ] Guest databases isolated under a separate namespace.
- [ ] Metadata scope verified on reopen (`DATABASE_SCOPE_MISMATCH` on conflict).
- [ ] Node-only `node:sqlite` / `better-sqlite3` blocked from browser bundles (`check-boundaries.mjs`).
- [ ] Worker protocol versioned, Zod-validated, bounded pending queue, zero arbitrary SQL/JS execution.
- [ ] Mutating request timeouts classified as `OPERATION_OUTCOME_UNKNOWN`.
- [ ] Cross-tab writer coordination uses Web Locks API (never `localStorage` locks).
- [ ] Local migrations transactional, ordered, `user_version`-checked, fail safely on newer unknown versions.
- [ ] `PRAGMA foreign_keys = ON` enforced; integrity check runnable without blocking renders.
- [ ] Account/workspace switch closes handles and prevents stale worker responses from leaking.
- [ ] Corruption recovery preserves data and requires explicit confirmation before deletion.
- [ ] Google OAuth compatibility preserved (no unnecessary global COOP/COEP break).
- [ ] No fake storage usage, CPU, memory, or sync metrics displayed in UI.
- [ ] No tokens or service-role secrets stored in local SQLite.
