# ADR-0080: Immutable Declarative Collection Schemas & Offline Compatibility

- **Status:** Accepted (Phase 25)
- **Date:** 2026-12-28

## Context

SyncLab clients can remain offline when collection schemas evolve. Mutable schemas or arbitrary script validators risk corrupting queued operations, breaking operation fingerprints, and introducing script-injection vulnerabilities.

## Decision

1. Use a single declarative `CollectionSchemaV1` contract shared across UI, SQLite, and Fastify with zero executable scripts and zero ReDoS regexes (`DATA-003`, `DATA-004`).
2. Published schema versions are strictly immutable (`DATA-005`).
3. Unknown schema versions fail explicitly rather than falling back silently (`DATA-007`).
4. `analyzeSchemaCompatibility` classifies changes explicitly and blocks silent CRDT type reinterpretation; `planSchemaMigration` preserves pending operations and historical fingerprints (`DATA-006`, `DATA-029`).

## Consequences

Offline devices safely retain queued old-version operations until explicit reconciliation or linked transformation.
