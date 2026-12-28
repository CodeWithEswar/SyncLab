# Public Sync SDK Security Threat Model

- **Phase:** 31 — Public Sync SDK
- **Master Threat Register:** [threat-model.md](./threat-model.md) (`TM-229`–`TM-236`)

| ID       | Threat                                               | Severity | Control                                                                                                                  | Verification                         |
| :------- | :--------------------------------------------------- | :------: | :----------------------------------------------------------------------------------------------------------------------- | :----------------------------------- |
| `TM-229` | Cross-account response bleed on account switch       |    P0    | `executionGeneration` fencing on `auth.subscribe` invalidates in-flight push/pull (`SDK-009`)                            | `packages/sdk/src/client.ts`         |
| `TM-230` | Silent durable→memory fallback causing data loss     |    P0    | `requiredCapabilities` check throws `STORAGE_CAPABILITY_MISSING`; non-durable adapter isolated in `/testing` (`SDK-018`) | `packages/sdk/src/sdk.test.ts`       |
| `TM-231` | Lost-ack resubmission creating duplicate logical ops |    P0    | Transport errors transition pending ops to `outcome_unknown` preserving immutable `operationId` (`SDK-007`, `027`)       | `packages/sdk/src/sdk.test.ts`       |
| `TM-232` | Credential or SQL leakage in SDK errors              |    P0    | `SdkError` v1 uses explicit `safeDetails` allowlist; zero tokens/SQL serialized (`SDK-016`, `019`)                       | `packages/sdk/src/errors.ts`         |
| `TM-233` | Global singleton leaking state across instances      |    P1    | Zero module-level mutable client state; each `createSyncClient()` owns independent scope (`SDK-010`)                     | `packages/sdk/src/sdk.test.ts` (PBT) |
| `TM-234` | Plugin dependency cycle or noisy listener crash      |    P1    | `PluginHost` uses `DependencyGraph` cycle check, reverse rollback, and try/catch listener isolation                      | `packages/sdk/src/sdk.test.ts`       |
| `TM-235` | Browser bundle pulling server/Node-only code         |    P0    | `check-boundaries.mjs` + SSR-safe root entry point with zero `node:`/`react`/`fastify` deps (`SDK-028`)                  | `pnpm check:boundaries` & `npm pack` |
| `TM-236` | Accidental npm publish or secret tarball leak        |    P0    | `private: true`, strict `"files": ["dist", "README.md"]`, and `npm pack --dry-run` inspection (`SDK-021`, `029`)         | `npm pack --dry-run`                 |
