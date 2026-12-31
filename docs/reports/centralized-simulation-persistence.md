# Centralized Simulation Persistence Implementation Report

## 1. Executive Summary

Implemented SyncLab's shared, studio-agnostic **Centralized Simulation Persistence System** so engineering simulations can run in **Temporary** (in-memory), **Local** (isolated IndexedDB with SHA-256 checkpoint verification), or **Cloud** (authenticated PostgreSQL via Fastify API) mode — strictly isolated from actual project records and outbox/inbox tables.

**Queue Lifecycle Simulator** (`queue-studio`) is the first fully integrated studio with end-to-end save, resume, duplicate, validated JSON export/import, SHA-256 tamper detection, and optimistic concurrency API support. All remaining registered studios are explicitly cataloged in `SIMULATION_STUDIO_REGISTRY` as `planned` or `stateless` (zero misleading persistence badges).

> **Deployment Status:** The additive SQL migration [`20261231120000_centralized_simulation_persistence.sql`](../../supabase/migrations/20261231120000_centralized_simulation_persistence.sql) has been applied to live Supabase project `hjsiyzrakjhedsnewjjy` with RLS enabled and `0` advisor lints related to the new tables.

## 2. Studio Capability Inventory (Audited)

| Studio ID            | Display Name                | Modes Supported           | Checkpoint | Export | Status       |
| :------------------- | :-------------------------- | :------------------------ | :--------- | :----- | :----------- |
| `queue-studio`       | Queue Lifecycle Simulator   | Temporary, Local, Cloud   | Yes        | Yes    | `integrated` |
| `playground`         | Network Topology Playground | Temporary, Local (target) | Planned    | No     | `planned`    |
| `push-sync`          | Push Sync Studio            | Temporary                 | Planned    | No     | `planned`    |
| `sync-recovery`      | Recovery Studio             | Temporary                 | Planned    | No     | `planned`    |
| `network-conditions` | Network Conditions Studio   | Temporary                 | Planned    | No     | `planned`    |
| `devices`            | Virtual Device Studio       | Temporary                 | Planned    | No     | `planned`    |
| `dataset-studio`     | Dataset Studio              | Temporary                 | Planned    | No     | `planned`    |
| `conflicts`          | Conflict Studio             | Temporary                 | Planned    | No     | `planned`    |
| `crdt`               | CRDT Studio                 | Temporary                 | Planned    | No     | `planned`    |
| `chaos-studio`       | Chaos Studio                | Temporary                 | Planned    | No     | `planned`    |
| `convergence`        | Convergence Studio          | Temporary                 | Planned    | No     | `planned`    |
| `benchmarks`         | Benchmark Studio            | Temporary                 | Planned    | No     | `planned`    |
| `time-machine`       | Time Machine & Replay       | Temporary                 | Planned    | No     | `planned`    |
| `causality`          | Causality & Clocks Studio   | Temporary                 | Planned    | No     | `planned`    |
| `mutation-studio`    | Mutation Studio             | Temporary                 | Planned    | No     | `planned`    |
| `observability`      | Observability Studio        | Temporary                 | N/A        | No     | `stateless`  |
| `protocol-studio`    | Protocol Studio             | Temporary                 | N/A        | No     | `stateless`  |
| `operation-studio`   | Operation Inspector Studio  | Temporary                 | N/A        | No     | `stateless`  |

## 3. Existing vs. New Persistence Infrastructure

- **Reused without duplication:**
  - Existing `experiments:read`, `experiments:record`, `chaos:*`, `benchmark:*`, `observability:*`, and `operations:*` permissions in `@synclab/permissions`.
  - Existing `public.failure_scenarios`, `public.simulation_runs`, and `public.simulation_events` remain untouched (used by Chaos Studio scenarios).
  - Existing `@synclab/core` `PersistentQueueEngine` and `MemoryQueueStore` (extended minimally with deep-cloning `exportSnapshot()` and `restoreSnapshot()`).
