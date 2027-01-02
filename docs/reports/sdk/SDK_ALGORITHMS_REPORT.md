# SyncLab SDK — Algorithms & Correctness Report

This report documents the **real, implemented algorithms** executed by `@synclab/sdk` and re-exported through `@synclab/sdk/crdt`, citing exact repository source paths, complexities, bounds, and limitations.

## 1. Summary Matrix

| Algorithm / Structure | Source File | Used Directly By | Time Complexity | Space Complexity |
| :--- | :--- | :--- | :--- | :--- |
| Iterative 3-color DFS cycle detection | [`packages/algorithms/src/graphs/dependency-graph.ts`](../../../packages/algorithms/src/graphs/dependency-graph.ts) | `PluginHost.activateAll()` | `O(V + E)` | `O(V)` |
| Deterministic Kahn topological sort + binary min-heap | [`packages/algorithms/src/graphs/topological-sort.ts`](../../../packages/algorithms/src/graphs/topological-sort.ts) | `PluginHost.activateAll()` | `O((V + E) log V)` | `O(V + E)` |
| Canonical JSON serializer + SHA-256 domain separation | [`packages/algorithms/src/hashing/domain-separation.ts`](../../../packages/algorithms/src/hashing/domain-separation.ts) | `client.ts` mutation fingerprints & manifests | `O(n log k)` (object key sort) | `O(n)` |
| Capped exponential backoff + jitter + `Retry-After` parser | [`packages/algorithms/src/scheduling/backoff.ts`](../../../packages/algorithms/src/scheduling/backoff.ts) | `dispatch.ts` HTTP dispatcher | `O(1)` | `O(1)` |
| Bounded Circuit Breaker FSM | [`packages/core/src/synchronization/retry/circuit-breaker.ts`](../../../packages/core/src/synchronization/retry/circuit-breaker.ts) | `dispatch.ts` HTTP dispatcher | `O(f)` prune (`f` = recent failures) | `O(f + 20)` |
| Debounced single-flight wakeup coalescer | [`packages/core/src/synchronization/pull/realtime-coalescer.ts`](../../../packages/core/src/synchronization/pull/realtime-coalescer.ts) | `client.ts` `subscribeWakeups` | `O(1)` per wakeup | `O(1)` |
| Temp-table incremental outbox capacity aggregate | [`packages/sqlite-adapter/src/replica.ts`](../../../packages/sqlite-adapter/src/replica.ts) | `createSqliteClient`, `createNodeSyncClient` | `O(1)` steady-state, `O(N)` on `data_version` change | `O(1)` |
| G-Counter (`g-counter@1`) | [`packages/algorithms/src/crdt/g-counter.ts`](../../../packages/algorithms/src/crdt/g-counter.ts) | `@synclab/sdk/crdt` (re-export) | `O(\|A\| + \|B\|)` merge | `O(\|R\|)` |
| PN-Counter (`pn-counter@1`) | [`packages/algorithms/src/crdt/pn-counter.ts`](../../../packages/algorithms/src/crdt/pn-counter.ts) | `@synclab/sdk/crdt` (re-export) | `O(\|A\| + \|B\|)` merge | `O(\|R\|)` |
| G-Set (`g-set@1`) | [`packages/algorithms/src/crdt/g-set.ts`](../../../packages/algorithms/src/crdt/g-set.ts) | `@synclab/sdk/crdt` (re-export) | `O(\|A\| + \|B\|)` merge | `O(\|S\|)` |
| Dot-tagged OR-Set (`or-set@1`, add-wins) | [`packages/algorithms/src/crdt/or-set.ts`](../../../packages/algorithms/src/crdt/or-set.ts) | `@synclab/sdk/crdt` (re-export) | `O(total dots)` merge | `O(total dots)` |
| LWW-Register (`lww-register@1`) | [`packages/algorithms/src/crdt/lww-register.ts`](../../../packages/algorithms/src/crdt/lww-register.ts) | `@synclab/sdk/crdt` (re-export) | `O(1)` merge | `O(payload)` |
| Composable CRDT Map (`crdt-map@1`) | [`packages/algorithms/src/crdt/crdt-map.ts`](../../../packages/algorithms/src/crdt/crdt-map.ts) | `@synclab/sdk/crdt` (re-export) | Sum of field merges | Sum of fields |

