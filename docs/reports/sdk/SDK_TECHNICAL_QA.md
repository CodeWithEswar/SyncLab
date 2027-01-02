# SyncLab SDK — Technical Q&A (42 Implementation-Accurate Questions)

Grounded strictly in verified source code (`packages/sdk`, `packages/react`, `apps/cli`, `packages/sqlite-adapter`, `packages/algorithms`, `packages/core`).

### Architecture & Packaging

1. **Q: Why does `@synclab/sdk` have 5 entry points instead of 1?**
   **A:** Runtime isolation. Root `.` stays SSR-safe with zero `node:*`, React, Fastify, or Supabase imports (`SDK-028`); `/testing` isolates non-durable mocks; `/sqlite` accepts generic trusted SQLite sessions; `/node` loads `node:sqlite`; `/crdt` keeps CRDT algorithms optional and tree-shakeable.
2. **Q: Is `@synclab/sdk` published to npm?**
   **A:** No. `package.json` sets `"private": true` and `"license": "UNLICENSED"` (`0.1.0-alpha.1`). Distribution is currently verified only via local tarballs (`scripts/verify-sdk-consumer.mjs`).
3. **Q: Why does `@synclab/cli` live in `apps/cli` instead of `packages/cli`?**
   **A:** SyncLab treats the executable developer CLI (`synclab` binary) as an application surface alongside `apps/web` and `apps/api`, while reusable libraries stay in `packages/`.
4. **Q: Does `createSyncClient` use a global singleton?**
   **A:** No (`SDK-010`). Every call returns an isolated client with its own scope, abort controller, event sets, plugin host, and metrics. Verified via `fast-check` property test in `sdk.test.ts`.
5. **Q: What happens when you import `@synclab/sdk` in SSR / Node?**
   **A:** Zero side effects (`"sideEffects": false`), zero browser-global (`window`/`document`/`navigator`) access, and zero storage opening until `initialize()` is called.
6. **Q: How do you prevent API documentation from drifting away from actual code?**
   **A:** `packages/sdk/generate.mjs` parses `package.json` and `src/client.ts` with the TypeScript compiler API during `build` to emit `src/generated.ts` (`SDK_PACKAGE` and `signatures`).
7. **Q: Does `@synclab/sdk` duplicate SyncLab's sync engine?**
   **A:** No. `createSqliteClient` delegates directly to `@synclab/core`'s `LocalMutationEngine`, `PersistentQueueEngine`, `PushSyncEngine`, `PullSyncEngine`, and `SnapshotBootstrapEngine` over `@synclab/sqlite-adapter`.

### Correctness, Delivery & Consistency

8. **Q: Does SyncLab guarantee exactly-once network delivery?**
   **A:** No. It provides **at-least-once delivery with transactional idempotency** using immutable `operationId`s and SHA-256 request fingerprints.
9. **Q: What happens if a push request commits on the server, then the network drops before the client reads the response?**
   **A:** `createDispatcher` refuses blind retry for non-`/pull` network errors. `executeAdapterCycle` transitions the pending operation to `outcome_unknown` preserving its original `operationId`. Subsequent cycles reconcile via `lookupReceipt()` or idempotent replay.
10. **Q: How does the client detect duplicate logical operations?**
    **A:** Both locally and on the server, `operationId` acts as the idempotency key paired with a canonical JSON SHA-256 fingerprint. Reusing the same ID with a different fingerprint throws `REVISION_CONFLICT` (`OPERATION_ID_REUSED`).
11. **Q: Why does `createSqliteClient` reject non-`manual` conflict policies?**
    **A:** Automated merge strategies (`three-way-merge`, `field-level-merge`, `last-write-wins`, `server-wins`) are not yet integrated into the durable SQLite sync path. Rejecting them fails loudly instead of silently downgrading policy expectations.
12. **Q: Are CRDTs at `@synclab/sdk/crdt` used automatically when syncing collections?**
    **A:** No. They are re-exported from `@synclab/algorithms` for explicit application/lab use. Durable SQLite/PostgreSQL synchronization currently uses revision-based conflict detection and manual resolution.
