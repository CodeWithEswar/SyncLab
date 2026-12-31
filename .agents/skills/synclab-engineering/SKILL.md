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
| Design System (`DESIGN.md`, `DESIGN-001`–`020`) | [design-system.md](./references/design-system.md) | Authoritative visual governance pointing to root `DESIGN.md` |
| Design Tokens | [design-tokens.md](./references/design-tokens.md) | Centralized light/dark tokens, fonts, radii & hero wash scope |
| System State Design (`STATE-001`–`020`) | [system-state-design.md](./references/system-state-design.md) | System states, neutral error screens, empty/offline/recovery UX |
| Loading Architecture | [loading-architecture.md](./references/loading-architecture.md) | HTML boot fallback, `StartupLoader`, `RouteSkeleton`, delayed loading |
| SVG Animation Governance | [svg-animation-governance.md](./references/svg-animation-governance.md) | Theme-aware isometric SVGs, `useId()`, reduced motion |
| Error Boundary Architecture | [error-boundary-architecture.md](./references/error-boundary-architecture.md) | `RootErrorBoundary`, `RouteErrorPage`, `PanelErrorBoundary` |
| Refresh & Session Restoration | [refresh-and-session-restoration.md](./references/refresh-and-session-restoration.md) | Theme init, route preservation, recovery scopes |
| Component Governance | [component-governance.md](./references/component-governance.md) | shadcn/ui reuse, radii, overlays & Shiki surfaces |
| Responsive Design | [responsive-design.md](./references/responsive-design.md) | `320px–2560px` layouts, mobile stacking & scrollbars |
| Icon Governance | [icon-governance.md](./references/icon-governance.md) | Centralized Hugeicons registry & accessibility |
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
| Editorial Landing (`HERO-001`–`009`) | [editorial-landing-design.md](./references/editorial-landing-design.md) | Expo/Vercel-inspired 3-column hero, whitespace, mobile stacking |
| Brand Animation | [brand-animation.md](./references/brand-animation.md) | Deterministic SVG Convergence Network, reduced-motion, visibility pause |
| Public Navigation (`NAV-001`–`006`) | [navigation-design.md](./references/navigation-design.md) | Editorial dropdowns, semantic icons, auth-aware header, zero fake metrics |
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
- [design-system-audit.md](./checklists/design-system-audit.md)
- [system-state-audit.md](./checklists/system-state-audit.md)
- [loading-performance-audit.md](./checklists/loading-performance-audit.md)
- [error-recovery-audit.md](./checklists/error-recovery-audit.md)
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
- [public-header-audit.md](./checklists/public-header-audit.md)
- [hero-animation-audit.md](./checklists/hero-animation-audit.md)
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

## Shared UI component governance

For every UI or frontend task, **also activate [`synclab-design-system`](../synclab-design-system/SKILL.md)** and enforce [`.agents/rules/synclab-design-governance.md`](../../rules/synclab-design-governance.md) (`UI-001`–`UI-030`) alongside root [`DESIGN.md`](../../../DESIGN.md) (Expo-inspired visual authority).

- UI-001: Activate `synclab-design-system` and read `DESIGN.md` before frontend implementation.
- UI-002: Use the supplied Expo reference (`source-design-system.md`) as visual authority.
- UI-003: Reuse the centralized shadcn/ui (`@synclab/ui`) component system and semantic tokens.
- UI-004: Every component must support light, dark, and system themes.
- UI-005: Preserve responsive behavior (`320px–2560px`) and WCAG 2.2 AA accessibility.
- UI-006: Use Inter (`400`/`700`) and JetBrains Mono / system monospace consistently.
- UI-007: Use semantic Hugeicons and prevent overlay-induced layout shifts (`modal={false}`).
- UI-008: Preserve independent scrolling, existing functionality, security, and honest test evidence.
- UI-009: Document justified SyncLab-specific design exceptions explicitly (`UI-030`).

## Authentication experience

Use the [UI guide](./references/authentication-ui.md), [motion guide](./references/authentication-motion.md) and [experience audit](./checklists/authentication-experience-audit.md) for authentication changes.

- AUTHUI-001: Authentication pages use the established design system.
- AUTHUI-002: Reuse existing brand and SVG assets.
- AUTHUI-003: Authentication controls must remain visually dominant.
- AUTHUI-004: Background animations must be decorative and lightweight.
- AUTHUI-005: Never introduce artificial authentication delays.
- AUTHUI-006: Prevent duplicate authentication submissions.
- AUTHUI-007: Preserve protected routing and validated return destinations.
- AUTHUI-008: Guest access must remain isolated.
- AUTHUI-009: Never expose sensitive authentication diagnostics.
- AUTHUI-010: Preserve mobile responsiveness and reduced-motion support.
- AUTHUI-011: Avoid loading heavy engineering modules on authentication pages.
- AUTHUI-012: Verify actual session state before displaying authentication success.

## Documentation governance (`DOCS-001`–`DOCS-020`, Phase 00)