> **Important scope note:** The six CRDT types are exported from `@synclab/sdk/crdt` for application/laboratory use, **not** automatically wired into durable `createSqliteClient` / `createNodeSyncClient` record synchronization (which requires `conflictPolicy: 'manual'`).

## 2. Plugin Dependency Resolution (Cycle Detection + Kahn Sort)

Used in [`packages/sdk/src/plugins.ts`](../../../packages/sdk/src/plugins.ts) during `client.initialize()`.

- **Cycle detection:** Iterative 3-color DFS (`0 = unvisited`, `1 = visiting`, `2 = visited`) over sorted vertex names and sorted neighbor lists. Explicitly handles self-loops (`next === frame.node`) and avoids JS call-stack overflow on deep dependency chains.
- **Activation ordering:** Kahn's algorithm backed by a binary min-heap `PriorityQueue<string>` using deterministic lexicographic tie-breaking. Guarantees identical activation order regardless of plugin registration order.
- **Rollback safety:** If a required plugin fails in `setup()`, already-activated plugins are disposed in exact reverse activation order before throwing `PLUGIN_INITIALIZATION_FAILED`. Optional plugins record `state: 'failed'` and allow remaining plugins to activate.

```text
function activateAll(entries, context):
  build directed graph: dep -> plugin
  if missing dep:
    if plugin.optional: mark failed; continue
    else: throw PLUGIN_INITIALIZATION_FAILED
  if graph.detectCycle().hasCycle:
    throw PLUGIN_INITIALIZATION_FAILED
  ordered = topologicalSort(graph).ordered
  activated = []
  for name in ordered:
    if entry.state == failed: continue
    try await entry.setup(context); activated.push(name)
    catch:
      mark failed
      if not entry.optional:
        dispose reversed(activated)
        throw PLUGIN_INITIALIZATION_FAILED
```

## 3. Canonical Serialization & SHA-256 Fingerprinting

Used in [`packages/sdk/src/client.ts`](../../../packages/sdk/src/client.ts) for:

1. **Operation idempotency fingerprints** (`canonicalizeJson` from `@synclab/protocol` + `sha256HexUtf8` over `{ operationId, collection, recordId, opType, baseRevision, payload }`), bounded to `65,536` UTF-8 bytes per mutation payload.
2. **Local collection manifests** (`client.consistency.createManifest(collectionName)`): sorts all records including tombstones by UTF-16 code-unit ID order, computes `computeRecordFingerprint('authoritative-replica-state', ...)`, joins digests with `|`, and hashes via Web Crypto SHA-256 (`globalThis.crypto.subtle.digest`).

**Bounds in `domain-separation.ts` (`DEFAULT_HASHING_BOUNDS`):**
- `maxDepth: 24`
- `maxObjectKeys: 1,000`
- `maxArrayLength: 5,000`
- `maxSerializedBytes: 262,144`
- Rejects `__proto__`/`constructor`/`prototype` (`FORBIDDEN_DIFF_KEYS`), non-finite numbers (`NaN`, `±Infinity`), functions, and circular references; normalizes `-0` to `0`; tags `bigint` as `{ "$bigint": "<decimal>" }`.

**Honest guarantee:** SHA-256 state digests detect accidental or logical divergence — they are **not** cryptographic signatures, MACs, or authorization proofs.

## 4. Exponential Backoff, Jitter & `Retry-After` Parsing

Used in [`packages/sdk/src/dispatch.ts`](../../../packages/sdk/src/dispatch.ts) with `DEFAULT_RETRY_POLICY`:
- `baseDelayMs = 1,000`, `multiplier = 2`, `maxDelayMs = 60,000`, `maxAttempts = 8`, `maxElapsedMs = 900,000`, `jitter = 'full'`.
- `calculateExponentialBackoff(attempt, policy)` clamps `attempt` to `[0, 100]` and protects against `Infinity` overflow.
- `full` jitter returns `round(r * cappedDelayMs)` where `r ∈ [0, 1)`.
- `parseRetryAfterHeader()` accepts non-negative integer delay-seconds or HTTP-dates, explicitly rejecting signed/decimal numeric strings (e.g., `"-5"` which V8 would otherwise parse as a year-2005 date), and clamps to `3,600,000 ms`.
- The SDK dispatcher aborts retry sleep immediately when `AbortSignal` fires (verified in `dispatch.test.ts`: `vi.getTimerCount() === 0`). It refuses automatic retry when `Retry-After` is clamped or exceeds `5,000 ms`, or on non-`/pull` network failures (protecting against blind push replay).

