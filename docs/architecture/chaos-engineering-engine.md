# SyncLab Chaos Engineering Engine Architecture

Phase 24 orchestrates controlled, reproducible reliability experiments under `CHAOS-001`–`035` ([`.agents/skills/synclab-engineering/references/chaos-engineering-architecture.md`](../../.agents/skills/synclab-engineering/references/chaos-engineering-architecture.md)).

## Layering & Reused Primitives

1. **`@synclab/core/src/chaos/`** — `contracts.ts`, `compiler.ts` (reusing `DependencyGraph`, `topologicalSort`, `canonicalizeStateValue`, `sha256HexUtf8`), `overlays.ts` (`FaultOverlayRegistry`), `assertions.ts` (`evaluateReliabilityAssertions`, `computeExperimentVerdict`), `templates.ts` (**The Network Partition Challenge** & **The Lost Acknowledgement Experiment**), `runner.ts` (`ChaosExperimentRunner`).
2. **`@synclab/sqlite-adapter`** — SQLite migration `0018-chaos-scenarios-and-reports` + `NodeSqliteChaosStore`.
3. **PostgreSQL (`supabase/migrations/20261228260000_phase24_chaos_engineering.sql`)** — Complements Phase 06's `failure_scenarios`, `simulation_runs`, `simulation_events` with `experiment_assertion_results` & `experiment_reports` (**local SQL only**).
4. **`apps/api/src/modules/experiments/routes.ts`** — Authenticated Fastify endpoints enforcing RBAC and 404 concealment.
5. **`apps/web/src/features/chaos-studio/ChaosStudioPage.tsx`** — Promoted `/chaos` studio with flagship scenario picker, step-by-step stage runner, multi-device timeline table, assertion report viewer, and emergency stop.

## Actual Complexity

- `compileChaosScenario`: `O((V + E) log V)` (Kahn topological sort with min-heap) + `O(B)` canonical SHA-256.
- `FaultOverlayRegistry.getEffectiveForDevice`: `O(K log K)` where `K` = active overlays on target device.
- `evaluateReliabilityAssertions`: `O(A)` over registered assertions.

## Non-Goals

No Dataset & Transaction Studio (Phase 25), no historical Time Machine replay (Phase 28), no Benchmark Studio (Phase 30), and no disruption of production infrastructure (`CHAOS-001`).
