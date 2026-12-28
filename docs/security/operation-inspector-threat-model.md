# Phase 27 Threat Model — Operation Inspector & Queue Intelligence

Covers threats `TM-197`–`TM-204` (`OPS-001`–`OPS-030`).

| ID       | Threat                                   | Severity | Mitigation                                                                                                 | Verification                                     |
| :------- | :--------------------------------------- | :------- | :--------------------------------------------------------------------------------------------------------- | :----------------------------------------------- |
| `TM-197` | Credential exposure in request inspector | P0       | Allowlist-first `redactDiagnosticHeaders` & recursive `redactDiagnosticPayload` (`OPS-017`, `018`)         | `inspector.test.ts`, `operations.test.ts`        |
| `TM-198` | Cross-tenant operation inspection        | P0       | Workspace membership check + 404 concealment on `/operations` routes (`OPS-028`)                           | `operations.test.ts`                             |
| `TM-199` | Unrestricted HTTP replay / SSRF          | P0       | Zero arbitrary URL execution or replay endpoint; read-only diagnostics only (`OPS-019`)                    | `routes.ts`                                      |
| `TM-200` | Lost-ack misclassified as rollback       | P0       | `op_8f21` sets `outcome_unknown` + `lookup_pending` and reconciles receipt (`OPS-006`–`008`)               | `inspector.test.ts`, `operation-studio.test.tsx` |
| `TM-201` | Mutating failed op under original key    | P0       | `planDeadLetterRecovery` enforces `preservesOriginalEnvelope: true` & linked corrections (`OPS-010`–`012`) | `inspector.test.ts`, `operations.test.ts`        |
| `TM-202` | Diagnostic memory exhaustion             | P1       | `BoundedDiagnosticRingBuffer` drops oldest nonessential events only (`OPS-025`, `029`)                     | `inspector.test.ts` (PBT)                        |
| `TM-203` | Fabricated trace spans / causality       | P1       | `projectOperationTrace` deduplicates real events & exposes honest `completeness` (`OPS-021`, `022`)        | `inspector.test.ts`                              |
| `TM-204` | XSS via inspected payload preview        | P0       | Rendered purely as escaped text (`<pre>` / table cells); zero `dangerouslySetInnerHTML`                    | `OperationStudioPage.tsx`                        |
