# ADR-0026: SQLite WASM (`opfs-sahpool`) and Built-in `node:sqlite`

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 07 — Offline-First SQLite Engine & Crash-Safe Persistence

## Context

SyncLab needs real durable SQLite databases in both browsers (offline-first virtual devices) and Node.js (integration tests, future CLI, deterministic simulation). Two subtle constraints matter:

1. **Google OAuth compatibility:** Standard SQLite WASM `opfs` VFS requires `SharedArrayBuffer`, which forces global `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` headers. Those headers can break OAuth popups and cross-origin profile avatars.
2. **Node.js 24 native builds:** Compiling native C++ addons like `better-sqlite3` introduces supply-chain build-script requirements and platform toolchain failures on Windows without Visual Studio Build Tools.

## Decision

- **Browser:** Use official `@sqlite.org/sqlite-wasm` (`3.55.0-build1`) preferring the **`opfs-sahpool`** VFS inside a dedicated Web Worker. `opfs-sahpool` achieves durable OPFS persistence **without** requiring global COOP/COEP headers, keeping Phase 04 Google OAuth intact. Never silently downgrade durable `opfs` to `memory`.
- **Node.js:** Use Node's built-in **`node:sqlite`** (`DatabaseSync`, verified working on Node `v24.18.0`, available from Node 22.5+) with `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA synchronous = FULL`, and `PRAGMA busy_timeout = 5000`. Zero native C++ addon builds required.
- Keep `node:sqlite` strictly inside `@synclab/sqlite-adapter/node` and block it from browser bundles via `scripts/check-boundaries.mjs`.

## Consequences

- **Positive:** Durable browser OPFS storage without breaking OAuth; instant zero-compile real file-backed SQLite on Windows/macOS/Linux Node 24.
- **Negative:** `opfs-sahpool` requires a single dedicated writer per pool (coordinated via Web Locks API); `node:sqlite` requires Node 22.5+ (Node 24 LTS recommended).
