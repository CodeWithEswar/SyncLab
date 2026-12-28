# `@synclab/cli`

> **Distributed systems. From your terminal.**

Developer CLI (`synclab`, v`0.1.0-alpha.1`, `private: true` — **not yet published to npm**).

## Commands

- `synclab doctor [--format json]` — Read-only environment, runtime, SDK, and config diagnostics.
- `synclab init <name> [--template node|browser|minimal] [--dry-run]` — Safe project scaffolding using actual `@synclab/sdk` contracts.
- `synclab config validate|show [--config path]` — Strict Zod validation and secret-redacted config inspection.
- `synclab benchmark run <id> [--operations N] [--devices D] [--seed S] [--format json]` — Real local microbenchmark execution via `@synclab/core`.
- `synclab verify convergence [--format json]` — Honest convergence verification (returns `inconclusive`, exit `10`, when no live replicas are attached).
- `synclab device list` / `synclab sync status` / `synclab auth status` — Honest local-only runtime status.
- `synclab completion <bash|zsh|fish|powershell>` — Static shell completion scripts from the typed command registry.

## Machine-Readable Output

Use `--format json` or `--format ndjson`: result data writes strictly to `stdout`, diagnostics to `stderr`, and BigInt values serialize as decimal strings.
