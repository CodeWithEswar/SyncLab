# ADR-0029: Operation-Based Versioned Synchronization Protocol (`sync/v1`)

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 08 — Versioned Synchronization Protocol

## Context

Syncing raw database rows between offline devices loses mutation intent, prevents safe retries, and blurs local vs authoritative state.

## Decision

Adopt an explicit, framework-independent, versioned operation-based wire protocol (`@synclab/protocol`, `PROTOCOL_VERSION = 1`) shared identically by browser, API, future SDK, and CLI.

- Every message carries `protocolVersion` and strict runtime Zod validation (`PRO-001`, `PRO-004`).
- `v1` update semantics are explicitly **full replacement** with a non-null `baseRevision` (`create` requires `baseRevision: null`).
- Unknown protocol versions fail safely with `PROTOCOL_VERSION_UNSUPPORTED`.
- Wire protocol versions remain independent of SDK, app, DB migration, and collection schema versions.

## Consequences

- **Positive:** Clear, testable wire contract supporting offline queues, retries, and conflict detection in Phases 09–18.
- **Negative:** Full-replacement updates carry larger payloads than field patches (acceptable within the 64 KiB operation cap).
