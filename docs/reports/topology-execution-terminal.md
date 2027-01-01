# Topology Execution Terminal Report

## Overview

Extended **Topology Studio** (`apps/web/src/features/playground/`) with an integrated, VS Code-style **Execution Console** docked cleanly beneath the React Flow canvas while preserving all projection guarantees (`TOP-001`, `TOP-006`, `TOP-028`).

## Stage A — Discovery & Security Boundaries

- **CLI status:** `packages/cli/src` does **not** exist in this repository. Console commands are therefore explicitly labeled **`Restricted app console · no OS shell`** (never advertised as an installed npm CLI binary).
- **Security boundary:** Only allowlisted SyncLab operations in `TOPOLOGY_OPERATIONS` can execute. Arbitrary Bash, PowerShell, SQL, `eval`, filesystem, or external URL execution is rejected by `parseTopologyCommand`.
- **Real connected engines:**
  - `VirtualDeviceRuntimeManager` (`start`, `pause`, `stop`, `isolateTransport`, `enableTransport`)
  - `LocalMutationEngine` + `MemoryMutationStore` + `PersistentQueueEngine` + `MemoryQueueStore`
  - `PushSyncEngine` through `device.transportGate` + `pullInventory`
  - `compareInventory` (Web Crypto SHA-256 `buildMerkleTree` + `compareMerkleTrees`)
  - `runBenchmarkSuite` (`standard-sqlite-1k` `Browser store`)
  - `fetchPublicStatusSnapshot` (live `/status/monitoring` probe)

## Stage C — Summary of Changes

- **New [`topology-console.ts`](../../apps/web/src/features/playground/topology-console.ts):** Single typed, allowlisted operation registry (`13` operations), command parser (`parseTopologyCommand`), target filtering (`getOperationsForTarget`), and `executeTopologyOperation` invoking real SyncLab engines and emitting structured `ConsoleEvent` / `ConsoleRequestRecord` entries.
- **New [`ExecutionTerminalPanel.tsx`](../../apps/web/src/features/playground/ExecutionTerminalPanel.tsx):**
  - Unified compact execution toolbar (**Target `Select`**, **Operation `Select`**, primary **`Execute`** button, `Auto-scroll`, `Copy`, `Clear`, `Expand/Restore`, `Collapse/Open` icon buttons with tooltips).
  - **5 unified tabs:** **Terminal** (JetBrains Mono stream + interactive `$` command input with autocomplete chips, `Tab` completion, `↑`/`↓` history, `Esc` dismiss), **Live Traffic Console** (real `BoundedTrafficEventBuffer`), **Requests** (sanitized lab push & public health probe table), **Problems** (warnings/errors filter), and **Accessible Node List**.
- **Updated [`NetworkPlaygroundPage.tsx`](../../apps/web/src/features/playground/NetworkPlaygroundPage.tsx):** Mounted `ExecutionTerminalPanel`, synced terminal target automatically when selecting canvas nodes, and preserved the smooth slide-over inspector and `Sheet` on mobile.
- **New [`topology-console.test.ts`](../../apps/web/src/__tests__/topology-console.test.ts):** Verifies allowlisted commands, rejection of arbitrary shell/SQL/eval, and target filtering.

## Stage D — Verification Gates

| Check                                           | Status | Details                                                              |
| :---------------------------------------------- | :----- | :------------------------------------------------------------------- |
| Prettier (`prettier --check`)                   | PASS   | Formatted cleanly                                                    |
| TypeScript (`@synclab/web` `typecheck`)         | PASS   | `tsc -p tsconfig.json --noEmit` exited `0`                           |
| ESLint (`src/features/playground`, tests)       | PASS   | `0` errors, `0` warnings                                             |
| Docs check (`pnpm check:docs`)                  | PASS   | `340` markdown files, `372` internal links, `0` errors               |
| Registry tests (`topology-console.test.ts`)     | PASS   | `3/3` passed (`18ms`)                                                |
| Studio & `axe-core` (`network-playground.test`) | PASS   | `1/1` passed (`7850ms`), `axe-core` `0` violations                   |
| Production build (`@synclab/web` `build`)       | PASS   | Built in `1m 18s` (`NetworkPlaygroundPage-C0v6NWL9.js` `299.83 kB`)  |
