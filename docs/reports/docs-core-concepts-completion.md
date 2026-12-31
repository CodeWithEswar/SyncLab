# SyncLab Docs — Core Concepts Batch 04 & Section Completion Audit

**Status:** Complete — **Core Concepts section 11/11 published** (`27` published, `80` planned, `3` external overall). Automated checks, tests, production build, correctness grep audit, and static governance gates passed; live browser E2E walkthrough and multi-viewport screenshots (`320px–2560px`) are honestly marked `BLOCKED` in this CLI-only session.  
**Date:** 2026-12-30

## Published Articles in Batch 04

| Phase | Title               | Canonical Route                     | Source Page Component    | Status    |
| :---- | :------------------ | :---------------------------------- | :----------------------- | :-------- |
| 02.08 | Idempotency         | `/docs/algorithms/idempotency`      | `IdempotencyPage`        | Published |
| 02.09 | Replica convergence | `/docs/algorithms/convergence`      | `ReplicaConvergencePage` | Published |
| 02.10 | Consistency models  | `/docs/concepts/consistency-models` | `ConsistencyModelsPage`  | Published |

_(Aliases `/docs/concepts/idempotency` and `/docs/concepts/replica-convergence` preserved.)_

## Complete Core Concepts Audit (11/11 Published)

| Phase | Article                       | Canonical Route                            | Source Verification |
| :---- | :---------------------------- | :----------------------------------------- | :------------------ |
| 02.01 | Offline-first architecture    | `/docs/concepts/offline-first`             | Published & tested  |
| 02.02 | Offline synchronization       | `/docs/concepts/synchronization`           | Published & tested  |
| 02.03 | Local persistence             | `/docs/concepts/local-persistence`         | Published & tested  |
| 02.04 | Operation lifecycle           | `/docs/concepts/operation-lifecycle`       | Published & tested  |
| 02.05 | Operation queues              | `/docs/concepts/operation-queues`          | Published & tested  |
| 02.06 | Push and pull synchronization | `/docs/concepts/push-pull-synchronization` | Published & tested  |
| 02.07 | Conflict resolution           | `/docs/concepts/conflict-resolution`       | Published & tested  |
| 02.08 | Idempotency                   | `/docs/algorithms/idempotency`             | Published & tested  |
| 02.09 | Replica convergence           | `/docs/algorithms/convergence`             | Published & tested  |
| 02.10 | Consistency models            | `/docs/concepts/consistency-models`        | Published & tested  |
| 02.11 | Network failures              | `/docs/concepts/network-failures`          | Published (prior)   |

## Distributed Systems Correctness Audit

Automated grep across all `apps/web/src/features/docs/pages/*.tsx` verified zero misleading claims for:

- `exactly-once network delivery` (only present inside explicit non-claim callouts)
- `zero data loss` (only present inside explicit non-claim callouts)
- `always converges` (0 occurrences)
- `pick any two` (only negated in CAP explanation)
- `Lamport timestamps alone detect` (0 misleading claims)

Previously published `replica-convergence` stub wording ("Strong eventual consistency requires replicas…") was replaced with source-verified quiescence, `VerificationStatus`, and Merkle verification boundaries.

## Key Source Findings Verified in Batch 04

- **Idempotency (`02.08`):** `CURRENT_FINGERPRINT_VERSION = 'jcs-sha256-v1'`, `DuplicateClassification` (9 values), `DEFAULT_RETENTION_POLICY` (`fullReceiptDays: 90`, `preserveIdentityTombstones: true`, `maxBatchSize: 500`, `autoCleanupEnabled: false`) in `packages/core/src/synchronization/idempotency/types.ts`; `FINGERPRINT_INCLUDED_FIELDS` / `FINGERPRINT_EXCLUDED_FIELDS` and explicit non-signature note in `packages/protocol/src/fingerprints.ts`.
- **Replica convergence (`02.09`):** `VerificationStatus` (9 values), `QuiescenceStatus` (8 values), `StateManifestV1`, and `QuiescenceResult.safeForConvergenceClaim` in `packages/core/src/consistency/contracts.ts`; `GCounterState` componentwise-max merge in `packages/algorithms/src/crdt/g-counter.ts`.
- **Consistency models (`02.10`):** Educational overview distinguishing linearizability, sequential, causal, eventual, and strong eventual consistency, session guarantees, CAP theorem caveats, PostgreSQL isolation vs. distributed visibility, and a 11-row Core Concepts summary table.

## Shared Component Reuse Inventory

| Component                                  | Existing Source Path                                 | Batch 04 Usage                                                                    | Status |
| :----------------------------------------- | :--------------------------------------------------- | :-------------------------------------------------------------------------------- | :----- |
| `DocsContent` / `docsMdxComponents`        | `apps/web/src/features/docs/mdx/`                    | Scoped `.docs-prose` wrapper and MDX component mapping                            | Reused |
| `DocsTable` (in-frame icon-only expand)    | `apps/web/src/features/docs/mdx/DocsTable.tsx`       | 16 uniquely labeled tables across 3 articles (6 + 5 + 5) inheriting expand dialog | Reused |
| `CodeBlock`                                | `packages/ui/src/components/code/CodeBlock.tsx`      | Verified fingerprint fields & educational G-Counter merge excerpts                | Reused |
| `CodeWorkspace` (File View)                | `packages/ui/src/components/code/CodeWorkspace.tsx`  | Verified multi-file source excerpts in 02.08 & 02.09                              | Reused |
| `TerminalBlock`                            | `packages/ui/src/components/code/TerminalBlock.tsx`  | Read-only `@synclab/core` and `@synclab/algorithms` commands                      | Reused |
| `DocsFileTree` / `DocsFolder` / `DocsFile` | `apps/web/src/features/docs/mdx/DocsFileTree.tsx`    | Focused module trees for idempotency, consistency, merkle, and crdt               | Reused |
| `DocsSteps` / `DocsStep`                   | `apps/web/src/features/docs/mdx/DocsSteps.tsx`       | Lost-ack replay, quiescence/Merkle, and Device Studio visibility steps            | Reused |
| `Accordion`                                | `packages/ui/src/components/navigation/Controls.tsx` | External side effects, Convergence Studio link, and DB isolation notes            | Reused |
| `DocsCallout`                              | `apps/web/src/features/docs/mdx/DocsCallout.tsx`     | Explicit non-claims & fingerprint non-signature callouts                          | Reused |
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
| Unit & `axe-core` tests (`vitest run`)                         | `PASS`    | `VITEST=0` — `docs-registry.test.ts` (5/5), `docs-mdx.test.tsx` (12/12), `docs-portal.test.tsx` (12/12) — **29/29 passed, 0 violations** |
| Production build (`pnpm --filter @synclab/web build`)          | `PASS`    | `BUILD=0` (`29.72s`), `PREVIEW_COUNT=0` (`MdxPreview` absent from `dist/assets/`)                                                        |
| Repo gates (`check:boundaries`, `check:exports`, `check:docs`) | `PASS`    | `BOUNDARIES=0` (15 packages), `EXPORTS=0` (616 files across 12 packages), `DOCS=0` (340 markdown files, 372 internal links)              |
| Live browser E2E walkthrough / multi-viewport screenshots      | `BLOCKED` | Not executed in this CLI-only session                                                                                                    |

## Next Section

Core Concepts is complete (**11/11 published**) and stopped cleanly per scope. Next section in sequence: **Phase 03 — Architecture** (`03.01 System overview`, `03.02 Architecture diagram` — no custom diagram until explicitly approved, and `03.03 Synchronization engine`).
