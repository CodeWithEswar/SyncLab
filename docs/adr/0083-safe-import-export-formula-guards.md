# ADR-0083: Safe CSV/JSON Import-Export & Formula-Injection Guards

- **Status:** Accepted (Phase 25)
- **Date:** 2026-12-28

## Context

Naive CSV splitting breaks quoted/multiline cells, raw JSON imports risk prototype pollution and forged server metadata, and unescaped spreadsheet exports expose users to CSV formula injection (`=CMD|...`).

## Decision

1. Parse CSV via an RFC 4180 state machine with byte/row quotas and forbidden-key header checks (`DATA-022`).
2. Validate JSON imports against format version `1`, quotas, and prototype-pollution guards (`__proto__`, `constructor`, `prototype`), stripping server-controlled keys (`serverRevision`, `receiptId`, `auditEvents`).
3. Neutralize exported CSV cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` using a leading single quote (`DATA-023`).

## Consequences

Imports fail safely before touching mutation pipelines, and exported CSVs remain safe to open in spreadsheet tools.
