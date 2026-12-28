---
name: synclab-engineering
description: >-
  Permanent engineering governance, implementation workflow, architecture standards,
  security rules, checklists, and report templates for SyncLab. Use this skill before
  implementing, modifying, refactoring, debugging, reviewing, or auditing any code,
  schema, configuration, or documentation in the SyncLab repository.
---

# SyncLab Engineering Governance Skill

Use this skill as the central engineering procedure for every SyncLab phase and maintenance task. It combines principal architecture, TypeScript, React, Node.js/Fastify, distributed systems, PostgreSQL, SQLite, security, DevSecOps, UI/UX, performance, QA, accessibility, DX, and technical documentation responsibilities.

**Do not duplicate reference documents.** Read only the references, checklists, and templates relevant to the active task.

## Activation Criteria

Activate this skill whenever you:

- Start or implement any SyncLab development phase.
- Modify, refactor, or optimize existing packages, apps, schemas, or CI.
- Investigate or fix a bug.
- Audit architecture, security, frontend, backend, database, performance, tests, or release readiness.
- Author ADRs, threat models, or phase completion reports.

## Mandatory 6-Stage Execution Procedure

### Stage A — Discovery

1. Confirm permanent rules in [`AGENTS.md`](../../../AGENTS.md).
2. Inspect the repository layout, git status, existing configuration, and previously completed phases under `docs/phases/`.
3. Identify reusable modules, contracts, components, tests, and known defects.
4. Load the relevant reference files from [`references/`](./references/) and [`checklists/pre-implementation.md`](./checklists/pre-implementation.md).
5. Identify dependencies, affected package boundaries, security/data-integrity constraints, assumptions, and unresolved decisions.

### Stage B — Architecture and Planning

1. Define implementation scope and explicit non-goals.
2. Map affected files, package boundaries, data flows, and typed interfaces.
3. Identify failure scenarios, validation/authorization boundaries, performance budgets, and accessibility requirements.
4. Define measurable acceptance criteria.
5. Record consequential architectural choices as ADRs using [`templates/architecture-decision.md`](./templates/architecture-decision.md).
6. For complex changes, draft a plan using [`templates/implementation-plan.md`](./templates/implementation-plan.md).

### Stage C — Implementation

1. Follow [`checklists/implementation.md`](./checklists/implementation.md).
2. Reuse existing modules before creating replacements.
3. Write small, cohesive, strictly typed modules within package boundaries.
4. Implement complete loading, error, success, and empty states where UI exists.
5. Apply security controls at real trust boundaries.
6. Add automated tests alongside implementation and update affected documentation.
7. Avoid unrelated changes and speculative future-phase scaffolding.

### Stage D — Verification

Run all applicable checks for the phase (never skip silently):

- Reproducible dependency installation validation
- Formatting check (`pnpm format:check`)
- Linting (`pnpm lint`)
- Type checking (`pnpm typecheck`)
- Unit, integration, property-based, E2E, chaos, and regression tests as applicable (`pnpm test`)
- Production builds (`pnpm build`)
- Database migration validation, dependency security checks, accessibility checks, and performance checks as applicable

Record exact commands and real outputs. If a check cannot execute, mark it `BLOCKED` with the exact reason.

### Stage E — Audit

Execute relevant domain checklists from [`checklists/`](./checklists/). Classify every confirmed finding using the P0–P4 scale in `AGENTS.md`:

- Fix all confirmed P0 and P1 findings within scope before proceeding.
- Fix P2 findings or record an approved deferral with mitigation.
- Never suppress failures, disable checks, or weaken tests merely to pass.

### Stage F — Completion Report

Create or update the phase report using [`templates/phase-report.md`](./templates/phase-report.md) (or [`templates/audit-report.md`](./templates/audit-report.md) for audits). Mark every quality gate strictly as `PASS`, `FAIL`, `BLOCKED`, or `NOT APPLICABLE`.

Never mark a phase complete when a mandatory acceptance criterion fails or an unresolved P0/P1 finding remains. Do not automatically start the next phase.

## Progressive-Loading Index

### Engineering References

