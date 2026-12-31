# SyncLab Docs — Phase 02.01 Report: Offline-First Architecture

**Status:** Complete — published under **Core Concepts** (`7/11` published in Core Concepts; `23` published, `84` planned, `3` external overall). All architectural boundaries, storage adapters, operation statuses, transport contracts, and source excerpts were verified against repository code; automated checks, tests, build, and static governance gates passed; live browser E2E walkthrough and multi-viewport screenshots (`320px–2560px`) are honestly marked `BLOCKED` in this CLI-only session.  
**Date:** 2026-12-30  
**Canonical Route:** `/docs/concepts/offline-first` _(preserved from existing registry; prompt suggested `/docs/concepts/offline-first-architecture`)_  
**Browser Title:** `Offline-first architecture | SyncLab Docs`

## Architecture & Source Discovery Findings

- **Local persistence (`packages/sqlite-adapter`):**
  - Browser backend (`src/browser/index.ts`): `@sqlite.org/sqlite-wasm` using `opfs-sahpool` VFS (`initializeBrowserSqlite`), avoiding global COOP/COEP headers that can interfere with OAuth flows. Never silently downgrades durable `opfs` to `memory` (`allowMemoryFallback: true` required).
  - Node backend (`src/node/node-sqlite-adapter.ts`): backs integration, crash-recovery, and multi-device reliability tests.
- **Wire & SDK transport contracts:** `SyncTransport` (`packages/protocol/src/transport.ts`), `PushTransportAdapter` (`packages/core/src/synchronization/types.ts`), and `SdkTransportAdapter` (`packages/sdk/src/contracts.ts`).
- **Operation & queue state machines:** `PendingOperationRecord` and `MutationOutcomeStatus` (`packages/sdk/src/contracts.ts`); `OUTBOX_STATUSES` and `INBOX_STATUSES` (`packages/core/src/queues/contracts.ts`); `SyncLifecycleState` (`packages/core/src/synchronization/types.ts`).
- **Authoritative cloud storage:** PostgreSQL with Row Level Security (`packages/postgres-adapter/`, `supabase/`).
- **Web studios & Academy:** Interactive studios under `apps/web/src/features/*` operate as isolated in-memory sandboxes; Algorithm Academy playgrounds are explicitly labeled educational.

## Mandatory Component Reuse Inventory

| Component                                  | Existing Source Path                                 | Article Usage                                                               | Status |
| :----------------------------------------- | :--------------------------------------------------- | :-------------------------------------------------------------------------- | :----- |
| `DocsContent` / `docsMdxComponents`        | `apps/web/src/features/docs/mdx/`                    | Scoped `.docs-prose` wrapper and MDX component registry                     | Reused |
| `DocsTable` (with icon-only expanded view) | `apps/web/src/features/docs/mdx/DocsTable.tsx`       | 7 uniquely labeled tables automatically inheriting icon-only expand dialog  | Reused |
| `CodeBlock`                                | `packages/ui/src/components/code/CodeBlock.tsx`      | Verified `PendingOperationRecord` / `MutationOutcomeStatus` excerpt         | Reused |
| `CodeWorkspace` (File View)                | `packages/ui/src/components/code/CodeWorkspace.tsx`  | Verified excerpts from `protocol`, `core/queues`, `core/sync`, `sqlite`     | Reused |
| `TerminalBlock`                            | `packages/ui/src/components/code/TerminalBlock.tsx`  | Read-only `pnpm --filter @synclab/core test` command                        | Reused |
| `DocsFileTree` / `DocsFolder` / `DocsFile` | `apps/web/src/features/docs/mdx/DocsFileTree.tsx`    | Focused architecture module tree under `packages/`                          | Reused |
| `Tabs`                                     | `packages/ui/src/components/navigation/`             | Offline-first vs. traditional interaction sequence switcher                 | Reused |
| `DocsSteps` / `DocsStep`                   | `apps/web/src/features/docs/mdx/DocsSteps.tsx`       | 7-step conceptual synchronization lifecycle                                 | Reused |
| `Accordion`                                | `packages/ui/src/components/navigation/Controls.tsx` | Convergence verification explanation (SHA-256 / Merkle trees)               | Reused |
| `DocsCallout`                              | `apps/web/src/features/docs/mdx/DocsCallout.tsx`     | Explicit correctness boundaries & non-claims (`important`)                  | Reused |
| `DocsLinkCard`                             | `apps/web/src/features/docs/mdx/DocsLinkCard.tsx`    | 6 links strictly to published related documentation                         | Reused |
| `DocsPagination`                           | `apps/web/src/features/docs/DocsPagination.tsx`      | Registry-driven `Your first simulation` ← → `Offline synchronization` links | Reused |
| `ThemeProvider`, `useToast`, `Icon`        | `packages/ui/src/`                                   | Light/dark/system themes, Copy-as-Markdown toast, Hugeicons                 | Reused |
| `DocsImage` / `DocsImagePreview`           | `apps/web/src/features/docs/mdx/`                    | Not needed on this prose-led architecture page (no screenshots fabricated)  | N/A    |

