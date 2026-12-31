# SyncLab Docs — Core Concepts Batch 02 Report

**Status:** Complete — all three articles independently implemented, source-verified, and **published** (`8/11` published in Core Concepts; `24` published, `83` planned, `3` external overall). Automated checks, tests, production build, and static governance gates passed; live browser E2E walkthrough and multi-viewport screenshots (`320px–2560px`) are honestly marked `BLOCKED` in this CLI-only session.  
**Date:** 2026-12-30

## Published Articles in This Batch

| Phase | Title                   | Canonical Route                      | Source Page Component        | Status    |
| :---- | :---------------------- | :----------------------------------- | :--------------------------- | :-------- |
| 02.02 | Offline synchronization | `/docs/concepts/synchronization`     | `OfflineSynchronizationPage` | Published |
| 02.03 | Local persistence       | `/docs/concepts/local-persistence`   | `LocalPersistencePage`       | Published |
| 02.04 | Operation lifecycle     | `/docs/concepts/operation-lifecycle` | `OperationLifecyclePage`     | Published |

_(Existing alias `/docs/concepts/offline-synchronization` → `/docs/concepts/synchronization` preserved.)_

## Key Source Findings Verified

- **Offline synchronization (`02.02`):**
  - `PushSyncEngine` (`packages/core/src/synchronization/coordinator.ts`) executes zero network requests inside SQLite transactions (`PUSH-021`), preserves uncertain/lost responses as `outcome_unknown` (`PUSH-008`, `PUSH-009`), never advances pull checkpoints (`PUSH-026`), and never claims replica convergence (`PUSH-025`).
  - `operationAcknowledgementSchema` (`packages/protocol/src/schemas.ts`) distinguishes `applied`, `duplicate`, `conflict`, and `rejected`.
  - Retry scheduling, classification, and circuit breaking live in `packages/core/src/synchronization/retry/`.
- **Local persistence (`02.03`):**
  - `LOCAL_SCHEMA_VERSION = 19` (`packages/sqlite-adapter/src/migrations/registry.ts`) defines ordered idempotent migrations (`local_migrations`, `local_metadata`, `local_collections`, `local_records`, `local_record_versions`, `local_sequence_state`, `local_outbox`).
  - Browser SQLite WASM (`packages/sqlite-adapter/src/browser/index.ts`) uses `opfs-sahpool` VFS without global COOP/COEP headers and requires explicit `allowMemoryFallback: true`.
  - Node SQLite (`packages/sqlite-adapter/src/node/node-sqlite-adapter.ts`) enforces canonical root containment and `node:sqlite` WAL durability.
- **Operation lifecycle (`02.04`):**
  - `mutationOperationSchema` (`packages/protocol/src/schemas.ts`) enforces v1 full-replacement semantics across `create` (`baseRevision: null`), `update`, and `delete` (non-null decimal revision string).
  - `OUTBOX_TRANSITIONS` (`packages/core/src/queues/state-machine.ts`) defines exact transitions across all 9 outbox states (`pending`, `claimed`, `in_flight`, `acknowledged`, `retry_waiting`, `outcome_unknown`, `conflict`, `rejected`, `dead_letter`); `INBOX_TRANSITIONS` covers all 6 inbox states.

## Shared Component Reuse Inventory

