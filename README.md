# SyncLab

**Break the network. Trust the data.**

SyncLab is an offline-first synchronization engine, distributed systems simulation platform, chaos engineering laboratory, developer SDK, React integration library, and CLI toolkit.

> **Current Status — Phases 01–40R3 implemented locally (`v0.1.0-alpha.1` prerelease — NOT publicly deployed, NOT published to npm):** All 40 roadmap phases plus Shell/Auth/Scrollbar/Landing refinements (`/` public landing, `/overview` workspace shell, `/recruiter`) are implemented locally across a 16-project pnpm monorepo, including offline SQLite WAL persistence, `sync/v1` protocol, push/pull sync, idempotency, retries, crash recovery, logical clocks, conflict detection/resolution, CRDTs, convergence verification, virtual devices, React Flow playground, network fault injection, chaos studio, domain engines, inspectors, time machine, observability, benchmarks, `@synclab/sdk`, `@synclab/cli`, `@synclab/react`, `/examples`, `/docs`, `/security`, `/performance`, `/quality`, `/release`, and the interactive `/recruiter` tour. All 16 Supabase PostgreSQL migrations (`57/57` public tables with RLS) are applied live. Remaining external launch blockers (Docker daemon build, Playwright E2E, OAuth prod origins, license choice, npm publishing, hosting deploy, and remote CI) are tracked honestly in [`docs/release/release-readiness.md`](./docs/release/release-readiness.md).

## Prerequisites

- **Node.js:** `>=22.0.0 <25.0.0` (verified locally on `v24.18.0`)
- **pnpm:** `>=10.0.0` (pinned via `packageManager` to `pnpm@12.23.0`)
- **Git:** 2.x+

## Monorepo Layout (16 Workspace Projects)

```text
synclab/
├── apps/
│   ├── api/                 # Fastify 5 TypeScript API
│   ├── cli/                 # @synclab/cli (synclab binary, v0.1.0-alpha.1, private)
│   └── web/                 # React 19 + Vite 6 studios, /examples, and /docs portal
├── packages/
│   ├── algorithms/          # Clocks, CRDTs, diff, Merkle, scheduling, statistics
│   ├── config/              # Shared strict TS, ESLint, Prettier, Zod env helpers
│   ├── core/                # Sync, queues, chaos, domains, replay, observability, benchmarks
│   ├── database-types/      # Generated/shared PostgreSQL types
│   ├── permissions/         # RBAC & multi-tenant authorization evaluator
│   ├── postgres-adapter/    # Server-only pg adapter & push/pull processors
│   ├── protocol/            # Versioned sync/v1 wire contracts & canonical JSON
│   ├── react/               # @synclab/react (headless React 19 hooks, private)
│   ├── sdk/                 # @synclab/sdk (framework-independent client, private)
│   ├── sqlite-adapter/      # Browser SQLite WASM/OPFS & Node SQLite adapters
│   ├── storage-contracts/   # Shared storage interfaces & limits
│   └── ui/                  # Graphite design system & accessible primitives
├── docs/                    # ADRs, architecture, case studies, phase reports, security
├── scripts/                 # Boundary, hygiene, and documentation validators
└── supabase/                # Versioned PostgreSQL migrations & SQL tests
```

## Common Commands

```bash
pnpm dev              # Start web and API dev servers via Turborepo
pnpm build            # Build all workspace packages and apps
pnpm lint             # Lint all workspaces with ESLint
pnpm typecheck        # Run strict TypeScript checks across workspaces
pnpm format:check     # Verify Prettier formatting
pnpm check:boundaries # Enforce package boundaries and scan for hardcoded secrets
pnpm check:docs       # Validate required docs files and internal markdown links
pnpm check:security   # Static sink, SQL RLS/search_path, and dist secret scanner
pnpm check:perf       # Verify Vite production bundle size budgets
pnpm check:gates      # Run boundaries + docs + security + perf sequentially
pnpm release:manifest # Print secret-free JSON release manifest with SHA-256 digests
pnpm test             # Run Vitest suites (use --workspace-concurrency=1 on Windows)
```

## Developer Documentation & Governance

- [Recruiter Tour (`apps/web` route `/recruiter`)](./docs/release/final-system-audit.md) · [Release Readiness](./docs/release/release-readiness.md) · [Known Limitations](./docs/release/known-limitations.md)
- [Resume Content](./docs/portfolio/resume-content.md) · [Interview Guide](./docs/portfolio/interview-guide.md) · [Post-Phase-40 Roadmap](./docs/release/maintenance-roadmap.md)
- [Interactive Docs Portal (`apps/web` route `/docs`)](./docs/architecture/documentation-architecture.md)
- [Contributing Guide](./CONTRIBUTING.md) · [Security Policy](./SECURITY.md) · [Changelog](./CHANGELOG.md) · [Code of Conduct](./CODE_OF_CONDUCT.md)
- [Permanent Governance (`AGENTS.md`)](./AGENTS.md) · [`synclab-engineering` Skill](./.agents/skills/synclab-engineering/SKILL.md)
- [Threat Model](./docs/security/threat-model.md) · [Architecture Decision Records](./docs/adr/)

## License

No license file has been selected yet by the repository owner. All rights remain reserved until an explicit license is approved and committed.
