# SyncLab Virtual Device Engine Architecture

Phase 21 begins the **Simulation and Chaos Engineering milestone (Phases 21–25)** under `DEV-001`–`036` ([`.agents/skills/synclab-engineering/references/virtual-device-architecture.md`](../../.agents/skills/synclab-engineering/references/virtual-device-architecture.md)).

## Architecture & Package Boundaries

- **`@synclab/core/src/devices/`** — `VirtualDeviceRuntimeManager`, 16-state lifecycle machine (`DEVICE_LIFECYCLE_TRANSITIONS`), `DeviceTransportGate`, `allocateDeviceIdentity`, `validateDeviceTemplate`, `validateDeviceConfiguration`, and `BUILTIN_DEVICE_TEMPLATES`.
- **`@synclab/sqlite-adapter`** — SQLite migration `0015-virtual-device-registry` (`local_virtual_devices`, `local_device_events`) and `NodeSqliteDeviceRegistryStore`.
- **PostgreSQL (`supabase/migrations/20261228230000_phase21_virtual_devices.sql`)** — Extends existing `public.devices` with `replica_id`, `incarnation_id`, `device_profile`, `configuration_version`, `retired_at`, plus `device_templates` and `device_activity_events` with RLS (**local SQL only**).
- **`apps/api/src/modules/devices/routes.ts`** — Authenticated Fastify registration endpoints honoring RBAC and 404 concealment; explicitly distinguishes server registration from browser-local worker control.
- **`apps/web/src/features/devices/DeviceStudioPage.tsx`** — Isolated Device Studio (`/devices` and `/w/:workspaceSlug/p/:projectSlug/devices`) surfacing all 7 state dimensions, quotas, cloning, templates, and lifecycle activity log.

## Complexity & Fairness

- Runtime lookup (`Map.get`): `O(1)`.
- Lifecycle transition check: `O(deg)` bounded constant (`<= 7`).
- Fair round-robin scheduler (`selectNextEligibleDevice`): `O(R)` over registered devices (bounded by `maxRegisteredDevices = 10`).
- Cloning (`cloneDevice`): `O(1)` metadata allocation; data snapshot copy delegated to Phase 12 bootstrap pipeline.

## Non-Goals

No OS emulation, no React Flow topology canvas (Phase 22), no latency/packet-loss/duplication fault injection (Phase 23), no Chaos Studio (Phase 24), and no Time Machine replay (Phase 28).
