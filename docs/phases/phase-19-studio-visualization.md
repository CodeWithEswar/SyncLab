# Causality and CRDT Studio verification addendum

This addendum covers the Phase 16 and Phase 19 studio changes. It qualifies earlier verification claims about push, pull and queue integration in the Phase 19 report.

## A. Discovery

The web app offers both standalone and project routes. Existing counter controls, clock demonstrations and domain checks used different views of state. Project inspection could remain selected during laboratory edits. The API checked general operation access and the database allowed all active members to read internal state. The registered permission for that evidence is narrower.

## B. Architecture and boundaries

- Lab actions use the shared algorithms and core registry. The browser keeps a separate session per type in page memory. Switching tabs preserves each session. Reset, scenario presets and reloading discard session data.
- Project mode scopes observations by user, workspace and project. Opening the selected local replica can initialize its SQLite database. That view reads up to 50 local rows. It cannot inspect the disk of a remote device. Project states cannot be assigned to a collection or replica from the available record-level schema.
- A state envelope needs compatible identity, incarnation, type and version. Matching projections alone cannot establish convergence. The graph uses internal equality, distinguishes pending transfers and shows the most recent transfer per pair. List retains individual deliveries from the 64 most recent history entries.
- The protocol merge endpoint validates and returns a preview. There is no compatible atomic field mutation, outbox, receipt, authoritative merge and pull checkpoint contract for CRDTs. The Node SQLite store tests exercise direct state exchange and local transactions. Existing CRUD push and pull tests do not verify this path.

## C. Implementation and files

| Area      | Main paths and changes                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Causality | `apps/web/src/features/causality/` including CausalityStudioPage, CausalEventGraph, CausalTimeline, IsometricDeviceSvg, device-colors, causality-api and CSS. Sticky lanes, clock labels, delivery status, paired event navigation, playback and list inspection. Project events use recorded order without inferring causal edges.                                                                                                                |
| CRDT      | `apps/web/src/features/crdt/` including CrdtStudioPage, ReplicaLab, replica-lab, CrdtReplicaCanvas, ProjectEvidence, crdt-api and CSS. Six algorithms, actor contributions, comparisons, queueing, redelivery, fault presets and seeded law checks. React Flow uses controlled nodes, edges, handles, background, minimap, pan, zoom and fit view.                                                                                                 |
| Shared UI | `features/devices/LocalReplicaEvidence.tsx`, `lib/realtime/invalidation-registry.ts`, existing Help and published docs. Reused tabs, segmented controls, buttons, cards, selects, popovers, dialogs, drawers, code blocks, tables and semantic theme tokens. Also removed two obsolete percentile props from the latency chart example because the chart computes both from samples. No global shortcut or reusable design-system primitive added. |
| Core      | `packages/algorithms/src/crdt/`, `packages/core/src/crdt/engine.ts`, `packages/core/src/datasets/{schema-registry,synthetic-generator}.ts`. Rejected malformed clocks, invalid dots and incompatible fields. Explicit G/PN fields require a versioned state object. Opt in to typed synthetic distributed counters with counterType. Legacy numeric examples keep their existing format.                                                           |
| Storage   | `packages/sqlite-adapter/src/{migrations/registry,node/node-crdt-store}.ts`. Migration 21 adds a nullable command digest. New commands bind canonical payload, event, actor and record identity. Pre-migration receipts retain identity checks but have no historic payload to compare.                                                                                                                                                            |
| Server    | `apps/api/src/modules/{crdt,protocol}/routes.ts`, `packages/protocol/src/capabilities.ts`, `supabase/migrations/20270102020000_crdt_state_inspection.sql`. Internal state requires owner, admin or editor access. Missing tables report unavailable storage. The migration must be applied to the target database separately.                                                                                                                      |
| Tests     | Studio and replica-lab tests in `apps/web/src/__tests__`, API CRDT test, algorithm CRDT tests, dataset domain tests and multi-device SQLite integration tests.                                                                                                                                                                                                                                                                                     |

## D. Verification scope

- PASS — Web Vitest ran 14 tests across three studio and replica-lab suites. The generated checks cover 64 triples per type and finite join laws. Additional cases cover held snapshots, out-of-order delivery, dropped requests, suppressed responses, duplicate dispatch and recovery.
- PASS — Targeted algorithm, protocol, core, SQLite and API suites. The WAL test opens three independent databases and checks all six types after reopening device A. It rejects cross-workspace merges and conflicting command identities.
- PASS — Temporary local PostgreSQL with minimal project and membership fixtures, the repository role helper, Phase 19 CRDT schema and inspection migration. A directly inserted merged counter retained components 5, 3 and 7 and projection 15 after database restart. Verified version constraint, role filtering, denied writes and anonymous denial. No production database was modified.
- BLOCKED — Full live three-device workflow, remote migration rollout, authorized multi-session refresh and saved experiment replay. No complete field-level replication path exists for this test. PostgreSQL persistence and SQLite persistence were checked independently.
- NOT APPLICABLE — New notification category, external publication and production deployment. Reviewed the permissions notification registry. Laboratory actions, inspections and previews introduce no authoritative domain event or new activity entry. Existing access denial handling applies.

- PASS — Local Chromium checked both graph pages at widths from 320 to 2560 CSS pixels and 200% CSS zoom. Visited each studio tab at 320, 768 and 1280 pixels. Axe found no violations in the tested active panels. Checked the final mobile CRDT graph at 320 and 390 pixels with 57 pixels between the last node and controls. These checks cover lab and signed-out views. Authenticated project layouts were not exercised in the browser.
- PASS — Web typecheck, scoped ESLint, package builds and web production build. Vite warned about large chunks and discarded dependency annotations. The last mobile zoom spacing and projection formatting changes were checked in Chromium after the build started.
- PASS — Package boundaries, exports, documentation, security and performance checks. The targeted suites covered 9 algorithm, 3 protocol, 14 core, 2 SQLite, 3 API and 14 web tests. Full monorepo CI was not run.

## E. Audit

The internal state access mismatch is fixed in the API and local SQL tests. Existing environments still require the policy migration. Scoped realtime invalidation reacts to related device, sync, collection and conflict changes. There is no dedicated CRDT change stream. Conflict, storage, causality and convergence observations remain separate. Temporary lab history is independent of Time Machine. Fault simulation uses the shared network engine and run reservations for selected transfers. Explicit full joins bypass network simulation. No remote experiment or notification is generated.

## F. Release status

The full project integration gate remains BLOCKED. Lab convergence and read-only evidence cannot certify live synchronization.