| Domain | Reference | Load When |
| :--- | :--- | :--- |
| Architecture & stack | [architecture.md](./references/architecture.md) | Planning phases, creating packages, changing boundaries or dependencies |
| Code quality & TS | [code-quality.md](./references/code-quality.md) | Writing, refactoring, or reviewing any TypeScript code |
| Frontend & Graphite UI | [frontend.md](./references/frontend.md) | Touching `apps/web`, `packages/ui`, styling, or client state |
| Backend & Fastify | [backend.md](./references/backend.md) | Touching `apps/api`, routes, middleware, logging, or config |
| Databases (PG & SQLite) | [database.md](./references/database.md) | Schema, migrations, RLS, Drizzle, SQLite WASM/OPFS, `better-sqlite3` |
| Database architecture (`DB-001`–`025`) | [database-architecture.md](./references/database-architecture.md) | Persistence rules, layering, migration authority |
| Schema design & tenant FKs | [database-schema-design.md](./references/database-schema-design.md) | Composite FKs, identifier policy, JSONB bounds, tombstones |
| Transactions & ordering | [database-transactions.md](./references/database-transactions.md) | Atomic tx, isolation levels, commit-safe `change_log` cursor |
| Data integrity & retention | [data-integrity.md](./references/data-integrity.md) | SQLSTATE taxonomy, retention, backup readiness |
| Offline-first (`OFF-001`–`025`) | [offline-first-architecture.md](./references/offline-first-architecture.md) | Local storage, durability, offline authz, isolation |
| SQLite engineering | [sqlite-engineering.md](./references/sqlite-engineering.md) | SQLite WASM/`opfs-sahpool`, `node:sqlite`, PRAGMAs, migrations |
| Workers & cross-tab locks | [worker-architecture.md](./references/worker-architecture.md) | Worker protocol, bounded queues, Web Locks, COOP/COEP |
| Storage recovery & quota | [storage-recovery.md](./references/storage-recovery.md) | Integrity checks, corruption recovery, quota estimation |
| Sync protocol (`PRO-001`–`026`) | [synchronization-protocol.md](./references/synchronization-protocol.md) | Wire contracts, versioning, limits, envelopes |
| Canonicalization & fingerprints | [canonical-serialization.md](./references/canonical-serialization.md) | RFC 8785 JCS, SHA-256 fingerprints, exclusions |
| Acknowledgements & cursors | [acknowledgement-semantics.md](./references/acknowledgement-semantics.md) | Ack outcomes, partial batches, durable checkpoints |
| Local mutation engine (`MUT-001`–`027`) | [local-mutation-engine.md](./references/local-mutation-engine.md) | Atomic record+outbox tx, revisions, dependencies, tombstones |
| Persistent queue engine (`QUE-001`–`030`) | [persistent-queue-engine.md](./references/persistent-queue-engine.md) | Outbox/inbox state machines, backpressure, dead letters |
| Dependency scheduling & batching | [dependency-scheduling.md](./references/dependency-scheduling.md) | DAG cycles, Kahn sort, min-heap priority, UTF-8 batch limits |
| Queue leasing & fencing recovery | [queue-leasing.md](./references/queue-leasing.md) | Atomic claims, monotonic fencing tokens, stale claim recovery |
| Persistent inbox architecture | [inbox-architecture.md](./references/inbox-architecture.md) | Change validation, `BigInt` seq dedup, quarantine, checkpoints |
| Push synchronization (`PUSH-001`–`030`) | [push-synchronization.md](./references/push-synchronization.md) | 18-stage push pipeline, transport, offline-to-cloud rules |
| Authoritative operation processing | [authoritative-operation-processing.md](./references/authoritative-operation-processing.md) | Server PG transactions, receipts, idempotency, dependencies |
| Batch acknowledgements & reconciliation | [batch-acknowledgements.md](./references/batch-acknowledgements.md) | Partial batch outcomes, fencing evidence, newer local edits |
| Cross-phase integration (`INT-001`–`018`) | [cross-phase-integration.md](./references/cross-phase-integration.md) | Mandatory integration matrix, reuse, context invalidation |
| Pull synchronization (`PULL-001`–`025`) | [pull-synchronization.md](./references/pull-synchronization.md) | Incremental pull, atomic checkpoints, snapshots, Realtime |
| Idempotency & replay protection (`IDEM-001`–`030`) | [idempotency-architecture.md](./references/idempotency-architecture.md) | Fingerprinting, receipts, tombstones, concurrent deduplication |
| Retry & resilience engine (`RET-001`–`030`) | [retry-architecture.md](./references/retry-architecture.md) | Backoff, jitter, retry budgets, circuit breakers, recovery |
| Crash recovery & journaling (`REC-001`–`030`) | [crash-recovery-architecture.md](./references/crash-recovery-architecture.md) | Execution journal, startup reconciliation, worker supervision, fencing |
| Distributed logical clocks (`CLK-001`–`030`) | [distributed-clock-architecture.md](./references/distributed-clock-architecture.md) | Lamport, Vector, HLC, causal ordering, replica identity, causal graphs |
| Conflict detection & 3-way diff (`CON-001`–`030`) | [conflict-detection-architecture.md](./references/conflict-detection-architecture.md) | Structural diff, field overlap, tombstones, dedup, conflict dependencies |
| Conflict resolution & merge (`RES-001`–`035`) | [conflict-resolution-architecture.md](./references/conflict-resolution-architecture.md) | Strategy registry, 3-way/op merge, idempotency, policy versioning, reconciliation |
| CRDT engine & semilattice merges (`CRDT-001`–`036`) | [crdt-architecture.md](./references/crdt-architecture.md) | G/PN-Counter, G/OR-Set, LWW-Register, CRDT Map, dot contexts, command idempotency |
| Distributed consistency & convergence (`CONS-001`–`037`) | [distributed-consistency.md](./references/distributed-consistency.md) | Canonical state hashing, Merkle trees, quiescence, divergence, anti-entropy, invariants |
| Virtual devices & replica isolation (`DEV-001`–`036`) | [virtual-device-architecture.md](./references/virtual-device-architecture.md) | Replica identities, incarnation, lifecycle, transport isolation, cloning, templates |
| Network topology playground (`TOP-001`–`030`) | [topology-architecture.md](./references/topology-architecture.md) | React Flow canvas, deterministic layouts, traffic buffers, layout persistence |
| Network failure injection (`NET-001`–`035`) | [network-failure-architecture.md](./references/network-failure-architecture.md) | Transport interception, seeded RNG, virtual clock, loss/dup/reorder/bandwidth |
| Chaos engineering studio (`CHAOS-001`–`035`) | [chaos-engineering-architecture.md](./references/chaos-engineering-architecture.md) | Declarative scenarios, compiler, fault overlays, assertions, emergency stop |
| Datasets & domain transactions (`DATA-001`–`035`) | [dataset-architecture.md](./references/dataset-architecture.md) | Dynamic schemas, migrations, inventory, exact ledger, synthetic data, import/export |
| Conflict inspector & visual merge (`INS-001`–`031`) | [conflict-inspection-architecture.md](./references/conflict-inspection-architecture.md) | 4-way merge drafts, Myers line diff, stale-preview guard, dependency impact, bulk resolution |
| Operation inspector & queue intel (`OPS-001`–`030`) | [operation-inspection-architecture.md](./references/operation-inspection-architecture.md) | State dimensions, allowlist redaction, dead-letter recovery, trace ring buffer |
| Time Machine & event replay (`TIME-001`–`030`) | [deterministic-time-machine.md](./references/deterministic-time-machine.md) | Virtual clock, snapshots, binary search seek, forks, divergence, sandbox isolation |
| Observability & reliability (`OBS-001`–`030`) | [observability-architecture.md](./references/observability-architecture.md) | Metrics, histograms, W3C tracing, cardinality limits, health, alerts, SLOs |
| Benchmarks & load testing (`BENCH-001`–`030`) | [benchmark-architecture.md](./references/benchmark-architecture.md) | Reproducible benchmarks, seeded workloads, stats, regression policies, isolation |
| Public Sync SDK (`SDK-001`–`030`) | [sdk-architecture.md](./references/sdk-architecture.md) | Framework-independent SDK, adapters, plugins, errors, packaging, semver |
| Developer CLI (`CLI-001`–`030`) | [cli-architecture.md](./references/cli-architecture.md) | Typed commands, scaffolding, exit codes, JSON stdout, terminal safety, CI |
| React Integration SDK (`RCT-001`–`030`) | [react-sdk-architecture.md](./references/react-sdk-architecture.md) | `SyncProvider`, `useSyncExternalStore`, selective subscriptions, StrictMode |
| Real-World Applications (`APP-001`–`025`) | [example-application-architecture.md](./references/example-application-architecture.md) | Inventory, Tasks, Financial Ledger, Notes, domain invariants, blueprints |
| Developer Documentation (`DOC-001`–`030`) | [documentation-architecture.md](./references/documentation-architecture.md) | Docs portal, real Algorithm Academy, contributor files, link/drift checks |
| Security & Privacy (`SEC-001`–`030`) | [security-hardening.md](./references/security-hardening.md) | Defense-in-depth, RLS, DevSecOps, incident response, privacy, release gates |
| Performance Engineering (`PERF-001`–`030`) | [performance-engineering.md](./references/performance-engineering.md) | Baselines, caching, LRU, adaptive batching, SQLite/PG plans, bundle budgets |
| Quality Engineering (`QA-001`–`030`) | [quality-engineering.md](./references/quality-engineering.md) | Traceability, property/model testing, 3-device reliability, release readiness |
| Deployment & Release (`DEPLOY-001`–`030`) | [deployment-governance.md](./references/deployment-governance.md) | Hosting, Docker, env separation, CI/CD, npm publishing, backup & DR |
| Product Presentation (`PRODUCT-001`–`030`) | [product-presentation.md](./references/product-presentation.md) | Portfolio launch, recruiter UX, case studies, OSS governance, roadmap |
| Application Shell (`SHELL-001`–`015`) | [application-shell.md](./references/application-shell.md) | Independent scrolling, categorized sidebar, semantic Hugeicons, breadcrumbs |
| Auth Routing & Scrollbars (`AUTH-ROUTE`, `SCROLL`) | [auth-and-scroll-governance.md](./references/auth-and-scroll-governance.md) | Route access policies, `returnTo` safety, `7px` scrollbars, overlay stability |
| Public Landing Page (`LANDING-001`–`015`) | [landing-page-design.md](./references/landing-page-design.md) | Public editorial layout, SVG technical art, interactive demo, SEO & honesty |
| Syntax Highlighting (`CODE-001`–`020`) | [syntax-highlighting.md](./references/syntax-highlighting.md) | Shiki lazy engine, Graphite syntax themes, safe JSX rendering |
| Code Block Design | [code-block-design.md](./references/code-block-design.md) | Anatomy, typography, wrapping, copy, collapsible & expand UX |
| Editable Editor Architecture | [editor-architecture.md](./references/editor-architecture.md) | Lazy Monaco Editor, themes, model/worker disposal, safety |
| Technical Data Rendering | [technical-data-rendering.md](./references/technical-data-rendering.md) | Terminal, Diff, JSON inspector, API request/response & redaction |
| Distributed systems & sync | [synchronization.md](./references/synchronization.md) | Protocol, clocks, outbox, conflicts, CRDTs, Realtime, simulation |
| Security & threat modeling | [security.md](./references/security.md) | Auth, authz, inputs, CORS/CSP, secrets, rate limits, dependencies |
| IAM architecture | [identity-access-management.md](./references/identity-access-management.md) | Protected APIs, roles, user data, DB tables, guest mode |
| Authentication | [authentication.md](./references/authentication.md) | Supabase Auth, Google OAuth, PKCE, callbacks, redirects |
| Authorization & RBAC | [authorization.md](./references/authorization.md) | Permissions matrix, deny-by-default, BOLA/BFLA, ownership |
| Session security | [session-security.md](./references/session-security.md) | Token lifecycle, storage trade-offs, sign-out isolation |
| Supabase security | [supabase-security.md](./references/supabase-security.md) | Keys, RLS, `SECURITY DEFINER`, views, Realtime/Storage rules |
| Privacy | [privacy.md](./references/privacy.md) | Data minimization, OAuth scopes, retention, guest isolation |
| Security event auditing | [security-event-auditing.md](./references/security-event-auditing.md) | Structured audit events, redaction, retention |
| Multi-tenancy (MT-001–015) | [multi-tenancy.md](./references/multi-tenancy.md) | Workspace/project-owned tables, APIs, caches, Realtime, Storage |
| Workspace architecture | [workspace-architecture.md](./references/workspace-architecture.md) | Personal/team types, lifecycle states, slugs |
| Role & permission governance | [role-permission-governance.md](./references/role-permission-governance.md) | AUTHZ-001–020, contextual member policies, transfer |
| Tenant isolation & invites | [tenant-isolation.md](./references/tenant-isolation.md) | Ownership invariants, 256-bit invites, transactions, destructive ops |
| Performance | [performance.md](./references/performance.md) | Workers, queues, rendering, bundles, benchmarks, memory |
| Accessibility | [accessibility.md](./references/accessibility.md) | UI components, keyboard, focus, contrast, ARIA, charts |
| Testing | [testing.md](./references/testing.md) | Writing/running unit, integration, PBT, E2E, or chaos tests |
| DevOps & CI/CD | [devops.md](./references/devops.md) | Tooling, scripts, Turborepo, Docker, GitHub Actions, releases |
| GitHub workflow | [github-workflow.md](./references/github-workflow.md) | Branching, commits, diffs, pushes, PRs, phase completion |
| Documentation | [documentation.md](./references/documentation.md) | README, ADRs, specs, guides, phase reports, changelogs |
| Design system (docs) | [docs/design-system/overview.md](../../../docs/design-system/overview.md) | Any UI implementation — reuse `@synclab/ui` and Graphite tokens |

