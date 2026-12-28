# SyncLab — Evidence-Based Resume Content & 2-Minute Pitch

> Use only statements matching implemented and locally verified code. Do not add fabricated user counts, GitHub stars, production uptime, or banking certifications.

## Core Resume Entry (Software Engineer / Full-Stack)

**SyncLab — Offline-First Synchronization Engine & Distributed Systems Playground**  
_TypeScript, React 19, Vite 6, Fastify 5, SQLite (WAL), Supabase PostgreSQL, Zod v4, Vitest, fast-check, Docker, GitHub Actions_

- Engineered a 16-project pnpm monorepo implementing offline-first synchronization with atomic SQLite record+outbox transactions, immutable operation fingerprints, idempotent receipt-based deduplication, and incremental checkpoint pull.
- Implemented distributed systems primitives in pure TypeScript (`@synclab/algorithms` & `@synclab/core`), including Lamport, Vector, and Hybrid Logical Clocks, state-based CRDTs (`G-Counter`, `PN-Counter`, `G-Set`, `OR-Set`, `LWW-Register`, `CRDT Map`), three-way structural diff/merge, Merkle tree consistency verification, and EWMA adaptive batching.
- Built multi-tenant authorization with RBAC, PostgreSQL Row Level Security (`57/57` local SQL tables verified by static gate), and automated security/performance/docs CI checks (`scripts/check-*.mjs`).
- Reduced the production web entry chunk by **63.3% gzipped** via exact-path Rollup vendor chunking and achieved **3.27× faster** microbenchmark SQLite inserts via a bounded per-handle prepared-statement cache (`maxEntries = 64`).
- Authored reusable `@synclab/sdk`, `@synclab/cli`, and `@synclab/react` (`useSyncExternalStore`) packages verified via `npm pack --dry-run`, backed by deterministic `fast-check` property tests and a three-device file-backed WAL SQLite restart test.

## Role-Specific Focus Swaps

- **Backend / Distributed Systems:** Emphasize at-least-once delivery, transactional outbox, lost-acknowledgement receipt recovery, EWMA adaptive batching, and `node:sqlite` WAL restart durability.
- **Frontend / Developer Experience:** Emphasize Graphite design system, React Flow topology playground, `useSyncExternalStore` selective subscriptions, Vite vendor splitting (`92.71 kB` gz entry), and `axe-core` WCAG 2.2 AA tests.
- **Platform / DevSecOps:** Emphasize `check:security` (RLS + `SECURITY DEFINER` `search_path` + forbidden sink + dist secret scan), multi-stage non-root `Dockerfile.api`, secret-free SHA-256 release manifests, and PostgreSQL restore recovery-epoch runbooks.

## Two-Minute Interview Explanation

> My project is **SyncLab** — an offline-first synchronization engine and interactive distributed systems playground. I built it to understand how applications preserve data integrity when networks drop, edits happen concurrently, or responses get lost after a server commit.
>
> Devices write records and pending operations atomically in a single SQLite transaction. When connectivity returns, operations sync through a Fastify API to Supabase PostgreSQL using immutable operation IDs, receipts, and incremental checkpoints. It also includes logical clocks, CRDTs, conflict resolution, chaos failure injection, deterministic `fast-check` property tests, and a three-device WAL restart test proving duplicate retries don't double-deduct inventory.
