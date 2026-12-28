# SyncLab Architecture Overview

> Describes both the **implemented Phase 01 baseline** and the **planned target architecture**. Planned components are explicitly marked and do not exist yet.

## 1. System Context Diagram (Target Architecture)

```mermaid
flowchart LR
    User["Developer / User Browser"]
    Web["apps/web (React + Vite)"]
    LocalDB["Local SQLite WASM / OPFS (Planned)"]
    API["apps/api (Fastify)"]
    Auth["Supabase Auth (Planned)"]
    PG["Supabase PostgreSQL + RLS (Planned)"]
    RT["Supabase Realtime (Planned)"]

    User --> Web
    Web -.->|"Future: OPFS worker"| LocalDB
    Web -->|"HTTP/JSON (validated origins)"| API
    Web -.->|"Future: session JWT"| Auth
    Web -.->|"Future: wake-up events only"| RT
    API -.->|"Future: verify JWT & authorized writes"| Auth
    API -.->|"Future: transactional sync & change log"| PG
    PG -.->|"Future: change notifications"| RT
```

## 2. Package Dependency Diagram

```mermaid
flowchart TD
    Web["apps/web (Implemented)"]
    API["apps/api (Implemented)"]
    Config["packages/config (Implemented)"]
    Protocol["packages/protocol (Planned)"]
    Algorithms["packages/algorithms (Planned)"]
    Core["packages/core (Planned)"]
    Conflict["packages/conflict-engine (Planned)"]
    Network["packages/network-engine (Planned)"]
    Sim["packages/simulation-engine (Planned)"]
    Recovery["packages/recovery-engine (Planned)"]
    SQLite["packages/sqlite-adapter (Planned)"]
    Postgres["packages/postgres-adapter (Planned)"]
    Supabase["packages/supabase-adapter (Planned)"]
    UI["packages/ui (Implemented)"]
    SDK["packages/sdk (Planned)"]

    Web --> Config
    API --> Config
    Web --> UI
    Web -.-> SDK
    API -.-> Core
    API -.-> Postgres
    API -.-> Supabase
    SDK -.-> Core
    SDK -.-> Protocol
    Core -.-> Protocol
    Core -.-> Algorithms
    Conflict -.-> Protocol
    Network -.-> Protocol
    Recovery -.-> Core
    Sim -.-> Core
    Sim -.-> Network
    SQLite -.-> Core
    Postgres -.-> Core
    Supabase -.-> Core
```

Solid arrows represent implemented Phase 01–02 dependencies. Dashed arrows represent planned future dependencies.

## 3. Monorepo Package Inventory

| Workspace / Planned Path     | Status                     | Responsibility                                                                                             |
| :--------------------------- | :------------------------- | :--------------------------------------------------------------------------------------------------------- |
| `packages/config`            | **Implemented (Phase 01)** | Strict TS configs (base/browser/node/library), ESLint factory, Prettier preset, Zod env validation helpers |
| `apps/web`                   | **Implemented (Phase 01)** | Minimal React + Vite entry point, ErrorBoundary, validated `VITE_*` config                                 |
| `apps/api`                   | **Implemented (Phase 01)** | Fastify server factory, structured logging, correlation IDs, CORS, security headers, `/health`, `/ready`   |
| `apps/docs`                  | Planned                    | Documentation site (Fumadocs)                                                                              |
| `apps/cli`                   | Planned                    | Developer CLI for inspection and local workflows                                                           |
| `packages/protocol`          | Planned                    | Pure wire schemas, operation envelopes, checkpoint contracts                                               |
| `packages/algorithms`        | Planned                    | Pure clocks, priority queues, backoff/jitter, merge/CRDT primitives, PRNG                                  |
| `packages/core`              | Planned                    | Framework-independent sync engine & typed storage/transport contracts                                      |
| `packages/conflict-engine`   | Planned                    | Conflict detection, policies, deterministic resolution, history                                            |
| `packages/network-engine`    | Planned                    | Fault injection, latency/jitter/partition simulation models                                                |
| `packages/simulation-engine` | Planned                    | Deterministic virtual-clock experiment runner                                                              |
| `packages/recovery-engine`   | Planned                    | Crash/interruption recovery and full-resync fallback                                                       |
| `packages/sqlite-adapter`    | Planned                    | SQLite WASM/OPFS (browser) and `better-sqlite3` (Node.js) adapters                                         |
| `packages/postgres-adapter`  | Planned                    | Drizzle/PostgreSQL transactional persistence adapter                                                       |
| `packages/supabase-adapter`  | Planned                    | Supabase Auth and Realtime notification adapter                                                            |
| `packages/telemetry`         | Planned                    | OpenTelemetry instrumentation helpers                                                                      |
| `packages/sdk`               | Planned                    | Public developer SDK composing approved contracts                                                          |
| `packages/ui`                | **Implemented (Phase 02)** | Shared Graphite design tokens, brand SVG assets, motion, icons, providers, accessible UI primitives        |

## 4. Enforced Dependency & Boundary Rules

1. `protocol`, `algorithms`, and `core` must never depend on React, Fastify, Supabase SDKs, or `better-sqlite3`.
2. Storage and transport adapters implement core contracts (dependency inversion).
3. `apps/web` and `packages/ui` must never import Node.js built-ins (`node:*`), `fastify`, `@fastify/*`, `better-sqlite3`, or `@synclab/api`.
4. All cross-package imports must use public `package.json` `exports` — never deep internal `src/` or `dist/` paths.
5. No circular workspace dependencies are allowed.
6. Simulation engines must never mutate production infrastructure.

Rules 1, 3, 4, and 5 are actively enforced by `scripts/check-boundaries.mjs` and ESLint `no-restricted-imports`.
