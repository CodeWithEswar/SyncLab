# Public Sync SDK & Package Engineering Reference (`SDK-001`–`SDK-030`)

> Permanent governance for `@synclab/sdk`: framework-independent public API contracts, capability-negotiated storage/transport adapters, controlled plugin lifecycle, structured versioned errors, SSR safety, package exports, semantic versioning, and npm publishing readiness.

## Mandatory Rules

| Rule | Requirement |
| :--- | :--- |
| `SDK-001` | Public APIs must remain independent of frontend frameworks. |
| `SDK-002` | Internal modules must not become public accidentally. |
| `SDK-003` | Every public capability requires documented behavior. |
| `SDK-004` | Public contracts must use strict TypeScript. |
| `SDK-005` | Runtime inputs must be validated. |
| `SDK-006` | Storage adapters must preserve transaction guarantees. |
| `SDK-007` | Transport adapters must preserve immutable operation identities. |
| `SDK-008` | Retry attempts must not create new logical mutations. |
| `SDK-009` | SDK instances must isolate account, workspace, project and replica state. |
| `SDK-010` | No global mutable current SDK instance. |
| `SDK-011` | Initialization and disposal must be safe under repeated calls. |
| `SDK-012` | Every subscription must provide cleanup. |
| `SDK-013` | Cancellation must not imply authoritative rollback. |
| `SDK-014` | Plugins must not bypass authorization. |
| `SDK-015` | Plugins must not bypass mutation atomicity. |
| `SDK-016` | Credentials must never appear in diagnostic output. |
| `SDK-017` | Unsupported runtime capabilities must be reported explicitly. |
| `SDK-018` | No silent fallback from durable storage to memory. |
| `SDK-019` | Public errors must remain structured and versioned. |
| `SDK-020` | Breaking changes require explicit review. |
| `SDK-021` | Package exports must be intentionally defined. |
| `SDK-022` | Every adapter must pass conformance tests. |
| `SDK-023` | Package artifacts must be tested outside the monorepo. |
| `SDK-024` | Documentation examples must compile and execute where applicable. |
| `SDK-025` | Performance claims require actual measurements. |
| `SDK-026` | SDK correctness must not depend on React. |
| `SDK-027` | Unknown mutation outcomes must remain recoverable. |
| `SDK-028` | Browser bundles must not contain server credentials or Node-only modules. |
| `SDK-029` | Publishing requires explicit authorization. |
| `SDK-030` | No unresolved P0 or P1 findings at phase completion. |

## Core Design Principles

1. **Zero Competing Engines:** `@synclab/sdk` orchestrates existing `@synclab/core`, `@synclab/protocol`, and `@synclab/algorithms` via stable public contracts — never reimplementing sync, queue, conflict, or retry engines.
2. **Explicit Capabilities & No Silent Fallbacks:** Every storage adapter declares its `AdapterCapabilities` manifest; missing required capabilities fail fast during `initialize()` (`SDK-017`, `SDK-018`). In-memory storage lives under `@synclab/sdk/testing` and is explicitly labeled non-durable.
3. **Plugin Trust Boundary:** Locally installed JS plugins execute with application-level privileges; `PluginContext` is an API boundary, NOT a security sandbox. Remote arbitrary plugins are prohibited (`SDK-014`, `SDK-015`).
4. **Independent Lifecycles & SSR Safety:** Importing `@synclab/sdk` must never access `window`, `document`, `navigator`, `OPFS`, or workers, and must never create a global mutable singleton (`SDK-001`, `SDK-010`).
5. **Intentional Packaging:** Only declared `exports` (`.`, `./testing`) are public; test `npm pack` artifacts outside the monorepo before claiming release readiness (`SDK-021`, `SDK-023`, `SDK-029`).

## Related Documents

- [Public SDK Architecture](../../../../docs/architecture/public-sdk-architecture.md)
- [SDK Threat Model](../../../../docs/security/sdk-threat-model.md)
- [Architecture Standards](./architecture.md)
- [Security Standards](./security.md)