Zero duplicate components, zero new dependencies, zero custom SVGs, and zero trailing `#` heading links were introduced.

## Implemented & Updated Files

- `apps/web/src/features/docs/pages/OfflineFirstPage.tsx` — Source-verified Phase 02.01 documentation article.
- `apps/web/src/features/docs/DocsArticleView.tsx` — Routes `article.id === 'offline-first'` to `<OfflineFirstPage />`.
- `apps/web/src/features/docs/docs-registry.ts` — Updated description/keywords and added `'offline-first'` to `CUSTOM_COMPONENT_PAGES`.
- `apps/web/src/features/docs/docs-published.ts` — Promoted `'offline-first'` to **published** with 17 TOC headings (`23 published`, `84 planned`, `3 external`).
- `docs/planning/documentation-roadmap.md` — Updated summary (`23` published, `84` planned; `Core concepts`: `7 published, 4 planned`) and published table.
- `apps/web/src/__tests__/docs-registry.test.ts` — Updated coverage counts (`23`/`84`), neighbor checks, and planned-topic check (`/docs/concepts/operation-lifecycle`).
- `apps/web/src/__tests__/docs-portal.test.tsx` — Updated sidebar count (`23 published · 12 categories`), planned-page check (`/docs/concepts/operation-lifecycle`), and added dedicated **Offline-first architecture** test (tabs, code, workspace, terminal, file tree, all 7 unique table landmarks + icon-only `Expand table` controls, pagination, `axe-core`).

## Security & Accuracy Notes

- Explicitly documents offline authorization limits: cached permissions can become stale, local databases are scoped by account/workspace, and PostgreSQL RLS remains authoritative on sync.
- Never claims exactly-once network delivery, immediate cross-replica consistency, universal auto-merge, or zero data loss.
- Conceptual examples (two-device divergence table and 7-step lifecycle) are explicitly labeled as conceptual.
- No `.env`, credentials, or private files are exposed.

## Quality Gates

| Gate                                                           | Status    | Evidence                                                                                                                               |
| :------------------------------------------------------------- | :-------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting (`prettier --write` on touched files)               | `PASS`    | `PRETTIER=0`                                                                                                                           |
| ESLint (`pnpm --filter @synclab/web exec eslint`)              | `PASS`    | `ESLINT_WEB=0` (0 errors, 0 warnings)                                                                                                  |
| TypeScript (`pnpm --filter @synclab/web typecheck`)            | `PASS`    | `TYPECHECK=0`                                                                                                                          |
| Unit & `axe-core` tests (`vitest run`)                         | `PASS`    | `VITEST=0` — `docs-registry.test.ts` (5/5), `docs-mdx.test.tsx` (12/12), `docs-portal.test.tsx` (9/9) — **26/26 passed, 0 violations** |
| Production build (`pnpm --filter @synclab/web build`)          | `PASS`    | `BUILD=0` (`27.10s`), `PREVIEW_COUNT=0` (`MdxPreview` absent from `dist/assets/`)                                                      |
| Repo gates (`check:boundaries`, `check:exports`, `check:docs`) | `PASS`    | `BOUNDARIES=0` (15 packages), `EXPORTS=0` (607 files across 12 packages), `DOCS=0` (340 markdown files, 372 internal links)            |
| Live browser E2E walkthrough / multi-viewport screenshots      | `BLOCKED` | Not executed in this CLI-only session                                                                                                  |

## Next Documentation Task

Phase 02.01 is complete and stopped per scope. In the repository registry, `02.02 Offline synchronization` and `02.03 Local persistence` are already published; the next **planned** Core Concepts page is **Phase 02.04 — Operation lifecycle** (`/docs/concepts/operation-lifecycle`).
