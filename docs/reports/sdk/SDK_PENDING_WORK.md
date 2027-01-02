# SyncLab SDK — Pending Work & Prioritized Findings Register

This register separates **intentional laboratory/test mocks** from **genuine production gaps**, prioritized P0–P3 under `AGENTS.md` governance rules.

## 1. Confirmed Open Findings (P0–P3)

| ID | Severity | Finding | Source Location | Status / Recommended Action |
| :--- | :---: | :--- | :--- | :--- |
| — | **P0** | None open in `@synclab/sdk`, `@synclab/react`, or `@synclab/cli` for private integration scope. | — | Verified |
| — | **P1** | None open in `@synclab/sdk`, `@synclab/react`, or `@synclab/cli` for private integration scope. | — | Verified |
| `SDK-PEND-01` | **P2** | **Local SQLite database encryption is not wired into the SDK.** `@synclab/sqlite-adapter` provides `payload-crypto.ts` (PBKDF2/AES-GCM helpers), but `createNodeSyncClient` and `createSqliteClient` do not encrypt SQLite files at rest. | [`packages/sdk/src/node.ts`](../../../packages/sdk/src/node.ts), [`packages/sdk/src/sqlite.ts`](../../../packages/sdk/src/sqlite.ts) | Deferred; documented in `Production limits`. Require OS directory permissions until encryption integration lands. |
| `SDK-PEND-02` | **P2** | **Persistent conflict resolution is `manual`-only.** `defineCollection` accepts 5 policy names, but `createSqliteClient` rejects anything other than `'manual'`. CRDT types are re-exported at `@synclab/sdk/crdt` without durable sync integration. | [`packages/sdk/src/sqlite.ts`](../../../packages/sdk/src/sqlite.ts), [`packages/sdk/src/crdt.ts`](../../../packages/sdk/src/crdt.ts) | Deferred; document policy restrictions and integrate CRDT/3-way auto-merge only via ADR + server parity. |
| `SDK-PEND-03` | **P2** | **Snapshot recovery capped at `10,000` rows on a stable boundary.** `SnapshotBootstrapEngine` stages up to `50 × 200` rows and aborts (HTTP `409`) if concurrent writes advance the project boundary. | [`packages/sdk/src/sqlite.ts`](../../../packages/sdk/src/sqlite.ts) | Deferred; projects exceeding `10,000` rows require a separate chunked/consistent-snapshot recovery path. |
| `SDK-PEND-04` | **P2** | **Single writer per replica; no multi-process Node lock.** `createNodeSyncClient` reports `multiInstanceOwnership: false` and `workerIsolation: false`. Browser OPFS worker uses Web Locks `ifAvailable: true`. | [`packages/sdk/src/sqlite.ts`](../../../packages/sdk/src/sqlite.ts) | Deferred; enforce single owner per SQLite directory in deployment docs. |
| `SDK-PEND-05` | **P2** | **Windows WebKit 26 lacks OPFS `createSyncAccessHandle`.** Durable browser SQLite fails with `NotSupportedError`; users must explicitly choose non-durable memory. | [`apps/web/src/features/sdk/lab.worker.ts`](../../../apps/web/src/features/sdk/lab.worker.ts) | External browser backend limitation; keep explicit fallback (never silent downgrade). |
| `SDK-PEND-06` | **P2** | **Static manual readiness snapshot (`evidence.json`).** `/sdk` displays `12/12` from a manually curated JSON file. Version bumps downgrade to `Pending`/`BLOCKED`, but code edits under `0.1.0-alpha.1` do not auto-invalidate it. | [`apps/web/src/features/sdk/evidence.json`](../../../apps/web/src/features/sdk/evidence.json), [`Readiness.tsx`](../../../apps/web/src/features/sdk/Readiness.tsx) | Automate JSON generation from CI artifacts when remote CI is enabled. |
| `SDK-PEND-07` | **P2** | **Unverified production workloads & runtimes.** Physical disk exhaustion, multi-day offline soak, physical mobile devices (iOS/Android), sustained high-volume internet traffic, Google OAuth hosted flow, and Node 22 remain untested. | Readiness gates | Required before public release or production rollout. |
| `SDK-PEND-08` | **P2** | **Cross-runtime Studio inspection & persisted SDK benchmark history missing.** Studios cannot attach to external Node SDK processes or isolated OPFS labs. | Ecosystem integration | Deferred post-alpha. |
| `SDK-PEND-09` | **P2** | **Terminal outbox row retention is operator-owned.** SQLite `getPendingOperations()` includes acknowledged history; unbounded long-lived replicas need a pruning policy. | [`packages/sdk/src/sqlite.ts`](../../../packages/sdk/src/sqlite.ts) | Add documented pruning / retention helper + dry-run mode. |
| `SDK-PEND-10` | **P2** | **Workspace-wide `pnpm format:check` flags 555 unrelated files** (prior run). | Repository root | Separate formatting cleanup PR (do not mix with SDK audit). |
| `SDK-PEND-11` | **P3** | **`makeUuidLike()` non-UUID fallback.** Falls back to `op_<base36>_<rand>` when `globalThis.crypto?.randomUUID` is missing, which fails `uuid.safeParse` in `createSqliteClient`. | [`packages/sdk/src/client.ts`](../../../packages/sdk/src/client.ts) | Replace fallback with fail-fast `CONFIGURATION_INVALID` or RFC 4122 v4 via `crypto.getRandomValues`. |
| `SDK-PEND-12` | **P3** | **React ESLint warning (`react-refresh/only-export-components`) & 2 `act(...)` test warnings.** | [`packages/react/src/provider.tsx`](../../../packages/react/src/provider.tsx), [`react-sdk.test.tsx`](../../../packages/react/tests/react-sdk.test.tsx) | Extract `useSyncContextValue` to separate module; wrap async updates in `act()`. |
| `SDK-PEND-13` | **P3** | **CLI connected sync restricted to `tasks` v1 schema; no interactive login/token refresh.** | [`apps/cli/src/sdk-runner.ts`](../../../apps/cli/src/sdk-runner.ts) | Expand only when external developer workflows require dynamic schemas. |
| `SDK-PEND-14` | **P3** | **5 pre-existing unrelated `tsc` errors in `apps/web`** (Chaos/Network Conditions pages). | `ChaosConfigSheet.tsx`, `ChaosStudioPage.tsx`, `NetworkConditionsStudioPage.tsx` | Out of SDK scope; fix in dedicated web-studio task. |
| `SDK-PEND-15` | **P3** | **React Native / Expo SQLite bridge unsupported.** | `SDK_RUNTIME_COMPATIBILITY_MATRIX` | Future phase; explicitly marked `not_supported`. |

## 2. Intentional Mocks & Laboratory Boundaries (NOT Bugs)

These mocks are valid by design and should **not** be removed:

| Component | Location | Why Intentional |
| :--- | :--- | :--- |
| `createInMemoryStorageAdapter()` | [`packages/sdk/src/testing/index.ts`](../../../packages/sdk/src/testing/index.ts) | Unit/conformance testing and educational `/sdk` playground; explicitly declares `durablePersistence: false`. |
| `createMockTransportAdapter()` | [`packages/sdk/src/testing/index.ts`](../../../packages/sdk/src/testing/index.ts) | Deterministic test transport for offline blackout, conflict injection, and receipt recovery tests. |
| `/sdk` Explorer `localLab()` | [`apps/web/src/features/sdk/lab.ts`](../../../apps/web/src/features/sdk/lab.ts) | Prevents public/demo browser sessions from writing real workspace records. |
| `vi.stubGlobal('fetch', ...)` | [`apps/cli/src/cli.test.ts`](../../../apps/cli/src/cli.test.ts) | Isolates CLI `/v1/me` verification unit tests from network dependencies. |
