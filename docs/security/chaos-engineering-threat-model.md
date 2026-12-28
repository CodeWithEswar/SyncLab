# SyncLab Chaos Engineering Threat Model

Companion to [`threat-model.md`](./threat-model.md) (`v0.24.0`, `TM-171`–`TM-178`).

| Threat                                  | Mitigation                                                                                              | Rule / Verification                               |
| :-------------------------------------- | :------------------------------------------------------------------------------------------------------ | :------------------------------------------------ |
| Cross-tenant scenario/device targeting  | `compileChaosScenario()` tenant & target checks; Fastify RBAC + 404 concealment; composite PG FKs & RLS | `CHAOS-001`, `009`, `033`, `chaos.test.ts`        |
| Arbitrary script / SQL execution        | Declarative JSON actions & compiled assertion types only; `FORBIDDEN_DIFF_KEYS` guard                   | `CHAOS-002`, `003`, `compiler.ts`                 |
| Active execution mutated by draft edit  | Immutable `CompiledExecutionPlan` snapshot with SHA-256 `planFingerprint`                               | `CHAOS-005`, `006`, `chaos.test.ts`               |
| Concurrent experiment interference      | Exclusive target device reservation inside `ChaosExperimentRunner`                                      | `CHAOS-023`, `chaos.test.ts`                      |
| Fault cleanup wiping unrelated policies | `FaultOverlayRegistry` keyed by `runId`; removes only owned overlays                                    | `CHAOS-022`, `chaos.test.ts`                      |
| False-positive reliability verdict      | Missing evidence returns `inconclusive`; any failed critical/required returns `failed`                  | `CHAOS-016`–`018`, `chaos.test.ts`                |
| Runaway experiment / no kill switch     | `emergencyStop()` bumps generation, removes overlays, releases reservations without wiping DBs          | `CHAOS-020`, `021`, `024`, `032`, `chaos.test.ts` |
| Resource exhaustion via huge scenarios  | `DEFAULT_EXPERIMENT_BUDGET` (`maxActions: 50`, `maxDurationMs: 5m`, `maxTargetDevices: 10`)             | `CHAOS-004`, `compiler.ts`                        |
