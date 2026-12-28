# SyncLab Privacy & Data Retention Model

## 1. Data Classification

| Class        | Examples                                                     | Handling                             |
| :----------- | :----------------------------------------------------------- | :----------------------------------- |
| Public       | Docs registries, glossary, synthetic demo templates          | Static/searchable                    |
| Internal     | Non-sensitive build metadata, `package.json` manifests       | Repository-scoped                    |
| Confidential | Workspace projects, records, operation logs, conflicts       | Tenant-isolated, RLS, authz required |
| Restricted   | OAuth secrets, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, tokens | Server-only, redacted, never logged  |

## 2. Browser Storage & Redaction

- Browser OPFS/SQLite databases are **origin-isolated** but **not application-layer encrypted at rest**.
- Structured API logs (`apps/api`) redact `authorization`, `cookie`, `x-api-key`, and `set-cookie`.
- Operation Studio and CLI config views apply allowlist redaction prior to export.

## 3. Retention Constraints

- Idempotency receipts and tombstones MUST NOT be purged ahead of the documented replay/resynchronization window.
- No legal compliance certification (e.g., SOC 2, GDPR formal certification) is claimed; owner/legal review is required before publishing a finalized public privacy policy.
