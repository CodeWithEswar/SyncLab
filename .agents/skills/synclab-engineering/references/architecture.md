# Architecture & Technology Standards

## Approved Technology Stack

Use these technologies unless an Architecture Decision Record (ADR) authorizes a change. Verify compatibility and stable versions before installing; do not install future-phase dependencies early or add competing libraries without justification.

| Layer | Approved Choice |
| :--- | :--- |
| Language | TypeScript (strict compiler settings) |
| Frontend | React, Vite, Tailwind CSS, shadcn/ui, Hugeicons, Framer Motion |
| Visualization & Editors | React Flow, Recharts, Monaco Editor |
| Client / Server State | Zustand, TanStack Query |
| Validation | Zod |
| Backend | Node.js LTS, Fastify |
| Authoritative Storage & Realtime | Supabase PostgreSQL, Supabase Auth, Supabase Realtime |
| Local Storage | SQLite WASM with OPFS (browser), `better-sqlite3` (Node.js) |
| ORM | Drizzle ORM |
| Monorepo & Build | pnpm workspaces, Turborepo |
| Testing | Vitest, fast-check, Playwright, k6 |
| Observability | OpenTelemetry |
| Docs | Fumadocs |
| Delivery | Docker (where justified), GitHub Actions |

## Core Architectural Rules

1. **Separation of concerns & explicit package boundaries.** Separate transport, storage, protocol, scheduling, conflict resolution, and UI presentation.
2. **Framework-independent core.** `protocol`, `algorithms`, and `core` must not depend on React, Fastify, or Supabase-specific SDKs. Use dependency inversion via typed adapter contracts.
3. **No circular dependencies or deep imports.** Import only through explicit public package exports (`package.json` `exports`).
4. **Composition over inheritance.** Avoid premature abstractions, unnecessary microservices, and duplicate implementations of the same responsibility.
5. **Change control.** Author an ADR for consequential decisions. Preserve backward compatibility for released public interfaces, and document breaking changes and migration steps.
6. **No speculative infrastructure.** Do not scaffold empty future packages or fake services merely to mirror the target directory tree.

## Target Monorepo Package Rules

- `packages/protocol`, `packages/algorithms`: framework-independent, pure TypeScript where possible.
- `packages/core`: depends only on protocol/algorithm interfaces and typed adapter contracts.
- `packages/sqlite-adapter`, `packages/postgres-adapter`, `packages/supabase-adapter`: implement core storage/transport contracts.
- `packages/conflict-engine`, `packages/network-engine`, `packages/simulation-engine`, `packages/recovery-engine`: isolated domain engines; simulation must never mutate production infrastructure.
- `packages/ui`: shared visual components; must not import database drivers or server-only modules.
- `apps/web`: browser runtime; must never import server-only modules or service-role secrets.
- `apps/api`: Node.js runtime; owns server transport, authentication validation, and authorization.
- `packages/sdk`: composes approved public interfaces only.
- `packages/config`: shared TypeScript, ESLint, Prettier, and environment conventions separated by runtime (base, browser, Node.js, library).
