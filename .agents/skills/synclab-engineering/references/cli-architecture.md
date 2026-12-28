# Developer CLI & Terminal Automation Reference (`CLI-001`–`CLI-030`)

> Permanent governance for `@synclab/cli` (`synclab`): typed command registry, SDK-first orchestration, non-interactive CI execution, stdout/stderr separation, stable exit codes, credential protection, terminal escape sanitization, scaffolding safety, and packaging readiness.

## Mandatory Rules

| Rule | Requirement |
| :--- | :--- |
| `CLI-001` | Commands must use existing public SDK contracts. |
| `CLI-002` | Commands must never bypass server authorization. |
| `CLI-003` | Every command must validate arguments and configuration. |
| `CLI-004` | Interactive prompts must never block non-interactive execution. |
| `CLI-005` | Machine-readable output must remain valid and predictable. |
| `CLI-006` | Diagnostic output must not contaminate JSON stdout. |
| `CLI-007` | Exit codes must represent documented outcomes. |
| `CLI-008` | Credentials must never appear in terminal logs. |
| `CLI-009` | Secrets must not be accepted through insecure command arguments by default. |
| `CLI-010` | Destructive operations require explicit authorization. |
| `CLI-011` | Cancellation must not imply authoritative rollback. |
| `CLI-012` | Unknown operation outcomes must remain recoverable. |
| `CLI-013` | Every process must release owned resources. |
| `CLI-014` | Commands must enforce resource budgets. |
| `CLI-015` | Commands must not target arbitrary external services. |
| `CLI-016` | Project templates must not contain secrets. |
| `CLI-017` | Scaffolding must not overwrite existing files silently. |
| `CLI-018` | Configuration must be versioned and validated. |
| `CLI-019` | Terminal output must support non-color environments. |
| `CLI-020` | Untrusted text must not inject terminal control sequences. |
| `CLI-021` | Shell commands must not be constructed from untrusted input. |
| `CLI-022` | Authentication must reuse existing approved identity providers. |
| `CLI-023` | Every advertised platform must be tested. |
| `CLI-024` | CLI imports must not start execution automatically. |
| `CLI-025` | Help output must reflect actual command contracts. |
| `CLI-026` | Simulation results must not be represented as real infrastructure measurements. |
| `CLI-027` | Public command contracts require compatibility governance. |
| `CLI-028` | Package artifacts must be tested outside the monorepo. |
| `CLI-029` | Publishing requires explicit authorization. |
| `CLI-030` | No unresolved P0 or P1 findings at phase completion. |

## Core Engineering Decisions

1. **Zero Unnecessary Dependencies:** Built with Node.js built-ins (`node:util` `parseArgs`, `node:fs`, `node:path`) plus existing workspace packages (`@synclab/sdk`, `@synclab/core`, `zod`). Fast startup, minimal supply-chain surface, offline-ready.
2. **Strict Stdout/Stderr & BigInt Safety:** JSON/NDJSON results write strictly to `stdout`; warnings/diagnostics write to `stderr` (`CLI-005`, `CLI-006`). BigInt values serialize as decimal strings.
3. **Read-Only Doctor & Safe Scaffolding:** `synclab doctor` never mutates files, databases, or queues. `synclab init` enforces path-traversal checks, rejects silent overwrites, and supports `--dry-run` (`CLI-016`, `CLI-017`).
4. **Honest Runtime Ownership:** CLI commands never fabricate control over browser-local workers or fake remote auth/PG execution when unconfigured (`CLI-026`).

## Related Documents

- [CLI Architecture](../../../../docs/architecture/cli-architecture.md)
- [CLI Threat Model](../../../../docs/security/cli-threat-model.md)
- [Public SDK Architecture](./sdk-architecture.md)