13. **Q: How does `consistency.createManifest()` work, and can it prove server convergence?**
    **A:** It reads up to `10,000` local records (including tombstones), sorts by ID, computes `computeRecordFingerprint('authoritative-replica-state', ...)`, and hashes the joined digests with SHA-256. It reflects **local revisions only** and cannot certify server convergence by itself.
14. **Q: Why is `ORDER BY` numeric sequence ordering important in PostgreSQL pull?**
    **A:** Earlier unqualified ordering compared sequence text lexicographically so `"10"` could precede `"9"`, breaking incremental checkpoint monotonicity. Both PG read paths now sort numerically and serialize strings for lossless `BigInt` encoding.

### Lifecycle, Concurrency & Storage

15. **Q: What happens if two callers invoke `client.initialize()` at the same time?**
    **A:** They share the exact same `initPromise` — storage opens once and plugins activate once.
16. **Q: What happens if the user signs out or switches accounts while a sync is in flight?**
    **A:** `auth.subscribe()` immediately triggers `dispose()`, aborting the active `AbortController`, awaiting settled work, disconnecting wakeups, closing storage, and fencing late responses (`TM-229`).
17. **Q: Does `client.start()` launch a `setInterval` polling loop?**
    **A:** No. It enables the `subscribeWakeups` coalescer and transitions to `running`. Pulls happen explicitly via `pull()`/`sync()` or coalesced wakeup signals.
18. **Q: How does `RealtimeWakeupCoalescer` handle a burst of 10,000 notifications?**
    **A:** It collapses them behind a `150 ms` debounce timer and single-flight `inFlight` gate into **1** pull (plus at most 1 follow-up if more arrive mid-pull). Verified in `reliability.test.ts`.
19. **Q: Why did SQLite write throughput jump from `74 ops/s` to `697 ops/s` (quieter baseline) at 10,000 records?**
    **A:** Replacing per-insert full-table outbox scans with connection-local `TEMP` tables and SQLite triggers (`replica_capacity`, `replica_version`) synced against `PRAGMA main.data_version`.
20. **Q: Do those `TEMP` table capacity counters stay accurate after a rolled-back transaction?**
    **A:** Yes. Both the trigger updates and `replica_version` live inside SQLite's transaction boundary, so rollbacks revert them atomically.
21. **Q: What happens when operation #10,001 is submitted to SQLite?**
    **A:** `canAccept()` returns `false` and the client rejects with `RESOURCE_LIMIT_EXCEEDED`, keeping `pendingCount === 10,000` intact.
22. **Q: What happens if SQLite hits a page/disk ceiling mid-write?**
    **A:** The transaction rolls back, `STORAGE_UNAVAILABLE` is thrown, existing queued operations remain intact, and `verifyIntegrity()` stays healthy (`storage-recovery.test.ts`).
23. **Q: Is physical disk exhaustion verified?**
    **A:** No — only SQLite's `PRAGMA max_page_count` ceiling was tested. Physical disk-full testing remains a production rollout gate.
24. **Q: Does the SDK ever silently fall back to memory if durable storage fails?**
    **A:** Never (`SDK-018`, `TM-230`). Missing required capabilities throw `STORAGE_CAPABILITY_MISSING`; OPFS errors require explicit user selection of temporary memory in the lab.
25. **Q: Why is Windows WebKit 26 OPFS marked `BLOCKED`?**
    **A:** Its backend returned `NotSupportedError` for `createSyncAccessHandle` inside a dedicated worker. Memory lifecycle and fallback passed.
26. **Q: Are multiple Node processes allowed to open the same SQLite directory?**
    **A:** No. `createNodeSyncClient` sets `multiInstanceOwnership: false` and requires a single writer per replica directory.
27. **Q: Does `getPendingOperations()` return only unsynced operations in SQLite?**
    **A:** No — it returns a page (up to 500) including acknowledged history for receipt inspection. Use `getStatus().pendingCount` for active unsynced count.
