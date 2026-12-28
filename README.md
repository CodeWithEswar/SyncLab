# SyncLab

**Break the network. Trust the data.**

SyncLab is an offline-first synchronization engine, distributed systems simulation platform, chaos engineering laboratory, and developer SDK.

> **Current Status — Phase 01 (Monorepo & Engineering Foundation):** Only the monorepo foundation, shared configuration package, baseline web app, baseline Fastify API, CI workflow, governance skill, ADRs, and initial threat model are implemented. The synchronization engine, SQLite/Supabase adapters, authentication, conflict resolution, CRDTs, and simulation studios are **not implemented yet**.

## Prerequisites

- **Node.js:** `>=22.0.0 <25.0.0` (verified locally on `v24.18.0`)
- **pnpm:** `>=10.0.0` (pinned via `packageManager` to `pnpm@12.23.0`)
- **Git:** 2.x+
- **Docker:** _Not required_ for Phase 01 (native Node.js workflow supported on Windows PowerShell and Unix-like shells)

## Repository Layout (Phase 01)

```text
synclab/
├── .agents/skills/          # Permanent engineering governance & workflow skills
├── .github/workflows/ci.yml # Least-privilege CI quality gate workflow
├── apps/
│   ├── api/                 # Fastify TypeScript API (/health, /ready)
│   └── web/                 # React + Vite + TypeScript baseline entry point
├── packages/
│   └── config/              # Shared strict TS, ESLint, Prettier, Zod env helpers
├── docs/
│   ├── adr/                 # Architecture Decision Records (0001–0008)
│   ├── architecture/        # System context & package dependency diagrams
│   ├── phases/              # Phase completion reports
│   └── security/            # Initial threat model
├── scripts/
│   └── check-boundaries.mjs # Automated package-boundary & secret hygiene check
├── tests/README.md          # Reserved conventions for future test layers
├── AGENTS.md                # Always-on workspace engineering governance rules
├── package.json
├── pnpm-workspace.yaml
└── turbo.json
```

See [docs/architecture/overview.md](./docs/architecture/overview.md) for the full target monorepo roadmap (future apps and packages are introduced only when their implementation phase begins).

## Setup & Environment

1. Install dependencies:
   ```bash
   pnpm install
   ```
2. Optionally copy sanitized environment templates (defaults work locally without Supabase credentials):
   - Windows PowerShell:
     ```powershell
     Copy-Item apps\web\.env.example apps\web\.env.local
     Copy-Item apps\api\.env.example apps\api\.env
     ```
   - macOS / Linux:
     ```bash
     cp apps/web/.env.example apps/web/.env.local
     cp apps/api/.env.example apps/api/.env
     ```

### Default Ports

| Service          | Host        |  Port  | Env Variable       |
| :--------------- | :---------- | :----: | :----------------- |
| Web (`apps/web`) | `127.0.0.1` | `5173` | Vite `server.port` |
| API (`apps/api`) | `127.0.0.1` | `4000` | `PORT` / `HOST`    |

## Common Scripts

```bash
pnpm dev              # Start web and API dev servers via Turborepo
pnpm build            # Build all workspace packages and apps
pnpm lint             # Lint all workspaces with ESLint
pnpm lint:fix         # Auto-fix lint issues
pnpm typecheck        # Run strict TypeScript checks across workspaces
pnpm format           # Format repository files with Prettier
pnpm format:check     # Verify formatting
pnpm check:boundaries # Enforce package boundaries and scan for hardcoded secrets
pnpm test             # Run Vitest suites across workspaces
pnpm test:coverage    # Run Vitest with coverage
pnpm check            # Run format:check, lint, typecheck, boundaries, test, and build
```

## Troubleshooting

- **Missing Docker:** Docker is optional in Phase 01; run native Node.js/pnpm commands directly.
- **Port conflict (`5173` or `4000`):** Update `PORT` in `apps/api/.env` (and matching `VITE_API_BASE_URL` in `apps/web/.env.local`) or stop the conflicting process.
- **Invalid environment error on startup:** Verify `.env` / `.env.local` values match the sanitized `.env.example` templates. Raw secret values are intentionally omitted from error messages.
- **pnpm install script restrictions:** pnpm blocks untrusted lifecycle scripts by default. Do not blindly approve unknown postinstall scripts.

## Governance

All work in this repository is governed by [`AGENTS.md`](./AGENTS.md) and the reusable [`synclab-engineering`](./.agents/skills/synclab-engineering/SKILL.md) skill.