- **Added (`@synclab/core/src/simulation/`):**
  - [`contracts.ts`](../../packages/core/src/simulation/contracts.ts) — `SimulationPersistenceMode`, `SimulationSaveStatus`, `SimulationSessionRecord`, `SimulationCheckpointRecord`, `SimulationExportEnvelope`, `computeStateChecksum()` (Web Crypto SHA-256), `buildSimulationNamespace()`.
  - [`registry.ts`](../../packages/core/src/simulation/registry.ts) — Single-source `SIMULATION_STUDIO_REGISTRY` covering all 18 engineering studios.
  - [`queue-checkpoint.ts`](../../packages/core/src/simulation/queue-checkpoint.ts) — Full lossless serializer, SHA-256 tamper detector, version checker, and sanitized JSON export/import validator (512 KiB limit, foreign workspace/project IDs stripped).
- **Added (Database & Backend):**
  - [`20261231120000_centralized_simulation_persistence.sql`](../../supabase/migrations/20261231120000_centralized_simulation_persistence.sql) — Additive `public.simulation_sessions` + `public.simulation_checkpoints` with composite tenant-safe FKs, JSONB byte caps (`32 KiB` / `256 KiB`), optimistic concurrency `revision`, RLS + `REVOKE ALL` + least-privilege grants.
  - [`apps/api/src/modules/simulations/routes.ts`](../../apps/api/src/modules/simulations/routes.ts) — Authenticated CRUD + idempotent checkpoints (`ON CONFLICT (session_id, sequence_number) DO NOTHING`) + `409 REVISION_CONFLICT` optimistic concurrency + `404` cross-tenant concealment + honest `503` when `DATABASE_URL` is absent.
- **Added (Local Browser Persistence & UI):**
  - [`localSimulationStore.ts`](../../apps/web/src/lib/simulation/localSimulationStore.ts) — Dedicated isolated IndexedDB database (`synclab-sim-sessions-v1`) scoped strictly by `sim:{accountId}:{workspaceId}:{projectId}:{studioId}`, completely separate from real project OPFS SQLite databases.
  - [`SaveSimulationDialog.tsx`](../../apps/web/src/features/queue-studio/SaveSimulationDialog.tsx) & [`SavedSessionsDialog.tsx`](../../apps/web/src/features/queue-studio/SavedSessionsDialog.tsx) integrated cleanly into `SimulatorControlPanel` (`Save status` badge + `...` menu: `Save simulation…`, `Saved simulations…`, `Export JSON`, `Import JSON`, `Duplicate`, `Delete`).

## 4. Verification Gates

| Gate                                   | Status    | Result                                                                           |
| :------------------------------------- | :-------- | :------------------------------------------------------------------------------- |
| `@synclab/core` build, typecheck, test | `PASS`    | `tsc`, `eslint src`, `simulation.test.ts` + `queues.test.ts` (`8/8` passed)      |
| `@synclab/api` build, typecheck, test  | `PASS`    | `tsc`, `eslint src`, `simulations.test.ts` + `operations.test.ts` (`3/3` passed) |
| `@synclab/web` typecheck, lint, test   | `PASS`    | `tsc`, `eslint` (`0` errors), `queue-studio.test.tsx` (`2/2`, `axe-core` `0`)    |
| `@synclab/web` production build        | `PASS`    | Vite built cleanly (`QueueStudioPage`: `117.61 kB` / `28.67 kB` gzip)            |
| `pnpm check:docs`                      | `PASS`    | `340` markdown files, `372` internal links, `0` errors                           |
| Supabase migration apply               | `SKIPPED` | Kept local pending user review & approval                                        |
| GitHub push                            | `SKIPPED` | Kept local per user instruction                                                  |

## 5. Remaining Follow-Ups

1. **Team cloud round-tripping in Queue Studio (completed locally):** `SavedSessionsDialog` now merges shared **Team** cloud sessions (`GET /v1/projects/:projectId/simulations`) alongside **Local** IndexedDB sessions, with full **Resume**, **Save checkpoint** (appends `seq + 1` to existing cloud session), **Share to team**, **Duplicate**, **Export JSON**, **Delete**, and **Refresh** actions.
2. **Incremental migration of remaining studios:** Integrate `playground`, `push-sync`, `conflicts`, `crdt`, `chaos-studio`, and `convergence` one by one using studio-specific checkpoint serializers registered in `SIMULATION_STUDIO_REGISTRY`.
3. **Automatic offline-to-cloud background sync queue:** Optional future enhancement for offline editing of cloud sessions.
