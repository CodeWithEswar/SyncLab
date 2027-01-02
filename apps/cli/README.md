# `@synclab/cli`

> **Distributed systems. From your terminal.**

Developer CLI (`synclab`, v`0.1.0-alpha.1`, `private: true` — **not yet published to npm**).

## Commands

- `synclab doctor [--format json]` — Read-only environment, runtime, SDK, and config diagnostics.
- `synclab init <name> [--template node|browser|minimal] [--dry-run]` — Safe project scaffolding using actual `@synclab/sdk` contracts.
- `synclab config validate|show [--config path]` — Strict Zod validation and secret-redacted config inspection.
- `synclab benchmark run <id> [--operations N] [--devices D] [--seed S] [--format json]` — Real local microbenchmark execution via `@synclab/core`.
- `synclab verify convergence [--format json]` — Honest convergence verification (returns `inconclusive`, exit `10`, when no live replicas are attached).
- `synclab device list` reports CLI-owned devices.
- `synclab auth status` verifies a session through the API profile endpoint when configured. The API may initialize the profile.
- `synclab sync status` verifies the session and opens or initializes the local SQLite file.
- `synclab sync run` pushes one batch and pulls bounded pages for the tasks v1 sample. Review the returned counts and checkpoint before running another cycle. An unknown outcome exits with code 10.
- `synclab completion <bash|zsh|fish|powershell>` — Static shell completion scripts from the typed command registry.

## Running the sample

Use Node 24. Inside a private workspace with the SDK dependency graph linked, `pnpm start` in a generated project runs a temporary memory smoke test. It never connects to a project.

For the three connected commands, supply a trusted HTTPS origin in `SYNCLAB_API_URL` and a short-lived user token through a secure process environment in `SYNCLAB_ACCESS_TOKEN`. Only local loopback tests may use HTTP. Never put a token in flags, shell history or a file. The project config cannot override the origin. The CLI has no refresh or login flow.

For SDK sync, set UUIDs in `SYNCLAB_WORKSPACE_ID`, `SYNCLAB_PROJECT_ID`, `SYNCLAB_DEVICE_ID` and `SYNCLAB_TASKS_ID`. Set `SYNCLAB_REPLICA_DIR` to an absolute private directory. Use a registered active device, one writer, and a dedicated project containing only the tasks collection at schema version 1 with UUID id, nonempty title and boolean completed. Sync run can change authoritative data. Use the TypeScript SDK for custom schemas. The CLI returns counts without record payloads.

## Machine-Readable Output

Use `--format json` or `--format ndjson`: result data writes strictly to `stdout`, diagnostics to `stderr`, and BigInt values serialize as decimal strings.
