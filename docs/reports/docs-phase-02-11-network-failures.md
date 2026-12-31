# SyncLab Docs — Phase 02.11 Report: Network Failures

**Status:** Complete — standalone source-verified page replacing the earlier stub, keeping **Core Concepts 11/11 published** (`27` published, `80` planned, `3` external overall). Automated checks, tests, production build, and static governance gates passed; live browser E2E walkthrough and multi-viewport screenshots (`320px–2560px`) are honestly marked `BLOCKED` in this CLI-only session.  
**Date:** 2026-12-31  
**Canonical Route:** `/docs/concepts/network-failures`  
**Browser Title:** `Network failures | SyncLab Docs`

## Key Source Findings Verified

- **Application-level failure injection (`packages/core/src/networking/`):**
  - `NetworkFailureEngine` (`engine.ts`) enforces device-scoped policies (`NET-003`, `NET-025`), emergency stop `disableAllPolicies()` (`NET-027`), outbound pipeline (`Blackout -> Request loss -> Duplicate expansion -> Latency/jitter -> Bandwidth -> Dispatch`), and inbound pipeline (`Response loss -> Response latency/jitter -> Deliver outcome`). Never fabricates `200 OK`, never modifies payloads, and adds zero hidden retries.
  - `NETWORK_SAFETY_LIMITS` (`contracts.ts`): `maxLatencyMs: 30_000`, `maxJitterMs: 10_000`, `maxAdditionalCopies: 5`, `maxReorderWindowMs: 10_000`, `minBandwidthKbps: 8`, `maxBandwidthKbps: 1_000_000`, `maxTimeoutMs: 60_000`, `maxAbsClockOffsetMs: ±86_400_000`, `maxDecisionHistory: 200`.
- **Device transport isolation (`packages/core/src/devices/transport-gate.ts`):** `DeviceTransportGate` (`enabled` / `isolated`, `DEV-020`–`DEV-022`) affects only the owning virtual device (never browser `navigator.onLine` or sibling devices) and reports `isolated_before_dispatch` (`possiblyDispatched: false`) or `isolated_in_flight` (`possiblyDispatched: true`).
- **HTTP transport (`packages/core/src/synchronization/http-transport.ts`):** `HttpSyncTransport` defaults to `15_000 ms`, never retries `POST` automatically (`PUSH-008`, `PUSH-011`), never leaks bearer tokens, validates response size/schema, and classifies HTTP statuses (`401`, `403`, `429`, `400`/`422`, `>=500`).
- **Verified interactive studios:** `/devices`, `/network`, `/sync`, `/chaos`, `/recovery`, and `/convergence` all exist in `apps/web/src/app/router/createAppRouter.tsx`.

## Component Reuse Inventory

| Component                                  | Existing Source Path                                 | Article Usage                                                             | Status |
| :----------------------------------------- | :--------------------------------------------------- | :------------------------------------------------------------------------ | :----- |
| `DocsContent` / `docsMdxComponents`        | `apps/web/src/features/docs/mdx/`                    | Scoped `.docs-prose` wrapper and MDX component mapping                    | Reused |
| `DocsTable` (in-frame icon-only expand)    | `apps/web/src/features/docs/mdx/DocsTable.tsx`       | 7 uniquely labeled tables inheriting icon-only expand dialog              | Reused |
| `CodeBlock`                                | `packages/ui/src/components/code/CodeBlock.tsx`      | `NetworkFailureEngine` pipeline excerpt                                   | Reused |
| `CodeWorkspace` (File View)                | `packages/ui/src/components/code/CodeWorkspace.tsx`  | Verified excerpts from `networking/contracts`, `transport-gate`, `http`   | Reused |
| `TerminalBlock`                            | `packages/ui/src/components/code/TerminalBlock.tsx`  | Read-only `pnpm --filter @synclab/core test` command                      | Reused |
| `DocsFileTree` / `DocsFolder` / `DocsFile` | `apps/web/src/features/docs/mdx/DocsFileTree.tsx`    | Focused module tree for `networking`, `devices`, and `synchronization`    | Reused |
| `DocsSteps` / `DocsStep`                   | `apps/web/src/features/docs/mdx/DocsSteps.tsx`       | Lost-acknowledgement & replay recovery sequence                           | Reused |
| `Accordion`                                | `packages/ui/src/components/navigation/Controls.tsx` | Interactive studio directory & `disableAllPolicies()` emergency stop note | Reused |
| `DocsCallout`                              | `apps/web/src/features/docs/mdx/DocsCallout.tsx`     | Explicit network failure boundaries & non-claims                          | Reused |
| `DocsLinkCard`                             | `apps/web/src/features/docs/mdx/DocsLinkCard.tsx`    | Cross-links strictly to published articles                                | Reused |
| `DocsPagination`                           | `apps/web/src/features/docs/DocsPagination.tsx`      | Registry-driven `Replica convergence` ← → `Consistency models` navigation | Reused |
| `ThemeProvider`, `useToast`, `Icon`        | `packages/ui/src/`                                   | Light/dark/system themes, Copy-as-Markdown toast, Hugeicons               | Reused |
| `DocsImage` / `DocsImagePreview`           | `apps/web/src/features/docs/mdx/`                    | Not needed on prose/table article (no fabricated screenshots)             | N/A    |

Zero duplicate components, zero new dependencies, zero custom SVGs, and zero trailing `#` heading links were introduced.

## Quality Gates

| Gate                                                           | Status    | Evidence                                                                                                                                 |
| :------------------------------------------------------------- | :-------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting (`prettier --write` on touched files)               | `PASS`    | `PRETTIER=0`                                                                                                                             |
| ESLint (`pnpm --filter @synclab/web exec eslint`)              | `PASS`    | `ESLINT_WEB=0` (0 errors, 0 warnings across all 5 files)                                                                                 |
| TypeScript (`pnpm --filter @synclab/web typecheck`)            | `PASS`    | `TYPECHECK=0`                                                                                                                            |
| Unit & `axe-core` tests (`vitest run`)                         | `PASS`    | `VITEST=0` — `docs-registry.test.ts` (5/5), `docs-mdx.test.tsx` (12/12), `docs-portal.test.tsx` (13/13) — **30/30 passed, 0 violations** |
| Production build (`pnpm --filter @synclab/web build`)          | `PASS`    | `BUILD=0` (`42.96s`), `PREVIEW_COUNT=0` (`MdxPreview` absent from `dist/assets/`)                                                        |
| Repo gates (`check:boundaries`, `check:exports`, `check:docs`) | `PASS`    | `BOUNDARIES=0` (15 packages), `EXPORTS=0` (617 files across 12 packages), `DOCS=0` (340 markdown files, 372 internal links)              |
| Live browser E2E walkthrough / multi-viewport screenshots      | `BLOCKED` | Not executed in this CLI-only session                                                                                                    |

## Next Phase

All **11/11 Core Concepts** articles are now standalone, source-verified, and tested. Ready for **Phase 03 — Architecture** (`03.01 System overview`, `03.02 Architecture diagram` — no custom SVG diagram without explicit approval, and `03.03 Synchronization engine`).
