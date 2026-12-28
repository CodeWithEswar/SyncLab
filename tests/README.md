# Cross-Workspace Test Conventions

This directory reserves conventions for future cross-package test suites. **None of the suites below are implemented in Phase 01.**

| Planned Directory    | Purpose                                                                      | Planned Tooling       | Status          |
| :------------------- | :--------------------------------------------------------------------------- | :-------------------- | :-------------- |
| `tests/integration/` | Multi-package SQLite, PostgreSQL/RLS, and sync adapter integration tests     | Vitest                | Not implemented |
| `tests/property/`    | Property-based invariant tests (idempotency, convergence, CRDT laws, clocks) | `fast-check` + Vitest | Not implemented |
| `tests/chaos/`       | Fault injection (drops, delays, lost acks, duplicates, restarts)             | Simulation engine     | Not implemented |
| `tests/e2e/`         | End-to-end offline-first browser journeys                                    | Playwright            | Not implemented |
| `tests/load/`        | Throughput and bounded concurrency benchmarks                                | k6                    | Not implemented |

## Current Tests (Phase 01)

Executable Phase 01 tests live colocated with their workspaces:

- `packages/config/src/env.test.ts` — shared Zod environment validation helper
- `apps/api/src/__tests__/app.test.ts` — Fastify injection tests (`/health`, `/ready`, shutdown, errors, request IDs, CORS, security headers, body limits)
- `apps/api/src/__tests__/env.test.ts` — API environment validation
- `apps/web/src/__tests__/app.test.tsx` — React smoke render, ErrorBoundary recovery, frontend env validation
