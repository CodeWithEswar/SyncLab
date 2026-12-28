# Protocol Design & Security Audit Checklist

- [ ] Explicit `protocolVersion` required on every message; unknown versions fail safely.
- [ ] `@synclab/protocol` has zero React, Fastify, Supabase, SQLite, or `node:*` dependencies.
- [ ] All identifiers branded and runtime-validated via Zod.
- [ ] Revisions/cursors represented as decimal strings (no 64-bit JS precision loss).
- [ ] Prototype-pollution keys (`__proto__`, `constructor`, `prototype`) rejected.
- [ ] Nesting depth, object property count, array length, string length, and UTF-8 bytes capped.
- [ ] Batch rejects duplicate `operationId`s and mixed `workspaceId`/`projectId`/`deviceId`.
- [ ] Update semantics explicitly documented (full replacement in v1).
- [ ] Canonical serialization uses deterministic UTF-16 key sort & rejects non-finite/`undefined`.
- [ ] SHA-256 fingerprint excludes volatile transport fields (`requestId`, `batchId`, `createdAt`).
- [ ] Handshake advertises **only** actually implemented server capabilities.
- [ ] Validation endpoints do not mutate DB rows or return `applied`/`duplicate` acks.
- [ ] Property-based tests (`fast-check`) run with reproducible bounded seeds.
