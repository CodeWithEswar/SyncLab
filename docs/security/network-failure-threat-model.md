# SyncLab Network Failure Threat Model

Companion to [`threat-model.md`](./threat-model.md) (`v0.23.0`, `TM-163`–`TM-170`).

| Threat                                   | Mitigation                                                                                     | Rule / Verification                                            |
| :--------------------------------------- | :--------------------------------------------------------------------------------------------- | :------------------------------------------------------------- |
| Cross-tenant policy manipulation         | Fastify RBAC + 404 concealment; composite PG `(workspace_id, project_id, device_id)` FKs & RLS | `NET-001`, `NET-008`, `apps/api/src/__tests__/network.test.ts` |
| Duplicate amplification DoS              | Strict `maxAdditionalCopies <= 5` cap inside `validateNetworkPolicy()` & Zod schema            | `NET-017`, `NET-030`, `core/src/networking/networking.test.ts` |
| Unbounded delays / infinite loops        | `maxLatencyMs <= 30s`, `maxJitterMs <= 10s`, `maxExecutedPerAdvance = 5,000`                   | `NET-017`, `NET-030`, `networking.test.ts`                     |
| Auth clock bypass via skew               | Trusted wall-clock time strictly isolated; global `Date.now()` untouched                       | `NET-015`, `NET-016`, `ADR-0076`                               |
| Simulation PRNG used for secrets         | FNV-1a + Mulberry32 isolated strictly inside simulation streams                                | `NET-013`, `NET-014`, `seeded-streams.ts`                      |
| Fake success / hidden retry masking bugs | Engine never fabricates `200 OK` or retries internally                                         | `NET-019`, `NET-020`, `NET-033`, `networking.test.ts`          |
| Sibling device bleed                     | Device-scoped policy map & isolated PRNG stream keys                                           | `NET-003`, `NET-025`, `networking.test.ts`                     |
| Data loss on emergency disable           | `disableAllPolicies()` disables flags only; outboxes & DBs untouched                           | `NET-027`, `networking.test.ts`                                |
