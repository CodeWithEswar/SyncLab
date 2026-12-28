# ADR-0102: Zero-Dependency Argument Parsing & Callable CLI Architecture

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 32 — Developer CLI

## Context

Installing heavy CLI frameworks increases startup latency and supply-chain surface. Executing commands on module import breaks unit testing and programmatic reuse.

## Decision

1. `apps/cli` (`@synclab/cli`, `synclab`) uses Node.js built-in `node:util` `parseArgs`, `node:fs`, and `node:path` alongside existing workspace packages (`@synclab/sdk`, `@synclab/core`, `zod`).
2. `runCli(argv, options)` is pure and callable with injected `stdout`/`stderr` writers; only `src/bin/synclab.ts` binds `process.argv` and `SIGINT` (`CLI-024`).

## Consequences

- Minimal supply-chain footprint, offline-installable, fast startup, and clean process-level + unit testing.
