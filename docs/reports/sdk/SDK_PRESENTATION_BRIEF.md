# SyncLab SDK — Presentation Brief (20 Slides, 15–20 Min)

Structured for technical reviewers, engineering leads, and academic evaluators. Every number and claim links directly to verified repository evidence.

| Slide | Title | Time | Core Message & Visual | Speaker Notes |
| :-: | :--- | :---: | :--- | :--- |
| 1 | **SyncLab SDK (`@synclab/sdk`)** | 0:30 | *Offline by design. Consistent by engineering.* Version `0.1.0-alpha.1` (private prerelease). | Frame clearly: engineering consolidation of a private prerelease SDK — not a public npm launch. |
| 2 | **Why Offline-First Fails in Practice** | 1:00 | Lost ACKs create duplicate writes; silent memory fallbacks lose data; account switches bleed cached rows. | Contrast naive REST + `localStorage` with SyncLab's invariants. |
| 3 | **Architecture at a Glance** | 1:00 | Mermaid DAG from `SDK_ENGINEERING_REPORT.md` (§2): `@synclab/sdk` composing `core`, `sqlite-adapter`, `protocol`, `algorithms`. | Highlight zero React/Fastify/Supabase/`node:*` imports in the root entry point. |
| 4 | **5 Modular Entry Points** | 0:45 | `.` (core), `/testing` (non-durable), `/sqlite` (generic SQLite), `/node` (Node 24 file), `/crdt` (6 CRDT types). | Show tree-shaking & runtime isolation (`sideEffects: false`). |
| 5 | **Strict TypeScript Contracts** | 0:45 | `defineCollection()` with Zod schema inference, UUID scopes, `SDK_ERROR_CODES` (18 structured codes). | Mention `generate.mjs` prevents docs/metadata drift from `package.json` and `client.ts`. |
| 6 | **13-State Client Lifecycle FSM** | 1:00 | State diagram (`created` → `initializing` → `ready` → `running` / `paused` / `stopped` → `disposing` → `disposed`). | Emphasize joined `initialize()`, idempotent `dispose()`, and auth-switch auto-disposal. |
| 7 | **Atomic Local Commit & Outbox** | 1:00 | Zod validate → canonical JSON + SHA-256 fingerprint → atomic record + outbox tx (`applyAtomicMutation`). | Highlight `<= 65,536` byte payload cap and `10,000` ops / `16 MiB` active outbox limit. |
| 8 | **Incremental SQLite Capacity Trigger** | 1:00 | Show `74 ops/s` → `697 ops/s` quieter baseline (`257 ops/s` under concurrent audit load) via `TEMP` triggers. | Explain `PRAGMA main.data_version` rollback safety in `replica.ts`. |
| 9 | **At-Least-Once Push & `outcome_unknown`** | 1:00 | Why SyncLab never claims "exactly-once delivery": lost push ACK stays `outcome_unknown` with immutable `operationId`. | Reference `dispatch.ts` refusing blind replay on non-`/pull` network failures. |
| 10 | **Resilience: Backoff, Jitter & Circuit Breaker** | 0:45 | `full` jitter, strict `Retry-After` parsing (`"-5"` bug blocked), `CircuitBreaker` (`5` failures / `30s` / `1` probe). | Emphasize auth `401/403` never trip the circuit. |
| 11 | **Pull, Numeric Cursors & Snapshot Recovery** | 1:00 | Mention P1 fix (`ORDER BY` numeric sequence so `10` > `9`) + `SnapshotBootstrapEngine` (`10,000` rows, HTTP `409` on concurrent write). | Honest tradeoff: busy projects wait for quiet window. |
| 12 | **Realtime Wakeup Coalescing** | 0:45 | `10,000` wakeups → `1` pull (`RealtimeWakeupCoalescer`, `150 ms` debounce). | Security rule: wakeups are untrusted hints, never receipts. |
| 13 | **Plugin Host & Graph Algorithms** | 0:45 | Iterative 3-color DFS cycle detection (`O(V+E)`) + Kahn topological sort (`O((V+E) log V)`) + reverse rollback. | Note trust model: API boundary, NOT JS sandbox. |
| 14 | **CRDT Entry Point (`/crdt`)** | 0:45 | 6 types (`G/PN-Counter`, `G/OR-Set`, `LWW-Register`, `CRDT-Map`); OR-Set dot-context add-wins. | Be explicit: algorithm re-export only; persistent SQLite sync is `manual`-only. |
| 15 | **React SDK & CLI (`apps/cli`)** | 0:45 | `SyncProvider` (`useSyncExternalStore`, StrictMode safe) + 11 hooks; CLI `doctor`/`init`/`benchmark`/`sync run`. | Highlight stdout/stderr separation and `BigInt`-safe JSON. |
| 16 | **Security & Multi-Tenant Isolation** | 1:00 | `TM-229`–`TM-236`, HTTPS-only (or loopback), `redirect: 'error'`, `SdkError` redaction, live `69/69` public tables with RLS. | Point out local DBs are currently unencrypted. |
| 17 | **Benchmarks & Honest Caveats** | 1:00 | Side-by-side table from `SDK_BENCHMARK_REPORT.md` (fresh concurrent vs quieter baseline + local PG 1,000-row run). | Warn against extrapolating laptop timings to internet SLAs. |
| 18 | **Verification & Consumer Proof** | 1:00 | `19/19` SDK, `5/5` React, `6/6` CLI, `1/1` web Explorer, 9-tarball packed install, `check:exports`/`boundaries`/`security`/`docs`. | Call out `0` TODO/FIXME/`as any`/`.skip` across SDK/React/CLI/sqlite-adapter. |
| 19 | **Live Demo (or Fallback)** | 1:30 | Run `SDK_DEMO_SCRIPT.md` (`/sdk` Explorer lifecycle + CLI `doctor`/`init` + `verify-sdk-consumer.mjs`). | Label clearly when demo uses non-durable memory + mock transport. |
| 20 | **Readiness Verdict & Next Steps** | 0:45 | **Private integration: READY (`12/12`). Public rollout: BLOCKED** (encryption, soak, mobile, OAuth, CI automation, formatting). | Invite technical Q&A using `SDK_TECHNICAL_QA.md`. |
