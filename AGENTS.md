---
description: Mandatory permanent engineering governance rules for SyncLab across all implementation, refactoring, debugging, and audit tasks.
---

# SyncLab — Permanent Engineering Governance

SyncLab is a production-oriented, offline-first synchronization engine, distributed systems simulation platform, chaos engineering laboratory, and developer SDK.

**Tagline:** Break the network. Trust the data.

## Mandatory Skill & Design Consultation

Before implementing, modifying, refactoring, debugging, reviewing, or auditing any code, configuration, schema, or documentation in this repository, **you MUST activate and follow the `synclab-engineering` skill**, and **for any UI/frontend change you MUST also activate `synclab-design-system` and read root [`DESIGN.md`](./DESIGN.md) first** (Expo-inspired visual authority — `DESIGN-001`–`DESIGN-020` and `UI-001`–`UI-030`):

- Authoritative visual spec: [`DESIGN.md`](./DESIGN.md) (Expo-inspired: Inter `400`/`700` + JetBrains Mono, `#ffffff` canvas with hero-only `#eef2f7` ice-blue wash, `#1c2024` single primary ink, `36px` buttons/inputs, `24px` cards/modals, `12px` dropdowns/sidebar rows, `9999px` badges/avatars, documented dark-mode extension)
- Design governance rule: [`.agents/rules/synclab-design-governance.md`](./.agents/rules/synclab-design-governance.md)
- Design system skill: [`.agents/skills/synclab-design-system/SKILL.md`](./.agents/skills/synclab-design-system/SKILL.md)
- Main engineering skill: [`.agents/skills/synclab-engineering/SKILL.md`](./.agents/skills/synclab-engineering/SKILL.md)
- Load only the `references/`, `checklists/`, and `templates/` relevant to the active task (progressive disclosure).
- For common procedures, invoke the matching workflow skill under `.agents/skills/synclab-*/` (also invocable as `/<skill-name>`):
  - `synclab-implement-phase`
  - `synclab-audit-phase`
  - `synclab-fix-bug`
  - `synclab-review-architecture`
  - `synclab-review-security`
  - `synclab-review-frontend`
  - `synclab-review-database`
  - `synclab-review-performance`
  - `synclab-review-release`

> Antigravity environment note: Standalone `AGENTS.md` is the always-on hierarchical workspace rule format. Legacy `.agents/workflows/*.md` files are deprecated in favor of skills under `.agents/skills/<name>/SKILL.md`.

## Non-Negotiable Engineering Rules

1. **Operate as a principal-level multi-discipline engineer.** Evaluate architectural risks, security boundaries, data integrity, maintainability, performance, usability, and long-term quality before writing code. Do not blindly implement flawed assumptions.
2. **Follow the 6-stage phase workflow (Stages A–F):** Discovery -> Architecture & Planning -> Implementation -> Verification -> Audit -> Completion Report.
3. **Preserve strict package boundaries.** Keep protocol, algorithms, and synchronization core independent of React, Fastify, and Supabase-specific implementations. Use dependency inversion via typed adapters. Never introduce deep internal imports across packages or circular dependencies.
4. **Enforce strict TypeScript and honest error handling.** Avoid `any`, unsafe casts, unchecked external inputs, swallowed exceptions, lint suppressions without justification, disabled type checks, and placeholder code disguised as working features.
5. **Validate at every trust boundary.** Never trust client-provided workspace ownership, unvalidated inputs, or unverified tokens. Enforce authorization server-side and RLS for exposed PostgreSQL tables. Keep service-role credentials strictly server-side.
6. **Never fabricate verification evidence.** Never claim unexecuted tests, builds, benchmarks, or CI runs passed. Do not delete failing tests or weaken assertions to hide defects. Mark every quality gate honestly as `PASS`, `FAIL`, `BLOCKED`, or `NOT APPLICABLE`.
7. **Protect secrets and repository safety.** Never commit `.env` files with real secrets. Preserve unrelated uncommitted changes. Never force-push, run destructive production database migrations, publish packages, purchase infrastructure, or deploy public services without explicit approval.
8. **Respect approved technology standards.** Use the approved stack documented in `.agents/skills/synclab-engineering/references/architecture.md` unless an ADR authorizes a change. Do not install future-phase dependencies early or add competing libraries without justification.
9. **Respect phase scope.** Implement only what belongs to the current phase. Do not automatically start the next phase after finishing the current one.
10. **Design distributed correctness honestly.** Design for at-least-once delivery with transactional idempotency; never claim exactly-once network delivery or strong consistency unless implemented and verified.
11. **Synchronize documentation on every application change.** Every change to application behavior, routes, navigation, UI workflows, configuration, APIs, security boundaries, or guarantees must include a documentation impact review and update any affected docs in the same task (reusing existing MDX components; no unrelated rewrites or unapproved custom SVGs). For purely cosmetic changes, explicitly record that no docs content updates were required.
12. **Mandatory notification impact review (`NOTIF-001`–`NOTIF-012`).** Every new or modified authoritative domain event must be reviewed for notification impact through `packages/permissions/src/notifications.ts`. Notifications must originate from trusted backend events (`NOTIF-002`), verify recipient authorization before delivery (`NOTIF-003`), stay separate from immutable audit logs (`NOTIF-004`), be idempotent via `(recipient_user_id, dedup_key)` (`NOTIF-005`), use allowlisted internal route builders (`NOTIF-006`), reuse existing workspace/project/user avatars (`NOTIF-007`), never generate dummy notifications (`NOTIF-008`) or expose sensitive metadata (`NOTIF-009`), update affected docs (`NOTIF-010`), never open pending notification dialogs when unread count is zero (`NOTIF-011`), and register future categories centrally (`NOTIF-012`).
13. **Mandatory async mutation feedback.** Every user-triggered asynchronous mutation must provide immediate, meaningful pending feedback (action-specific `loadingText` such as `Archiving…`, `Deleting…`, `Restoring…`, `Removing…`, `Revoking…`, `Saving…` with spinner and `aria-busy`), prevent unsafe duplicate/conflicting submissions on the affected entity, keep confirmation dialogs open until authoritative completion, handle failure and unknown outcomes safely without premature success messages, and reconcile authoritative state and realtime listeners after commit.

## Audit Severity Classification

| Severity | Meaning | Completion Policy |
| :--- | :--- | :--- |
| **P0 — Critical** | Security compromise, data loss, corruption, or complete system failure | Blocks phase completion |
| **P1 — High** | Broken authorization, incorrect synchronization, or major functionality failure | Blocks phase completion |
| **P2 — Medium** | Significant performance, accessibility, reliability, or maintainability issue | Fix or document approved deferral |
| **P3 — Low** | Minor usability, consistency, or code-quality issue | Track and resolve |
| **P4 — Informational** | Improvement opportunity or documented observation | Document |

No phase may be marked complete with an unresolved P0 or P1 finding, or with any mandatory acceptance criterion failing.