| Component                                  | Existing Source Path                                 | Batch 02 Usage                                                                     | Status |
| :----------------------------------------- | :--------------------------------------------------- | :--------------------------------------------------------------------------------- | :----- |
| `DocsContent` / `docsMdxComponents`        | `apps/web/src/features/docs/mdx/`                    | Scoped `.docs-prose` wrapper and MDX component mapping                             | Reused |
| `DocsTable` (with icon-only expanded view) | `apps/web/src/features/docs/mdx/DocsTable.tsx`       | 13 uniquely labeled tables across 3 articles (4 + 4 + 5) inheriting expand dialog  | Reused |
| `CodeBlock`                                | `packages/ui/src/components/code/CodeBlock.tsx`      | Verified schema & option excerpts per article                                      | Reused |
| `CodeWorkspace` (File View)                | `packages/ui/src/components/code/CodeWorkspace.tsx`  | Verified multi-file source excerpts in all 3 articles                              | Reused |
| `TerminalBlock`                            | `packages/ui/src/components/code/TerminalBlock.tsx`  | Read-only `@synclab/core`, `@synclab/sqlite-adapter`, `@synclab/protocol` commands | Reused |
| `DocsFileTree` / `DocsFolder` / `DocsFile` | `apps/web/src/features/docs/mdx/DocsFileTree.tsx`    | Focused module trees for sync, sqlite-adapter, and queues                          | Reused |
| `DocsSteps` / `DocsStep`                   | `apps/web/src/features/docs/mdx/DocsSteps.tsx`       | Push pipeline, init/migration sequence, and operation lifecycle steps              | Reused |
| `Accordion`                                | `packages/ui/src/components/navigation/Controls.tsx` | Retry/circuit breaker, storage security, and Operation Studio trace notes          | Reused |
| `DocsCallout`                              | `apps/web/src/features/docs/mdx/DocsCallout.tsx`     | Explicit guarantees & non-claims per article                                       | Reused |
| `DocsLinkCard`                             | `apps/web/src/features/docs/mdx/DocsLinkCard.tsx`    | Cross-links strictly to published articles                                         | Reused |
| `DocsPagination`                           | `apps/web/src/features/docs/DocsPagination.tsx`      | Registry-driven previous/next links                                                | Reused |
| `ThemeProvider`, `useToast`, `Icon`        | `packages/ui/src/`                                   | Light/dark/system themes, Copy-as-Markdown toast, Hugeicons                        | Reused |
| `DocsImage` / `DocsImagePreview`           | `apps/web/src/features/docs/mdx/`                    | Not needed on prose/table articles (no fabricated screenshots)                     | N/A    |

Zero duplicate components, zero new dependencies, zero custom SVGs, and zero trailing `#` heading links were introduced.

## Quality Gates

| Gate                                                           | Status    | Evidence                                                                                                                                 |
| :------------------------------------------------------------- | :-------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting (`prettier --write` on touched files)               | `PASS`    | `PRETTIER=0`                                                                                                                             |
| ESLint (`pnpm --filter @synclab/web exec eslint`)              | `PASS`    | `ESLINT_WEB=0` (0 errors, 0 warnings across all 8 files)                                                                                 |
| TypeScript (`pnpm --filter @synclab/web typecheck`)            | `PASS`    | `TYPECHECK=0`                                                                                                                            |
| Unit & `axe-core` tests (`vitest run`)                         | `PASS`    | `VITEST=0` — `docs-registry.test.ts` (5/5), `docs-mdx.test.tsx` (12/12), `docs-portal.test.tsx` (10/10) — **27/27 passed, 0 violations** |
| Production build (`pnpm --filter @synclab/web build`)          | `PASS`    | `BUILD=0` (`27.74s`), `PREVIEW_COUNT=0` (`MdxPreview` absent from `dist/assets/`)                                                        |
| Repo gates (`check:boundaries`, `check:exports`, `check:docs`) | `PASS`    | `BOUNDARIES=0` (15 packages), `EXPORTS=0` (610 files across 12 packages), `DOCS=0` (340 markdown files, 372 internal links)              |
| Live browser E2E walkthrough / multi-viewport screenshots      | `BLOCKED` | Not executed in this CLI-only session                                                                                                    |

## Next Documentation Batch

Batch 02 is complete and stopped per scope. Next batch in sequence:

- **02.05 — Operation queues** (`/docs/concepts/operation-queues`)
- **02.06 — Push and pull synchronization** (`/docs/concepts/push-pull-sync`)
- **02.07 — Conflict resolution** (`/docs/concepts/conflict-resolution`)
