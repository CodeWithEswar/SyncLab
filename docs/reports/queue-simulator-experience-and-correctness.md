# Queue Simulator Experience & Correctness Report

## 1. Executive Summary

Redesigned the SyncLab **Queue Simulator** (accessible via standalone `/queues` and the **Simulator** mode tab inside `/w/:workspaceSlug/p/:projectSlug/queues`) into an interactive **Queue Lifecycle Simulator & Inspector** backed exclusively by the real `@synclab/core` `PersistentQueueEngine`, `LocalMutationEngine`, and `MemoryQueueStore` — zero synthetic animation loops or duplicate React state stores.

All changes remain **local only** (not pushed to GitHub per user instruction).

## 2. Audit Findings & Root Causes

1. **Isolated sandbox warning was intentional, not a runtime error:** `MemoryQueueStore` is explicitly designed with snapshot rollback and zero network access (`QUE-001`, `QUE-002`) so educational experiments never touch real cloud or OPFS project databases. Replacing the oversized permanent amber banner with a compact neutral **Simulation mode** bar + info dialog clarifies intent while preserving honesty.
2. **Real project queue stays cleanly separated:** In **Live project** mode, `/w/:workspaceSlug/p/:projectSlug/queues` reads real `public.sync_operations` (Fastify API) and real browser OPFS SQLite Worker counts (`useLocalDatabase`).
3. **Confusing control labels & merged actions:** Technical labels (`Enqueue create`, `Claim batch`, `Expire clock & recover stale claims`) obscured lifecycle cause-and-effect. Splitting **Advance clock +15s** from **Recover expired claims** lets users inspect expired leases before triggering recovery.
4. **Missing guided scenarios & disabled-state explanations:** Users had no way to step through retry/backoff, lost server responses (`outcome_unknown`), duplicate delivery quarantine, dependency blocking, or backpressure without manually clicking low-level actions.

## 3. Architecture & New Modules

| File                                                                                            | Responsibility                                                                                                                                                                                                                            |
| :---------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`scenarios.ts`](../../apps/web/src/features/queue-studio/scenarios.ts)                         | Reusable 8-scenario registry executing real `PersistentQueueEngine` calls + `OUTBOX_STATE_META` + `explainDependency()` + `createSandboxRuntime()`.                                                                                       |
| [`SimulationInfoDialog.tsx`](../../apps/web/src/features/queue-studio/SimulationInfoDialog.tsx) | Compact modal detailing engine, storage adapter, persistence boundary, scheduler, clock, limits, and live separation.                                                                                                                     |
| [`LifecycleInspector.tsx`](../../apps/web/src/features/queue-studio/LifecycleInspector.tsx)     | Pure CSS/`@synclab/ui` interactive branching lifecycle inspector (`Pending → Claimed → In flight → Acknowledged` + branch outcomes); clicking any state filters the Outbox.                                                               |
| [`EventTimeline.tsx`](../../apps/web/src/features/queue-studio/EventTimeline.tsx)               | Searchable, filterable, bounded event timeline (`ScrollArea`, expandable event details, visual auto-scroll pause/resume without pausing the engine).                                                                                      |
| [`AddOperationDialog.tsx`](../../apps/web/src/features/queue-studio/AddOperationDialog.tsx)     | Validated custom operation builder (`create` / chained `update` / chained `delete`, priority `1–100`, live `JsonPreview`).                                                                                                                |
| [`QueueStudioPage.tsx`](../../apps/web/src/features/queue-studio/QueueStudioPage.tsx)           | Integrates toolbar, scenario runner (`Run`/`Pause`/`Resume`/`Step`/`Replay`, speed `0.5×`–`2×`, confirmed `Reset`, overflow `DropdownMenu`), dual capacity panel, clickable KPIs, `ExpandableTable`, and preserved **Live project** mode. |

## 4. Supported Guided Scenarios (Real Engine Execution)

1. **Basic operation lifecycle** — `create` → lease claim → `in_flight` → simulated receipt → `acknowledged`.
2. **Chained operations & blocking** — verifies dependent updates are skipped (`dependency_blocked`) until predecessor is acknowledged.
3. **Retry & backoff** — simulated `SIMULATED_NETWORK_TIMEOUT` → `retry_waiting` (+15s) → virtual clock advance → retry eligibility.
4. **Lost server response** — lease expiration while `in_flight` → `outcome_unknown` → receipt reconciliation preserving `operationId`.
5. **Duplicate delivery & quarantine** — inbox `received` → exact `deduplicated` → conflicting `quarantined` (`INBOX_INCOMPATIBLE_DUPLICATE`).
6. **Lease expiration recovery** — expired pre-dispatch `claimed` → recovered safely to `pending`.
7. **Capacity & backpressure** — fills the 20-op sandbox cap and verifies clean `QUEUE_CAPACITY_EXCEEDED` rejection with zero data loss.
8. **Dead-letter recovery** — `dead_letter` → `reprocessDeadLetter()` preserving immutable `operationId` and SHA-256 fingerprint.

## 5. Alert, Notification & Audit Isolation

- Intentional simulator faults remain strictly inside the simulator UI and toast feedback — zero global notifications or workspace audit log entries are emitted (`NOTIF-008`).
- `Reset` clears only the in-memory `SandboxRuntime`, timers, and UI filters via `simInstanceKey` recreation; real project data is untouched.
- Timers (`autoTimerRef`) and `qEngine.events` subscriptions are cleaned up on unmount and reset.

## 6. Verification Gates

| Gate                                    | Status    | Result                                                                        |
| :-------------------------------------- | :-------- | :---------------------------------------------------------------------------- |
| Prettier (`--end-of-line auto --check`) | `PASS`    | All 8 modified/created files formatted cleanly                                |
| `@synclab/web` `typecheck`              | `PASS`    | `tsc -p tsconfig.json --noEmit` (0 errors)                                    |
| ESLint (queue-studio files)             | `PASS`    | 0 errors across all 7 source & test files                                     |
| `queue-studio.test.tsx` + `axe-core`    | `PASS`    | `2/2` passed, `0` ARIA violations (`11.4s` lifecycle + `2.7s` scenario/inbox) |
| `@synclab/web` production build         | `PASS`    | Vite built cleanly (`QueueStudioPage`: `83.80 kB` / `19.43 kB` gzip)          |
| `pnpm check:docs`                       | `PASS`    | `340` markdown files, `372` internal links, `0` errors                        |
| GitHub push                             | `SKIPPED` | Kept local per user instruction                                               |

## 7. Remaining Limitations

- Dead-letter recovery on the **Live project** backend (`POST /v1/projects/:projectId/operations/:operationId/recover`) remains `503 OPERATION_STORAGE_UNAVAILABLE` until server-side transactional replay is implemented.
- Durable browser SQLite simulation mode (separate OPFS namespace from real project DB) is not yet enabled; the simulator deliberately uses atomic in-memory `MemoryQueueStore` for instant zero-footprint experimentation.
