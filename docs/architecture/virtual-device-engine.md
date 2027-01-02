# SyncLab Virtual Device Engine Architecture

Phase 21 begins the **Simulation and Chaos Engineering milestone (Phases 21–25)** under `DEV-001`–`036` ([`.agents/skills/synclab-engineering/references/virtual-device-architecture.md`](../../.agents/skills/synclab-engineering/references/virtual-device-architecture.md)).

## Architecture & Package Boundaries

- **`@synclab/core/src/devices/`** — `VirtualDeviceRuntimeManager`, 16-state lifecycle machine (`DEVICE_LIFECYCLE_TRANSITIONS`), `DeviceTransportGate`, `allocateDeviceIdentity`, `validateDeviceTemplate`, `validateDeviceConfiguration`, and `BUILTIN_DEVICE_TEMPLATES`.
- **`@synclab/sqlite-adapter`** — SQLite migration `0015-virtual-device-registry` (`local_virtual_devices`, `local_device_events`) and `NodeSqliteDeviceRegistryStore`.
- **PostgreSQL (`supabase/migrations/20261228230000_phase21_virtual_devices.sql`)** — Extends existing `public.devices` with `replica_id`, `incarnation_id`, `device_profile`, `configuration_version`, `retired_at`, plus `device_templates` and `device_activity_events` with RLS. Migration `20261231130000_virtual_registry.sql` adds registration retry keys, project admission and centralized audit dispatch.
- **`apps/api/src/modules/devices/routes.ts`** — Authenticated Fastify registration endpoints honoring RBAC and 404 concealment; explicitly distinguishes server registration from browser-local worker control.
- **`apps/web/src/features/devices/DeviceStudioPage.tsx`** — Project-scoped Device Studio (`/devices?ws=<ws>&project=<proj>` and `/w/:workspaceSlug/p/:projectSlug/devices`). Authenticated users visiting standalone `/devices` load real PostgreSQL project devices directly in place with **`ProjectScopeSelector`** (workspace/project avatars, URL query updates, no double workspace/project hero chrome) and ref-counted **`useProjectRealtimeScope`** — never falling back to local sandbox UUID `00000000-0000-4000-8000-000000000002`; uses `SearchInput` with single-line mobile status filter chips and retains the account-scoped local sandbox strictly for guest mode.

### Persistence and execution

The React Query key includes account, workspace and project. A fresh runtime starts ready. A stored registration never proves liveness. Local lab registrations and layout preferences use separate browser keys. Start opens the corresponding OPFS SQLite worker when supported. Switching scope releases the worker. OPFS diagnostics remain separate from simulation counts.

The isolated create-only inventory uses the shared mutation, queue, push and reconciliation engines. Each replica owns an outbox and a cursor over the session change log. The browser simulation store checkpoints validated session state in IndexedDB. Concurrent checkpoint writers must match the current revision. A checkpoint failure leaves the current tab in memory and is surfaced to the operator. A sudden exit before checkpoint completion can lose the latest simulation changes.

Selecting a registered replica in Push Sync uses the laboratory transport. It cannot submit inventory operations to the production sync API. Matching inventory digests at a shared cursor describe that snapshot only. Templates, conflict previews and dataset examples do not modify production data.

## Complexity & Fairness

- Runtime lookup (`Map.get`): `O(1)`.
- Lifecycle transition check: `O(deg)` bounded constant (`<= 7`).
- Fair round-robin scheduler (`selectNextEligibleDevice`): `O(R)` over registered devices (bounded by `maxRegisteredDevices = 10`).
- Cloning (`cloneDevice`): `O(1)` metadata allocation; data snapshot copy delegated to Phase 12 bootstrap pipeline.

## Non-Goals

No OS emulation, no React Flow topology canvas (Phase 22), no latency/packet-loss/duplication fault injection (Phase 23), no Chaos Studio (Phase 24), and no Time Machine replay (Phase 28).
