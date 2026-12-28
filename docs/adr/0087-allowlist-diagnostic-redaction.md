# ADR-0087: Allowlist-First Diagnostic Redaction

- **Status:** Accepted (Phase 27)
- **Date:** 2026-12-28

## Context

Denylist-only header/payload scrubbing routinely leaks new auth headers (`x-api-key`, `proxy-authorization`, custom tokens) into developer inspection panels and diagnostic exports.

## Decision

`redactDiagnosticHeaders()` uses an explicit allowlist of non-sensitive HTTP diagnostic headers (`content-type`, `content-length`, `x-request-id`, `x-correlation-id`, `x-sync-protocol`, `retry-after`, `cache-control`); everything else becomes `[REDACTED]`. `redactDiagnosticPayload()` recursively scrubs keys matching credential/PII patterns (`authorization`, `cookie`, `token`, `secret`, `password`, `service_role`, `api_key`, `credential`, `ssn`, `email`) with bounded recursion depth (`OPS-017`, `OPS-018`).

## Consequences

Secrets cannot leak through diagnostic API responses, request viewers, or exports.
