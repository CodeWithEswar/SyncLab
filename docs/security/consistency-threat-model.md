# SyncLab Consistency Engine Threat Model

Companion to [`threat-model.md`](./threat-model.md) (`v0.20.0`, `TM-139`–`TM-146`).

| Threat                                                                           | Mitigation                                                                                                             | Rule / Verification                           |
| :------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------- |
| Cross-tenant manifest or Merkle comparison                                       | `areMerkleManifestsCompatible()`, `checkManifestCompatibility()`, API 404 concealment, composite PG tenant FKs & RLS   | `CONS-027`, `consistency.test.ts`             |
| Unauthorized diagnostic / state inspection                                       | 8 `consistency:*` RBAC permissions enforced server-side                                                                | `CONS-028`, `CONS-036`                        |
| Malicious canonical input (prototype keys, `NaN`, cycles, huge payloads)         | `canonicalizeStateValue()` rejects forbidden keys, non-finite numbers, circular graphs, and enforces byte/depth limits | `CONS-015`, `CONS-034`, `consistency.test.ts` |
| Hashing / Merkle traversal DoS                                                   | `maxRecords`, `maxNodes`, `maxVisitedNodes`, `maxDivergentRecords`, `AbortSignal` cancellation                         | `CONS-025`, `CONS-034`, `consistency.test.ts` |
| State-hash collision / ambiguity between `missing`, `null`, `empty`, `tombstone` | Explicit `stateKind` + domain-separated SHA-256 prefixes                                                               | `CONS-016`, `consistency.test.ts`             |
| Stale verification report masquerading as current                                | `capturedGeneration < activeGeneration` marks report `stale`; historical rows immutable                                | `CONS-026`, `core/consistency.test.ts`        |
| Arbitrary user-supplied invariant code execution                                 | Compiled `BUILTIN_CONSISTENCY_INVARIANTS` registry only; zero `eval` / `Function`                                      | `CONS-033`                                    |
| Unsafe automatic repair overwriting local offline edits                          | Read-only verification; `buildReconciliationPlan()` forbids blind overwrites and flags high-risk findings for review   | `CONS-017`–`021`, `CONS-029`                  |
