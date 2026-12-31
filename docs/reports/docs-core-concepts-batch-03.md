# SyncLab Docs — Core Concepts Batch 03 Report

**Status:** Complete — all three articles independently implemented, source-verified, and **published** (`10/11` published in Core Concepts; `26` published, `81` planned, `3` external overall). Automated checks, tests, production build, and static governance gates passed; live browser E2E walkthrough and multi-viewport screenshots (`320px–2560px`) are honestly marked `BLOCKED` in this CLI-only session.  
**Date:** 2026-12-30

## Published Articles in This Batch

| Phase | Title                         | Canonical Route                            | Source Page Component    | Status    |
| :---- | :---------------------------- | :----------------------------------------- | :----------------------- | :-------- |
| 02.05 | Operation queues              | `/docs/concepts/operation-queues`          | `OperationQueuesPage`    | Published |
| 02.06 | Push and pull synchronization | `/docs/concepts/push-pull-synchronization` | `PushPullSyncPage`       | Published |
| 02.07 | Conflict resolution           | `/docs/concepts/conflict-resolution`       | `ConflictResolutionPage` | Published |

## Key Source Findings Verified

- **Operation queues (`02.05`):**
  - `PersistentQueueEngine` (`packages/core/src/queues/engine.ts`) coordinates deterministic batching, monotonic fencing-token leases, stale claim recovery, dead-letter reprocessing, and inbox staging.
  - `buildDeterministicBatch` (`packages/core/src/queues/batch-builder.ts`) uses `DependencyGraph` + `topologicalSort`, sorting by `priority`, `localSequence`, and `operationId`, and blocking cycles explicitly as `cycle_blocked`.
  - `DEFAULT_QUEUE_CAPACITY_POLICY` (`maxPendingOperations: 10_000`, `maxPendingBytes: 16 MiB` UTF-8, `warnRatio: 0.8`) evaluates `ACTIVE_CAPACITY_STATUSES` without silently discarding pending operations.
  - `DEFAULT_RETRY_POLICY` (`retry-v1`: `baseDelayMs: 1_000`, `multiplier: 2`, `maxDelayMs: 60_000`, `maxAttempts: 8`, `maxElapsedMs: 900_000`, `jitter: 'full'`) lives in `packages/algorithms/src/scheduling/backoff.ts`; `computeFairPriority` ages priority every `30_000 ms`.
- **Push and pull synchronization (`02.06`):**
  - `DEFAULT_PROTOCOL_LIMITS` (`packages/protocol/src/limits.ts`): `maxBatchOperations: 100`, `maxRequestBytes: 1 MiB`, `maxOperationBytes: 64 KiB`, `maxPayloadDepth: 20`, `maxObjectProperties: 256`, `maxArrayLength: 1_000`, `maxStringLength: 16_384`, `maxPullPageSize: 500`.
  - `pushRequestV1Schema` / `pushResponseV1Schema`, `pullRequestV1Schema` / `pullResponseV1Schema`, `scopedCursorSchema` (`workspaceId:projectId:sequence`), and `resyncReasonSchema` verified in `packages/protocol/src/schemas.ts`.
  - `PullSyncEngine` commits changes, shadow base state, conflict evidence, inbox metadata, and checkpoint atomically (`PULL-008`), never writing `local_outbox` (`PULL-012`); `BidirectionalSyncCoordinator.rotateContextGeneration()` cancels stale runs on account/workspace switches (`INT-010`).
- **Conflict resolution (`02.07`):**
  - `DEFAULT_CONSERVATIVE_POLICY` (`packages/core/src/resolution/contracts.ts`) defaults to `manual-resolution` (`automaticResolutionEnabled: false`, `allowLwwOnDomainSensitive: false`, `allowClientWinsOverride: false`, `allowNegativeInventory: false`, `deletionPolicy: 'manual-review'`).
  - `compareCandidatesByLogicalOrder` (`packages/core/src/resolution/strategies.ts`) resolves logical order deterministically via `HLC -> replicaId -> operationId`. Default LWW is blocked on `inventory` and `ledger` records (`LWW_FORBIDDEN_FOR_DOMAIN`, `RES-031`).
  - CRDT modules (`g-counter`, `pn-counter`, `g-set`, `or-set`, `lww-register`, `crdt-map`) live under `packages/algorithms/src/crdt/`; `pn-counter` notes it must never substitute for transactional financial ledgers or non-negative stock (`CRDT-036`).

## Shared Component Reuse Inventory

