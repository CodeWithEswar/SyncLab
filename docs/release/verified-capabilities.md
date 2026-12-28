# SyncLab — Verified Capabilities

- Offline-first atomic local SQLite persistence (`node:sqlite` WAL + browser capability detection) with bounded per-handle prepared-statement reuse (`64` entries).
- Versioned `sync/v1` protocol with canonical RFC 8785 JCS serialization, SHA-256 operation fingerprints, receipts, and at-least-once idempotent delivery.
- Logical clocks (Lamport, Vector, HLC), structural 3-way diff/merge, state-based CRDTs (`G-Counter`, `PN-Counter`, `G-Set`, `OR-Set`, `LWW-Register`, `CRDT Map`), and Merkle tree divergence checks.
- Interactive React 19 studios: `/playground` (React Flow), `/network`, `/chaos`, `/datasets`, `/conflicts`, `/operations`, `/time-machine`, `/observability`, `/benchmarks`, `/sdk`, `/cli`, `/react`, `/examples`, `/docs`, `/security`, `/performance`, `/quality`, `/release`, and `/recruiter`.
- Automated repository gates: `check:boundaries`, `check:docs`, `check:security`, `check:perf`, `release:manifest`.
- Verified `npm pack --dry-run` tarballs for `@synclab/sdk`, `@synclab/cli`, and `@synclab/react`.
