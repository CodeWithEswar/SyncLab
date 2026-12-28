# Web Worker Protocol, Cross-Tab Coordination & Browser Security

## Worker Architecture

- One dedicated worker owns a bounded set of database handles (`maxOpenDatabases`). Never spawn one worker per query.
- All messages are versioned (`protocolVersion: 1`), correlated by `requestId`, and runtime-validated via Zod.
- Never allow arbitrary JavaScript evaluation or raw unrestricted SQL strings in worker messages.
- Main thread handles UI rendering and dispatches typed requests; worker executes WASM initialization, migrations, queries, transactions, and integrity checks.

## Bounded Scheduling & Uncertain Outcomes

- Enforce `maxPendingRequests` backpressure; reject excess requests with `DATABASE_BUSY` instead of growing memory unboundedly.
- **Critical distributed-systems rule:** If a mutating worker request times out, do **not** assume it rolled back and do **not** automatically retry it. Classify it as `OPERATION_OUTCOME_UNKNOWN` (disposition: `outcome-unknown`) so future sync/recovery engines inspect actual durable state first.

## Cross-Tab Coordination

- Coordinate exclusive writer ownership per `databaseId` using the **Web Locks API** (`navigator.locks.request(name, { mode: 'exclusive', ifAvailable: true }, ...)`).
- If another tab holds the lock, fail explicitly with `DATABASE_LOCK_UNAVAILABLE` (or offer read-only view where supported).
- Never rely on `BroadcastChannel` or `localStorage` as a mutex/lock.

## Security Headers vs Google OAuth

- Standard `opfs` VFS using `SharedArrayBuffer` requires `COOP: same-origin` and `COEP: require-corp`, which can break third-party OAuth popups and cross-origin avatars.
- Preferring `opfs-sahpool` avoids forcing global COOP/COEP headers while preserving Google OAuth compatibility.
- Never add broad `unsafe-eval` to CSP; allow `'wasm-unsafe-eval'` only when deploying strict CSP.
