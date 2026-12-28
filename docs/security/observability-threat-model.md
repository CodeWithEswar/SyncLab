# Phase 29 Threat Model — Observability Command Center

Covers threats `TM-213`–`TM-220` (`OBS-001`–`OBS-030`).

| ID       | Threat                                    | Severity | Mitigation                                                                                      | Verification                                   |
| :------- | :---------------------------------------- | :------- | :---------------------------------------------------------------------------------------------- | :--------------------------------------------- |
| `TM-213` | Cross-tenant telemetry access             | P0       | Workspace membership check + 404 concealment on `/observability/*` routes (`OBS-023`)           | `apps/api/src/__tests__/observability.test.ts` |
| `TM-214` | Metric cardinality explosion              | P1       | `BoundedMetricCollector` allowlists 7 bounded keys & rejects `operation_id`/`email` (`OBS-010`) | `engine.test.ts`                               |
| `TM-215` | Trace context spoofed as auth             | P0       | `parseW3CTraceParent` validates syntax strictly for correlation only (`OBS-008`)                | `metrics.test.ts`                              |
| `TM-216` | Stale health falsely reported healthy     | P1       | `evaluateComponentHealth` transitions expired checks to `stale` (`OBS-018`, `025`)              | `engine.test.ts`                               |
| `TM-217` | Missing metrics resolving firing alert    | P1       | `evaluateAlertRule` preserves `firing`/`acknowledged` on `no-data` (`OBS-020`)                  | `engine.test.ts`, `observability.test.tsx`     |
| `TM-218` | Averaged percentiles masking tail latency | P2       | `mergeHistograms` merges raw buckets before computing quantile (`OBS-015`)                      | `metrics.test.ts` (PBT)                        |
| `TM-219` | Arbitrary code inside alert rule          | P0       | Declarative numeric threshold rules only; zero `eval`/`Function`                                | `engine.ts`                                    |
| `TM-220` | Clamped budget hiding SLO exhaustion      | P2       | `evaluateEventBasedSlo` exposes negative `remainingBadEvents` un-clamped                        | `engine.test.ts`                               |