- **DOCS-001:** Always follow `DESIGN.md`.
- **DOCS-002:** Use the centralized documentation registry (`apps/web/src/features/docs/docs-registry.ts`).
- **DOCS-003:** Never duplicate sidebar navigation definitions.
- **DOCS-004:** Reuse the shared documentation layout (`DocsLayout`).
- **DOCS-005:** Verify technical claims against actual source code.
- **DOCS-006:** Never fabricate API signatures, algorithms, or benchmarks.
- **DOCS-007:** Separate documentation status (`DocsPageStatus`) from feature availability (`FeatureStatus`).
- **DOCS-008:** Preserve existing published documentation.
- **DOCS-009:** Maintain backward-compatible documentation URLs via route aliases.
- **DOCS-010:** Automatically generate breadcrumbs and pagination from the registry.
- **DOCS-011:** Generate table-of-contents entries from actual article headings.
- **DOCS-012:** Integrate every published page with documentation search.
- **DOCS-013:** Support light, dark, and system themes.
- **DOCS-014:** Preserve responsive and accessible layouts (`320px–2560px`).
- **DOCS-015:** Preserve public documentation access and protected application routing.
- **DOCS-016:** Do not expose sensitive implementation data.
- **DOCS-017:** Never mark unverified documentation as complete.
- **DOCS-018:** Implement future documentation pages individually according to `docs/planning/documentation-roadmap.md`.
- **DOCS-019:** Do not introduce a new documentation framework without explicit architectural justification.
- **DOCS-020:** Report actual tests, blockers, and technical limitations.

## Documentation MDX Rendering Governance (`MDX-001`–`MDX-025`, Phase 00.01)

- **MDX-001:** Reuse the centralized MDX component map (`apps/web/src/features/docs/mdx/mdx-components.tsx`) for all Markdown and MDX documentation content.
- **MDX-002:** Always wrap rendered documentation prose inside `DocsContent` (`.docs-prose`) so styles remain strictly scoped to documentation articles.
- **MDX-003:** Always follow root `DESIGN.md` semantic tokens across light, dark, and system themes.
- **MDX-004:** Never rebuild or replace the existing `@synclab/ui` Shiki `CodeBlock`; map fenced `pre > code` directly to `CodeBlock`.
- **MDX-005:** Never apply `InlineCode` styling to fenced code blocks or duplicate `<pre>`/`<code>` elements.
- **MDX-006:** Use `DocsImage` for documentation images with safe URL validation (`isSafeImageSrc`), intrinsic aspect preservation, lazy loading, and graceful error fallback.
- **MDX-007:** Enable `zoomable` on diagrams or screenshots that benefit from inspection; reuse `DocsImagePreview` for lightbox zoom (`0.5x–4x`), pan, keyboard (`+`, `-`, `0`, `Escape`), and focus restoration.
- **MDX-008:** Never automatically generate decorative SVG illustrations, architecture diagrams, or animations for documentation pages unless explicitly requested.
- **MDX-009:** Render all documentation tables inside `DocsTable` (`role="region"`, `tabIndex={0}`, horizontal scroll) to prevent mobile viewport overflow.
- **MDX-010:** Never truncate or hide documentation table columns; allow independent horizontal scrolling.
- **MDX-011:** Validate every link `href` with `isSafeHref` and every image `src` with `isSafeImageSrc`; block `javascript:`, `vbscript:`, and non-image `data:` URLs.
- **MDX-012:** Open external documentation links safely with `target="_blank"` and `rel="noopener noreferrer"`.
- **MDX-013:** Never inject untrusted raw HTML or `dangerouslySetInnerHTML` into documentation content.
- **MDX-014:** Auto-generate stable heading IDs (`slugifyHeading`) and accessible anchor links for H2–H6 headings; preserve H1 as page title.
- **MDX-015:** Use `DocsCallout` (`note`, `tip`, `info`, `important`, `warning`, `danger`) as static `<aside>` landmarks without `role="alert"`.
- **MDX-016:** Reuse existing `@synclab/ui` `Tabs`, `Accordion`, `Kbd`, `Badge`, and Hugeicons primitives inside MDX.
- **MDX-017:** Use semantic HTML for `DocsSteps` (`<ol>` with CSS counters), `DocsFileTree`, `<figure>`/`<figcaption>`, `<blockquote>`, and `<details>`/`<summary>`.
- **MDX-018:** Do not install MDX compiler, GFM, or visualization dependencies (`@mdx-js/rollup`, `remark-gfm`, Mermaid, D3, React Flow, Fumadocs) without explicit architectural approval.
- **MDX-019:** Keep development-only component showcases (such as `/docs/dev/mdx-preview`) strictly gated behind `import.meta.env.DEV` and excluded from production builds, public sidebars, and search.
- **MDX-020:** Ensure read-only task list checkboxes and interactive MDX controls meet WCAG 2.2 AA accessibility and keyboard navigation standards.
- **MDX-021:** Keep code blocks, tables, and prose readable from `320px` to `2560px` without horizontal page overflow.
- **MDX-022:** Prefer standard Markdown for prose, lists, links, tables, and code fences; use custom MDX components only when they improve comprehension.
- **MDX-023:** Never use `DocsLinkCard` or documentation components to fabricate unimplemented features, APIs, or metrics.
- **MDX-024:** Maintain automated unit and `axe-core` tests for `docsMdxComponents` and custom MDX primitives (`apps/web/src/__tests__/docs-mdx.test.tsx`).
- **MDX-025:** Verify `typecheck`, lint, unit tests, production bundle exclusion of dev routes, boundary checks, export checks, and docs checks before completing MDX changes.

## Application-to-Documentation Synchronization Rule (`APP-DOC-SYNC`)

- Every application change (routes, UI actions/navigation, APIs, configuration, engine behavior, security boundaries, or guarantees) requires a documentation impact review during the same task.
- Update only affected documentation articles using existing MDX components (`DocsContent`, `DocsTable`, `CodeBlock`, `CodeWorkspace`, `TerminalBlock`, `DocsFileTree`, `DocsImagePreview`).
- Replace outdated screenshots only with actual updated captures; never fabricate screenshots or generate unapproved custom SVGs.
- For purely cosmetic changes that do not alter documented workflows or behavior, explicitly note in the report that no documentation content updates were required.
