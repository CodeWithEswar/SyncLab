# Phase 25 Threat Model — Dataset & Domain Transaction Studio

Covers threats `TM-179`–`TM-188` introduced in Phase 25 (`DATA-001`–`DATA-035`).

| ID       | Threat                                          | Severity | Mitigation                                                                                             | Verification                                            |
| :------- | :---------------------------------------------- | :------- | :----------------------------------------------------------------------------------------------------- | :------------------------------------------------------ |
| `TM-179` | Cross-tenant dataset/schema access              | P0       | Workspace/project scope check in `NodeSqliteDatasetStore`, API 404 concealment, composite PG FKs & RLS | `datasets.test.ts`, `dataset-store.integration.test.ts` |
| `TM-180` | Malicious scripts / ReDoS in schema             | P0       | Declarative `CollectionSchemaV1` only; zero user JS/regex/SQL execution (`DATA-004`, `DATA-032`)       | `schema-registry.ts`                                    |
| `TM-181` | Mutating published schema breaking offline ops  | P1       | Published schema immutability enforced in registry & SQLite v19 (`DATA-005`, `DATA-029`)               | `datasets-domains.test.ts`                              |
| `TM-182` | Floating-point monetary corruption              | P0       | `BigInt` minor-unit integer strings with explicit currency decimal scale (`DATA-012`, `DATA-013`)      | `datasets-domains.test.ts` (PBT)                        |
| `TM-183` | Duplicate financial posting on retry            | P0       | Phase 13-style `operationId` idempotency returning original receipt (`status: 'duplicate'`)            | `datasets-domains.test.ts`                              |
| `TM-184` | Concurrent inventory overselling                | P1       | Authoritative available-stock check rejecting oversold commands without silent clamping (`DATA-016`)   | `datasets-domains.test.ts` (PBT)                        |
| `TM-185` | Prototype pollution / forged metadata on import | P0       | Blocks `__proto__`, `constructor`, `prototype`; strips `serverRevision`, `receiptId`, `auditEvents`    | `datasets-domains.test.ts`, `datasets.test.ts`          |
| `TM-186` | CSV spreadsheet formula injection               | P1       | `neutralizeCsvCell()` prefixes leading `=`, `+`, `-`, `@`, `\t`, `\r` with `'` (`DATA-023`)            | `datasets-domains.test.ts`                              |
| `TM-187` | Silent data loss on dataset reset               | P1       | `inspectDatasetResetSafety()` surfaces pending ops, conflicts & active experiments (`DATA-024`)        | `datasets-domains.test.ts`                              |
| `TM-188` | PII exposure in synthetic datasets              | P1       | Synthetic generator emits reserved RFC 2606/6761 `@example.invalid` domains only (`DATA-021`)          | `datasets-domains.test.ts`                              |