## 5. Circuit Breaker (`CircuitBreaker`)

One instance per scoped SQLite client (`circuitId = 'sync'`).

- **Defaults:** `failureThreshold = 5`, `observationWindowMs = 30,000`, `openDurationMs = 30,000`, `halfOpenMaxConcurrent = 1`, `successThreshold = 2`.
- **States:** `closed` → `open` (when recent service failures ≥ 5 within 30s) → `half_open` (after 30s cooldown, allowing at most 1 concurrent probe) → `closed` (after 2 consecutive probe successes) or back to `open` on probe failure.
- **Correctness rule:** Only HTTP `408/429/500/502/503/504` and transport exceptions increment failure count; `401/403/404` and validation errors call `recordSuccess()` so auth denials never trip the circuit for healthy endpoints.
- **Bounded memory:** `transitions` ring keeps at most `20` recent events.

## 6. Realtime Wakeup Coalescer (`RealtimeWakeupCoalescer`)

Debounces bursty Realtime `INSERT` notifications with `debounceMs = 150` and a single-flight `inFlight` gate:

- If 10,000 signals arrive before the timer fires, `dirty` flips `true` once and **1** pull executes (verified in `reliability.test.ts` using fake timers).
- If additional signals arrive while a pull is in flight, exactly **1** follow-up timer is scheduled in `finally`.
- `dispose()` clears any pending timer and resets `dirty = false`.
- **Security invariant:** Wakeup payloads are treated purely as untrusted hints; they never mutate records or confirm push acknowledgements.

## 7. Incremental SQLite Outbox Capacity Tracking

In [`packages/sqlite-adapter/src/replica.ts`](../../../packages/sqlite-adapter/src/replica.ts):

- Previous implementation rescanned `local_outbox` on every admission check (`O(N)` per insert, yielding `74 ops/s` at 10,000 records).
- Current implementation creates connection-local SQLite `TEMP` tables (`replica_capacity(n, total)`, `replica_version(version)`) plus `AFTER INSERT/DELETE/UPDATE` triggers filtered to active statuses (`pending`, `claimed`, `in_flight`, `retry_waiting`, `outcome_unknown`, `conflict`).
- Because `replica_capacity` and `replica_version` live inside SQLite transactions, **rolled-back mutations automatically revert the counters**.
- On reopen or when `PRAGMA main.data_version` changes (another connection committed), it executes a single atomic recount.

## 8. CRDT Algorithms Re-Exported at `@synclab/sdk/crdt`

All implementations enforce strict input validation, prototype-key rejection (`assertSafeCrdtKey`), UTF-16 canonical key ordering (`sortUtf16`), and configurable bounds (`DEFAULT_CRDT_BOUNDS`):

- **`g-counter@1`:** Replica map of non-negative `BigInt` decimal strings. `merge(A, B)[r] = max(A[r], B[r])`; `value = sum(counts)`. Guarantees commutativity, associativity, and idempotency (join-semilattice).
- **`pn-counter@1`:** Pair of G-Counters `(positive, negative)`; `value = sum(P) - sum(N)`.
- **`g-set@1`:** Grow-only set of validated scalar strings; `merge = union`.
- **`or-set@1` (Add-Wins Observed-Remove Set):** Each `add` creates a globally unique dot `replicaId:eventId` (rejecting dot reuse across elements or after removal). `remove` adds only currently observed dots to `removedDots`. `merge` unions `adds` and `removedDots` independently; active membership is `adds[e] \ removedDots`. Unknown removed dots are rejected on validation.
- **`lww-register@1`:** Last-write-wins register with deterministic tie-breaking.
- **`crdt-map@1`:** Composable per-field CRDT profile map.

## 9. Ecosystem Algorithms (Available via `@synclab/algorithms`, Not Executed Directly by SDK Client)

SyncLab's monorepo also implements **Lamport clocks**, **sparse Vector clocks**, **Hybrid Logical Clocks (HLC)**, **Merkle range trees & comparison**, **3-way structural/text diffing (Myers)**, **topology layouts**, **virtual clocks / fault injection**, **Welford variance & fixed histograms**, and **W3C `traceparent` parsing**. These power SyncLab's Studios and server/simulation pipelines; they are **not** all invoked inside `@synclab/sdk`'s minimal runtime path.
