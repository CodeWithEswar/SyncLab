# SyncLab Docs — Phase 01.05 Report: Your First Simulation

**Status:** Complete — final page of the **Getting Started** category (`5/5` published). All documented simulation studios, failure modes, operation fields, conflict rules, and Merkle convergence checks were verified against repository source; automated tests, scoped ESLint, TypeScript, production build, and static governance gates passed; live browser E2E walkthrough and multi-viewport screenshots are honestly marked `BLOCKED` in this CLI-only session.  
**Date:** 2026-12-30  
**Canonical Route:** `/docs/getting-started/first-simulation`  
**Browser Title:** `Your first simulation | SyncLab Docs`

## Verified Simulation Capabilities & Routes

| Capability                              | Route                             | Classification | Verified Basis                                                                                                   |
| :-------------------------------------- | :-------------------------------- | :------------- | :--------------------------------------------------------------------------------------------------------------- |
| Device isolation & manual sync          | `/devices`                        | Implemented    | `DeviceStudioPage.tsx` (`Device Alpha`, `Device Beta`, `Isolate`, `Enable transport`, `Sync now`, `DEV-020`)     |
| Lost-response & duplicate replay        | `/sync`                           | Implemented    | `PushStudioPage.tsx` (`RESPONSE_LOST_AFTER_COMMIT`, `outcome_unknown`, `NETWORK_OFFLINE`, `status: 'duplicate'`) |
| Trace & redacted operation inspector    | `/operations`                     | Implemented    | `OperationStudioPage.tsx` (redacted `op_8f21` trace timeline and DLQ recovery plan)                              |
| Three-way diff & conflict preview       | `/conflicts`                      | Implemented    | `ConflictStudioPage.tsx` (`BASE_RECORD`, deltas `-10`/`-20`, inventory LWW blocked by default, `CON-018`)        |
| SHA-256 / Merkle tree verification      | `/convergence`                    | Implemented    | `ConvergenceStudioPage.tsx` (`equivalent`, `expected_lag`, `pending_local_changes`, `divergent`)                 |
| Seeded network fault probes (optional)  | `/network`                        | Implemented    | `NetworkConditionsStudioPage.tsx` (`NetworkFailureEngine`, `NETWORK_PRESETS_V1`)                                 |
| CRDT & clock playgrounds (related docs) | `/docs/algorithms/lamport-clocks` | Educational    | Existing Algorithm Academy interactive playground                                                                |

Honest non-claims preserved: no exactly-once network delivery, no strong consistency during partitions, no universal auto-merge, and no shared mutable production state across isolated laboratory studios.

## Mandatory Component Reuse Inventory

| Component                                  | Existing Source Path                                 | Usage on Page                                                                  | Status |
| :----------------------------------------- | :--------------------------------------------------- | :----------------------------------------------------------------------------- | :----- |
| `DocsContent` / `docsMdxComponents`        | `apps/web/src/features/docs/mdx/`                    | Scoped `.docs-prose` wrapper and MDX component registry                        | Reused |
| `DocsSteps` / `DocsStep`                   | `apps/web/src/features/docs/mdx/DocsSteps.tsx`       | 6-step reproducible simulation walkthrough                                     | Reused |
| `DocsTable`                                | `apps/web/src/features/docs/mdx/mdx-components.tsx`  | 6 uniquely labeled, keyboard-focusable scrollable tables                       | Reused |
| `DocsCallout`                              | `apps/web/src/features/docs/mdx/DocsCallout.tsx`     | Honest experimental scope (`important`) and domain-invariant (`warning`) notes | Reused |
| `CodeBlock`                                | `packages/ui/src/components/code/CodeBlock.tsx`      | Idempotent receipt lookup excerpt from `PushStudioPage.tsx`                    | Reused |
| `CodeWorkspace` (File View)                | `packages/ui/src/components/code/CodeWorkspace.tsx`  | Multi-file viewer for `PushStudioPage.tsx` and `ConflictStudioPage.tsx`        | Reused |
| `TerminalBlock`                            | `packages/ui/src/components/code/TerminalBlock.tsx`  | Read-only `pnpm --filter @synclab/web test` command                            | Reused |
| `DocsFileTree` / `DocsFolder` / `DocsFile` | `apps/web/src/features/docs/mdx/DocsFileTree.tsx`    | Expandable implementation map for `packages/core/src` and studio pages         | Reused |
| `Accordion`                                | `packages/ui/src/components/navigation/Controls.tsx` | Optional Network Conditions Studio (`/network`) experiment                     | Reused |
| `DocsLinkCard`                             | `apps/web/src/features/docs/mdx/DocsLinkCard.tsx`    | Next-steps links into Core Concepts, Algorithm Academy, and Reliability        | Reused |
| `DocsPagination`                           | `apps/web/src/features/docs/DocsPagination.tsx`      | Registry-driven `Project structure` ← → next page links                        | Reused |
| `ThemeProvider`, `useToast`, `Icon`        | `packages/ui/src/`                                   | Light/dark/system themes, Copy-as-Markdown toast, Hugeicons                    | Reused |

