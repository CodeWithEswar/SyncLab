# ADR-0103: Structured Output Envelope, Stdout/Stderr Separation & Exit Codes

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 32 — Developer CLI

## Context

CI/CD pipelines break when startup banners, ANSI escapes, or diagnostics pollute JSON stdout, or when `BigInt` throws inside `JSON.stringify`.

## Decision

1. `--format json` and `--format ndjson` emit versioned `CliOutputEnvelope` (`schemaVersion: 1`) strictly to `stdout`; all warnings/errors emit to `stderr` (`CLI-005`, `CLI-006`).
2. `safeJsonStringify()` converts `bigint` values to decimal strings.
3. Documented `EXIT_CODES` (`0` ok, `1` failure, `2` invalid args/config, `3` auth required, `10` inconclusive, `11` resource limit, `130` SIGINT) represent distinct outcomes (`CLI-007`).

## Consequences

- Predictable machine-readable automation and honest exit codes for inconclusive checks.