| Component                                  | Existing Source Path                                 | Batch 03 Usage                                                                    | Status |
| :----------------------------------------- | :--------------------------------------------------- | :-------------------------------------------------------------------------------- | :----- |
| `DocsContent` / `docsMdxComponents`        | `apps/web/src/features/docs/mdx/`                    | Scoped `.docs-prose` wrapper and MDX component mapping                            | Reused |
| `DocsTable` (in-frame icon-only expand)    | `apps/web/src/features/docs/mdx/DocsTable.tsx`       | 14 uniquely labeled tables across 3 articles (5 + 5 + 4) inheriting expand dialog | Reused |
| `CodeBlock`                                | `packages/ui/src/components/code/CodeBlock.tsx`      | Verified comparator, JSON push response example, and tie-break excerpts           | Reused |
| `CodeWorkspace` (File View)                | `apps/web/src/components/code/CodeWorkspace.tsx`     | Verified multi-file source excerpts in all 3 articles                             | Reused |
| `TerminalBlock`                            | `packages/ui/src/components/code/TerminalBlock.tsx`  | Read-only `@synclab/core`, `@synclab/protocol`, `@synclab/algorithms` commands    | Reused |
| `DocsFileTree` / `DocsFolder` / `DocsFile` | `apps/web/src/features/docs/mdx/DocsFileTree.tsx`    | Focused module trees for queues, protocol/pull, and conflicts/resolution/crdt     | Reused |
| `DocsSteps` / `DocsStep`                   | `apps/web/src/features/docs/mdx/DocsSteps.tsx`       | Claiming/leasing, pull/checkpoint, and resolution lifecycles                      | Reused |
| `Accordion`                                | `packages/ui/src/components/navigation/Controls.tsx` | Priority aging, tenant validation, and CRDT invariant notes                       | Reused |
| `DocsCallout`                              | `apps/web/src/features/docs/mdx/DocsCallout.tsx`     | Explicit queue, protocol, and resolution non-claims                               | Reused |
| `DocsLinkCard`                             | `apps/web/src/features/docs/mdx/DocsLinkCard.tsx`    | Cross-links strictly to published articles                                        | Reused |
| `DocsPagination`                           | `apps/web/src/features/docs/DocsPagination.tsx`      | Registry-driven previous/next links                                               | Reused |
| `ThemeProvider`, `useToast`, `Icon`        | `packages/ui/src/`                                   | Light/dark/system themes, Copy-as-Markdown toast, Hugeicons                       | Reused |
| `DocsImage` / `DocsImagePreview`           | `apps/web/src/features/docs/mdx/`                    | Not needed on prose/table articles (no fabricated screenshots)                    | N/A    |

Zero duplicate components, zero new dependencies, zero custom SVGs, and zero trailing `#` heading links were introduced.

## Quality Gates

| Gate                                                           | Status    | Evidence                                                                                                                                 |
| :------------------------------------------------------------- | :-------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting (`prettier --write` on touched files)               | `PASS`    | `PRETTIER=0`                                                                                                                             |
| ESLint (`pnpm --filter @synclab/web exec eslint`)              | `PASS`    | `ESLINT_WEB=0` (0 errors, 0 warnings across all 8 files)                                                                                 |
| TypeScript (`pnpm --filter @synclab/web typecheck`)            | `PASS`    | `TYPECHECK=0`                                                                                                                            |
| Unit & `axe-core` tests (`vitest run`)                         | `PASS`    | `VITEST=0` — `docs-registry.test.ts` (5/5), `docs-mdx.test.tsx` (12/12), `docs-portal.test.tsx` (11/11) — **28/28 passed, 0 violations** |
| Production build (`pnpm --filter @synclab/web build`)          | `PASS`    | `BUILD=0` (`49.64s`), `PREVIEW_COUNT=0` (`MdxPreview` absent from `dist/assets/`)                                                        |
| Repo gates (`check:boundaries`, `check:exports`, `check:docs`) | `PASS`    | `BOUNDARIES=0` (15 packages), `EXPORTS=0` (613 files across 12 packages), `DOCS=0` (340 markdown files, 372 internal links)              |
| Live browser E2E walkthrough / multi-viewport screenshots      | `BLOCKED` | Not executed in this CLI-only session                                                                                                    |

## Next Documentation Batch

Batch 03 is complete and stopped per scope. Next batch in sequence (**final Core Concepts batch**):

- **02.08 — Idempotency** (`/docs/algorithms/idempotency`)
- **02.09 — Replica convergence** (`/docs/algorithms/convergence`)
- **02.10 — Consistency models** (`/docs/concepts/consistency-models`)