Zero duplicate components, zero new dependencies, zero custom SVGs, and zero trailing `#` heading links were introduced.

## Implemented & Updated Files

- `apps/web/src/features/docs/pages/FirstSimulationPage.tsx` — Source-verified tutorial covering `/devices`, `/sync`, `/operations`, `/conflicts`, `/convergence`, and optional `/network`.
- `apps/web/src/features/docs/DocsArticleView.tsx` — Routes `article.id === 'first-simulation'` to `<FirstSimulationPage />`.
- `apps/web/src/features/docs/docs-registry.ts` — Updated metadata/search keywords and added `'first-simulation'` to `CUSTOM_COMPONENT_PAGES`.
- `apps/web/src/features/docs/docs-published.ts` — Promoted `'first-simulation'` to **published** with 9 TOC headings (`22 published`, `85 planned`, `3 external`).
- `docs/planning/documentation-roadmap.md` — Updated summary (`22` published, `85` planned; `Getting started`: `5 published (Complete)`), published table, and next sequence pointer (`02.01 Offline-first architecture`).
- `apps/web/src/__tests__/docs-registry.test.ts` — Updated coverage assertions (`22` published, `85` planned), neighbor checks (`offline-synchronization` in prod, `offline-first` in dev), and switched planned-topic lookup to `/docs/concepts/offline-first`.
- `apps/web/src/__tests__/docs-portal.test.tsx` — Updated sidebar count (`22 published · 12 categories`), switched planned-page test to `/docs/concepts/offline-first`, and added dedicated **Your first simulation** render + landmark + pagination + `axe-core` test.

## Security & Data Isolation Check

- All laboratory studios run in guest-accessible, isolated in-memory stores with no cloud account required and no production data exposed.
- Operation traces redact authorization headers, cookies, API keys, and passwords before display.
- Read-only `TerminalBlock` commands execute nothing.

## Quality Gates

| Gate                                                           | Status    | Evidence                                                                                                                               |
| :------------------------------------------------------------- | :-------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting (`prettier --write` on touched files)               | `PASS`    | `PRETTIER=0`                                                                                                                           |
| ESLint (`pnpm --filter @synclab/web exec eslint`)              | `PASS`    | `ESLINT_WEB=0` (0 errors, 0 warnings on scoped files)                                                                                  |
| TypeScript (`pnpm --filter @synclab/web typecheck`)            | `PASS`    | `TYPECHECK=0`                                                                                                                          |
| Unit & `axe-core` tests (`vitest run`)                         | `PASS`    | `VITEST=0` — `docs-registry.test.ts` (5/5), `docs-mdx.test.tsx` (11/11), `docs-portal.test.tsx` (8/8) — **24/24 passed, 0 violations** |
| Production build (`pnpm --filter @synclab/web build`)          | `PASS`    | `BUILD=0` (`51.09s`), `PREVIEW_COUNT=0` (`MdxPreview` absent from `dist/assets/`)                                                      |
| Repo gates (`check:boundaries`, `check:exports`, `check:docs`) | `PASS`    | `BOUNDARIES=0` (15 packages), `EXPORTS=0` (605 files across 12 packages), `DOCS=0` (340 markdown files, 372 internal links)            |
| Live browser E2E walkthrough / multi-viewport screenshots      | `BLOCKED` | Not executed in this CLI-only session                                                                                                  |

_(Known non-blocking test stderr note: existing `Project structure` test emits two React `act(...)` stderr warnings from async Shiki highlighting in `CodeBlock`, and jsdom prints `HTMLCanvasElement.getContext()` not implemented; all 24 tests pass.)_

## Category Status & Next Documentation Task

- **Getting Started (Phase 01):** **Complete (5/5 published)** — Introduction, Quickstart, Installation, Project structure, and Your first simulation.
- **Next planned documentation page (not started):** **Phase 02.01 — Offline-first architecture** (`/docs/concepts/offline-first`).
