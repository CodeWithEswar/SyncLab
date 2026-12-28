# ADR-0099: Framework-Independent `@synclab/sdk` & Capability-Based Adapters

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 31 — Public Sync SDK

## Context

External applications (e.g., Credo, Focus) need a minimal, SSR-safe TypeScript library with zero React, Fastify, Supabase, or Node-only dependencies on import. Silently falling back from durable persistence to memory hides data loss.

## Decision

1. Introduce `packages/sdk` (`@synclab/sdk` v`0.1.0-alpha.1`, `private: true` until authorized release) with intentional exports: `.` (root) and `./testing` (non-durable in-memory test adapter, mock transport, conformance runner).
2. Reuses `@synclab/algorithms` (`DependencyGraph`, `topologicalSort`, `computeRecordFingerprint`), `@synclab/protocol` (`canonicalizeJson`, `sha256Hex`), and `zod`.
3. `createSyncClient()` validates `requiredCapabilities` against `storage.capabilities` and throws `STORAGE_CAPABILITY_MISSING` on mismatch (`SDK-017`, `SDK-018`).

## Consequences

- Zero React or Node globals touched on import; SSR-safe.
- Developers cannot accidentally ship an in-memory fallback as durable production storage.
