# Phase 28 Threat Model — Deterministic Time Machine & Replay Sandbox

Covers threats `TM-205`–`TM-212` (`TIME-001`–`TIME-030`).

| ID       | Threat                                       | Severity | Mitigation                                                                                               | Verification                                    |
| :------- | :------------------------------------------- | :------- | :------------------------------------------------------------------------------------------------------- | :---------------------------------------------- |
| `TM-205` | Replay mutating live authoritative records   | P0       | Read-only reconstruction & persistent Historical mode banner (`TIME-001`, `TIME-017`)                    | `time-machine.test.ts`, `time-machine.test.tsx` |
| `TM-206` | Cross-tenant experiment access               | P0       | Workspace membership check + 404 concealment on `/replay/*` routes (`TIME-026`)                          | `apps/api/src/__tests__/replay.test.ts`         |
| `TM-207` | Tampered snapshot silently restored          | P0       | Canonical SHA-256 `verifySnapshotIntegrity()` flags `diverged` (`TIME-015`)                              | `time-machine.test.ts`                          |
| `TM-208` | Incompatible recording misinterpreted        | P1       | `validateReplayCompatibility()` rejects unknown `formatVersion`/`engineVersion` (`TIME-023`)             | `time-machine.test.ts`, `replay.test.ts`        |
| `TM-209` | Code injection via breakpoint expression     | P0       | Bounded declarative predicates only; zero `eval`/`Function`                                              | `time-machine.ts`                               |
| `TM-210` | Fork corrupting parent history               | P1       | `forkExperiment()` assigns new `experimentId` & copies shared prefix (`TIME-018`, `019`)                 | `time-machine.test.ts`, `time-machine.test.tsx` |
| `TM-211` | Global wall-clock override breaking auth     | P0       | Virtual time isolated to `formatVirtualTime`/`virtualTimeMs`; `Date.now()` untouched (`TIME-008`, `009`) | `time-machine.ts`                               |
| `TM-212` | Transient divergence hidden by binary search | P1       | `findFirstDivergence()` performs exact linear scan over verification boundaries                          | `time-machine.test.ts`                          |