28. **Q: What happens in `SnapshotBootstrapEngine` if a new write commits during recovery?**
    **A:** The server returns HTTP `409`, rejecting continuation rather than activating a torn snapshot. The host retries after writes settle.

### Security, Errors & Plugins

29. **Q: Are local SQLite files encrypted by `@synclab/sdk`?**
    **A:** No. `payload-crypto.ts` exists in `@synclab/sqlite-adapter` but is not wired into `createNodeSyncClient` or `createSqliteClient`. Hosts must enforce OS file permissions.
30. **Q: Can `SdkError` leak SQL queries, JWT tokens, or user payloads?**
    **A:** No. `SdkError.toJSON()` serializes only `recommendedAction`, UUID-validated `correlationId`, and numeric `issueCount` inside `safeDetails`.
31. **Q: What URL protocols does `createSqliteClient` allow for `connection.baseUrl`?**
    **A:** Only `https:` (or `http:` strictly on `localhost`/`127.0.0.1`), with no embedded credentials, query string, or fragment, and `redirect: 'error'`.
32. **Q: Can a bad `Retry-After: -5` header cause an unexpected delay?**
    **A:** No. `parseRetryAfterHeader()` explicitly rejects signed/decimal numeric strings before calling `Date.parse()` (avoiding V8 parsing `"-5"` as May 2005).
33. **Q: Do `401` or `403` errors trip the `CircuitBreaker`?**
    **A:** No. Only `408/429/500/502/503/504` and transport exceptions count as service failures; `401/403/404` call `recordSuccess()`.
34. **Q: Is `PluginContext` a security sandbox for untrusted plugins?**
    **A:** No. Locally installed JS plugins run with application-level privileges; `PluginContext` is strictly an API boundary.
35. **Q: How are plugin cycles handled?**
    **A:** Iterative 3-color DFS detects self-loops and multi-node cycles in `O(V + E)` without risking stack overflow, throwing `PLUGIN_INITIALIZATION_FAILED`.
36. **Q: Are all `public` tables in the live Supabase DB protected by RLS?**
    **A:** Yes — verified read-only on `2027-01-02`: `69/69` tables in `public` have `rowsecurity = true` (`tables_without_rls: null`).

### React, CLI & Readiness

37. **Q: Why does `<SyncProvider>` default to `ownership="external"`?**
    **A:** So React StrictMode double-mounting and component unmounts never dispose a caller-owned `SyncClient` prematurely (`RCT-007`, `RCT-019`).
38. **Q: Why does `@synclab/react` use `useSyncExternalStore` instead of storing status in React Context?**
    **A:** To prevent high-frequency sync status changes from re-rendering unrelated subtrees (`RCT-020`).
39. **Q: What exit code does `synclab verify convergence` return when no live replicas are attached?**
    **A:** Exit code `10` (`inconclusive`) — it never reports false convergence.
40. **Q: Can a repository's `synclab.config.json` hijack `SYNCLAB_ACCESS_TOKEN` by overriding the API URL?**
    **A:** No. `apps/cli/src/sdk-runner.ts` ignores project config origins and requires an explicit trusted `SYNCLAB_API_URL` from the invoking process environment.
41. **Q: How is the `12/12` readiness badge on `/sdk` computed?**
    **A:** From the static, manually reviewed file `apps/web/src/features/sdk/evidence.json`. It is NOT auto-computed by CI, though `Readiness.tsx` automatically downgrades it to `Pending`/`BLOCKED` if `evidence.version !== SDK_PACKAGE.version`.
42. **Q: What is the single honest one-sentence verdict for this SDK?**
    **A:** `@synclab/sdk@0.1.0-alpha.1` is **verified and ready for private integration and technical demonstration**, while **public production rollout remains blocked** pending local encryption, physical disk/mobile/soak testing, Google OAuth verification, CI-automated evidence, and explicit publication approval.