### Audit Checklists

- [pre-implementation.md](./checklists/pre-implementation.md)
- [implementation.md](./checklists/implementation.md)
- [architecture-audit.md](./checklists/architecture-audit.md)
- [security-audit.md](./checklists/security-audit.md)
- [authentication-audit.md](./checklists/authentication-audit.md)
- [authorization-audit.md](./checklists/authorization-audit.md)
- [session-audit.md](./checklists/session-audit.md)
- [rls-audit.md](./checklists/rls-audit.md)
- [privacy-audit.md](./checklists/privacy-audit.md)
- [tenant-isolation-audit.md](./checklists/tenant-isolation-audit.md)
- [frontend-audit.md](./checklists/frontend-audit.md)
- [database-audit.md](./checklists/database-audit.md)
- [database-integrity-audit.md](./checklists/database-integrity-audit.md)
- [offline-persistence-audit.md](./checklists/offline-persistence-audit.md)
- [protocol-design-audit.md](./checklists/protocol-design-audit.md)
- [mutation-integrity-audit.md](./checklists/mutation-integrity-audit.md)
- [queue-integrity-audit.md](./checklists/queue-integrity-audit.md)
- [push-engine-audit.md](./checklists/push-engine-audit.md)
- [cross-phase-integration-audit.md](./checklists/cross-phase-integration-audit.md)
- [idempotency-audit.md](./checklists/idempotency-audit.md)
- [retry-engine-audit.md](./checklists/retry-engine-audit.md)
- [crash-recovery-audit.md](./checklists/crash-recovery-audit.md)
- [logical-clock-audit.md](./checklists/logical-clock-audit.md)
- [conflict-detection-audit.md](./checklists/conflict-detection-audit.md)
- [resolution-engine-audit.md](./checklists/resolution-engine-audit.md)
- [crdt-correctness-audit.md](./checklists/crdt-correctness-audit.md)
- [consistency-audit.md](./checklists/consistency-audit.md)
- [virtual-device-audit.md](./checklists/virtual-device-audit.md)
- [topology-audit.md](./checklists/topology-audit.md)
- [network-failure-audit.md](./checklists/network-failure-audit.md)
- [chaos-experiment-audit.md](./checklists/chaos-experiment-audit.md)
- [dataset-audit.md](./checklists/dataset-audit.md)
- [conflict-inspector-audit.md](./checklists/conflict-inspector-audit.md)
- [operation-inspector-audit.md](./checklists/operation-inspector-audit.md)
- [time-machine-audit.md](./checklists/time-machine-audit.md)
- [observability-audit.md](./checklists/observability-audit.md)
- [benchmark-audit.md](./checklists/benchmark-audit.md)
- [sdk-audit.md](./checklists/sdk-audit.md)
- [cli-audit.md](./checklists/cli-audit.md)
- [react-sdk-audit.md](./checklists/react-sdk-audit.md)
- [application-integration-audit.md](./checklists/application-integration-audit.md)
- [documentation-audit.md](./checklists/documentation-audit.md)
- [security-release-readiness.md](./checklists/security-release-readiness.md)
- [performance-release-readiness.md](./checklists/performance-release-readiness.md)
- [production-readiness-audit.md](./checklists/production-readiness-audit.md)
- [deployment-readiness-audit.md](./checklists/deployment-readiness-audit.md)
- [final-release-audit.md](./checklists/final-release-audit.md)
- [application-shell-audit.md](./checklists/application-shell-audit.md)
- [auth-and-scroll-audit.md](./checklists/auth-and-scroll-audit.md)
- [landing-page-audit.md](./checklists/landing-page-audit.md)
- [code-presentation-audit.md](./checklists/code-presentation-audit.md)
- [editor-performance-audit.md](./checklists/editor-performance-audit.md)
- [performance-audit.md](./checklists/performance-audit.md)
- [testing-audit.md](./checklists/testing-audit.md)
- [github-audit.md](./checklists/github-audit.md)
- [release-readiness.md](./checklists/release-readiness.md)

### Document Templates

- [implementation-plan.md](./templates/implementation-plan.md)
- [architecture-decision.md](./templates/architecture-decision.md)
- [threat-model.md](./templates/threat-model.md)
- [phase-report.md](./templates/phase-report.md)
- [audit-report.md](./templates/audit-report.md)
