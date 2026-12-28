# Contributing to SyncLab

Thank you for your interest in contributing to SyncLab.

## Engineering Governance

All changes must follow [`AGENTS.md`](./AGENTS.md) and the reusable [`synclab-engineering`](./.agents/skills/synclab-engineering/SKILL.md) skill.

## Local Setup

1. Install Node.js `>=22.0.0 <25.0.0` and `pnpm@12.23.0`.
2. Run `pnpm install` (or `pnpm install --offline` when cached).
3. Copy `.env.example` templates if configuring local Supabase Auth/PostgreSQL — never commit `.env` files with real secrets.

## Required Checks Before Opening a Pull Request

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm check:boundaries
pnpm check:docs
pnpm -r --workspace-concurrency=1 test
pnpm -r build
```

## Contribution Guidelines

- Keep core, protocol, algorithms, SDK, and headless React packages free from unintended framework coupling.
- Update documentation, ADRs, and threat models when changing public APIs, schemas, or security boundaries.
- Never fabricate test results, benchmark numbers, or verification evidence.
- Do not commit secrets, generated local databases, or unrelated user changes.
