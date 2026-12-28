# Public Sync SDK, Adapter Conformance, Plugin Security & Packaging Audit Checklist

Use when auditing Phase 31 or any subsequent change to `@synclab/sdk`, adapters, plugins, public exports, or release preparation.

## Public API & Framework Independence

- [ ] Root entry point imports zero React, Fastify, Supabase, or `node:*` modules (`SDK-001`, `SDK-026`, `SDK-028`).
- [ ] Zero global mutable singleton client instance (`SDK-010`).
- [ ] Importing `@synclab/sdk` performs no side effects and accesses no browser globals (SSR-safe).
- [ ] Strict TypeScript generics infer collection names, record types, and event payloads (`SDK-004`).
- [ ] Runtime inputs validated via Zod (`SDK-005`).
- [ ] Public errors use stable versioned `SdkErrorCode` values with zero secret/SQL leaks (`SDK-016`, `SDK-019`).

## Lifecycle, Storage & Adapters

- [ ] Repeated `initialize()` and `dispose()` calls are idempotent and safe (`SDK-011`).
- [ ] Account/workspace/project/replica scope isolated per instance (`SDK-009`).
- [ ] Missing required adapter capabilities fail explicitly; zero silent fallback to memory (`SDK-017`, `SDK-018`).
- [ ] Storage adapters pass the reusable conformance suite (`SDK-022`).
- [ ] Transport adapters preserve immutable `operationId` and never fabricate acknowledgements (`SDK-007`, `SDK-008`).
- [ ] Cancellation preserves committed mutations and unknown outcomes (`SDK-013`, `SDK-027`).
- [ ] Every subscription returns a working unsubscribe function (`SDK-012`).

## Plugins & Packaging

- [ ] Plugin lifecycle resolves dependencies, detects cycles, rolls back partial setup, and isolates listener failures (`SDK-014`, `SDK-015`).
- [ ] Plugin trust model honestly states `PluginContext` is an API boundary, not a sandbox.
- [ ] `package.json` defines intentional `exports` and strict `files` allowlist (`SDK-021`).
- [ ] `npm pack` tarball contains zero `.env`, secrets, databases, or internal test files (`SDK-023`).
- [ ] External consumer smoke test verifies packed artifact outside the monorepo (`SDK-023`).
- [ ] No npm publish executed without explicit authorization (`SDK-029`).
- [ ] Unresolved P0/P1 findings count = 0 (`SDK-030`).
