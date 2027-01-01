# Autonomous SQLite Storage Management Report

> Root cause: legacy `initialCapacity: 6` OPFS SAH Pool (`opfs-sahpool-synclab`) exhausted after ~2–3 databases + rollback `-journal` files (`SQLITE_CANTOPEN` result code `14`), while browser origin storage showed `5.1 MiB / 10.0 GiB` (`0.05%` used).

## Installed Runtime Verified

- `@sqlite.org/sqlite-wasm`: **`^3.55.0-build1`**
- Verified `SAHPoolUtil` methods from `dist/index.d.mts`: `getCapacity()`, `getFileCount()`, `getFileNames()`, `reserveMinimumCapacity()`, `addCapacity()`, `OpfsSAHPoolDb`.

## Adaptive Capacity Policy (`SahPoolManager`)

| Parameter                           |                  Value | Purpose                                                        |
| :---------------------------------- | ---------------------: | :------------------------------------------------------------- |
| `SAH_POOL_VFS_NAME`                 | `opfs-sahpool-synclab` | Single shared VFS identity                                     |
| `SAH_POOL_INITIAL_CAPACITY`         |                   `32` | Minimum capacity (also upgrades legacy `6`-slot pools safely)  |
| `SAH_POOL_MIN_FREE_SLOTS`           |                    `8` | Proactive reserve for DB + rollback `-journal` + safety margin |
| `SAH_POOL_GROWTH_STEP`              |                   `16` | Bounded increment per expansion                                |
| `SAH_POOL_MAX_CAPACITY`             |                  `128` | Hard cap preventing handle exhaustion                          |
| `SAH_POOL_HIGH_UTILIZATION_PCT`     |                  `75%` | `high` health warning threshold                                |
| `SAH_POOL_CRITICAL_UTILIZATION_PCT` |                  `90%` | `critical` health threshold                                    |

## Non-Destructive Guarantees

- `clearOnInit: false` strictly enforced.
- Journaling and `PRAGMA foreign_keys = ON` preserved.
- Zero automatic `:memory:` downgrade.
- Zero manual deletion of DB files or active rollback journals.
- Single-flight initialization (`getOrInstall()` + `openInFlightRef`) prevents duplicate workers/VFS installs under React Strict Mode and concurrent mounts.
- Bounded 1-shot `runWithPoolRecovery()` retries **strictly** idempotent operations (`safeToRetry: true`) and never replays non-idempotent writes blindly.

## Remaining Browser Limitations

- Actual synchronous access handle ceilings vary by browser/OS (Safari/iOS/Firefox vs Chromium).
- Cross-tab write ownership relies on Web Locks (`navigator.locks`) when supported; tabs without exclusive lock honestly report `DATABASE_LOCK_UNAVAILABLE` without clearing storage.
- Live browser OPFS pool expansion (`6 → 32` slots) should be verified in the user's existing browser profile by reloading `/storage`.
