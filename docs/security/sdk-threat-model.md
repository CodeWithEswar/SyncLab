# Public Sync SDK Security Threat Model

- **Phase:** 31 — Public Sync SDK
- **Master Threat Register:** [threat-model.md](./threat-model.md) (`TM-229`–`TM-236`)

| ID       | Threat                                               | Severity | Control                                                                                                                  | Verification                         |
| :------- | :--------------------------------------------------- | :------: | :----------------------------------------------------------------------------------------------------------------------- | :----------------------------------- |
| `TM-229` | Cross-account response bleed on account switch       |    P0    | Scope disposal and cancellation on `auth.subscribe` invalidate in-flight push/pull (`SDK-009`)                           | `packages/sdk/src/client.ts`         |
| `TM-230` | Silent durable→memory fallback causing data loss     |    P0    | `requiredCapabilities` check throws `STORAGE_CAPABILITY_MISSING`; non-durable adapter isolated in `/testing` (`SDK-018`) | `packages/sdk/src/sdk.test.ts`       |
| `TM-231` | Lost-ack resubmission creating duplicate logical ops |    P0    | Transport errors transition pending ops to `outcome_unknown` preserving immutable `operationId` (`SDK-007`, `027`)       | `packages/sdk/src/sdk.test.ts`       |
| `TM-232` | Credential or SQL leakage in SDK errors              |    P0    | `SdkError` v1 uses explicit `safeDetails` allowlist; zero tokens/SQL serialized (`SDK-016`, `019`)                       | `packages/sdk/src/errors.ts`         |
| `TM-233` | Global singleton leaking state across instances      |    P1    | Zero module-level mutable client state; each `createSyncClient()` owns independent scope (`SDK-010`)                     | `packages/sdk/src/sdk.test.ts` (PBT) |
| `TM-234` | Plugin dependency cycle or noisy listener crash      |    P1    | `PluginHost` uses `DependencyGraph` cycle check, reverse rollback, and try/catch listener isolation                      | `packages/sdk/src/sdk.test.ts`       |
| `TM-235` | Browser bundle pulling server/Node-only code         |    P0    | `check-boundaries.mjs` + SSR-safe root entry point with zero `node:`/`react`/`fastify` deps (`SDK-028`)                  | `pnpm check:boundaries` & `npm pack` |
| `TM-236` | Accidental npm publish or secret tarball leak        |    P0    | `private: true`, strict `"files": ["dist", "README.md"]`, and `npm pack --dry-run` inspection (`SDK-021`, `029`)         | `npm pack --dry-run`                 |

## Persistent client boundaries

The host supplies a trusted endpoint, verified account, session getter, refresh callback and logout subscription. Generic adapters and plugins execute as trusted application code. SDK errors serialize recovery guidance, UUID correlation IDs and numeric validation counts. Applications should avoid logging raw events, exceptions, manifests or conflict payloads.

The Fastify routes check authenticated workspace membership, current project access and permissions. With the PostgreSQL service, push, pull, bootstrap and checkpoint requests also require an active registered project device. Push checks and locks that row in the mutation transaction and checks the collection version. A device ID identifies a registered replica and provides no proof of hardware possession. The in-memory test service has no registration database.

Use a private storage directory. Browser laboratory data is scoped to the origin and may be evicted. The hosted test used two temporary email and password accounts. API requests with a signed-out token returned 401 in the tested deployment. Membership removal stopped subsequent reads and Realtime changes. A revoked device lost API access. Unauthorized subscriptions received no tested row. The API still checks authorization on pull. Do not infer immediate token revocation across other services or deletion of offline copies. Local encryption and ownership across independent Node processes remain outside this guarantee. The isolated PostgreSQL fixture supplies test identities and verifies authenticated RLS reads. See the [release evidence](../phases/phase-31-sdk-readiness.md) for limits.
