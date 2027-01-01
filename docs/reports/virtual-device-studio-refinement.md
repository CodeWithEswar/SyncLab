# Virtual Device Studio Refinement Report

## 1. Existing Implementation & Database Audit

Inspected all device modules across `packages/core/src/devices/`, `apps/api/src/modules/devices/routes.ts`, `apps/web/src/features/devices/`, and live Supabase project `hjsiyzrakjhedsnewjjy`.

### Live Migration Status (Resolved)

- **`supabase/migrations/20261231130000_virtual_registry.sql` is now APPLIED to live Supabase (`hjsiyzrakjhedsnewjjy`)** and recorded in `supabase_migrations.schema_migrations` (`version = '20261231130000'`, `name = 'virtual_registry'`).
- Verified live `public.devices`: `registration_key uuid` column, `devices_registration_retry` partial unique index, column grants for `authenticated` (`INSERT` on `device_profile, registration_key`; `UPDATE` on `device_profile`; `SELECT` on both), triggers `admit_virtual_device` and `audit_virtual_device`, `private.dispatch_audit_notification()` `project.device_quota_reached` branch, and PostgREST schema cache reload.
- Supabase Security Advisor check: `0` lints related to `devices`, `virtual_device`, or `dispatch_audit_notification` (`24` unrelated pre-existing lints).

## 2. Changes Implemented

- **[`DeviceArtwork.tsx`](../../apps/web/src/features/devices/DeviceArtwork.tsx):** Upgraded all 6 supported profiles (`desktop`, `laptop`, `mobile`, `tablet`, `server`, `custom`) to **theme-aware isometric 3D SVG illustrations** using CSS semantic variables (`var(--border-strong)`, `var(--surface-elevated)`, `var(--foreground)`), layered depth faces, subtle wireframe screen details, status LEDs, soft contact shadows, and per-instance `useId()` gradient IDs. Zero breaking changes to callers (`DeviceStudioPage`, `DeviceForm`, `DeviceActivity`, `ReplicaPicker`, `SimulationReplicas`, `ChaosStudioPage`, `NetworkPlaygroundPage`).
- **[`DeviceForm.tsx`](../../apps/web/src/features/devices/DeviceForm.tsx):** Inset 3D artwork preview stage, responsive 2-column profile/transport grid, `max-h-[90dvh]`, honest quota helper text, and single-line footer buttons.
- **[`DeviceActivity.tsx`](../../apps/web/src/features/devices/DeviceActivity.tsx):** CSS vertical timeline connectors, compact `Avatar` + mini `DeviceArtwork` frame, relative time + `Timestamp`, filter `Select`, and `empty-operations` 3D SVG empty state.
- **[`DeviceStudioPage.tsx`](../../apps/web/src/features/devices/DeviceStudioPage.tsx):**
  - Unified compact toolbar (`Project registry` / `Local lab` chip + `(i)` `Popover`, primary **`Register device`**, overflow menu, full-width search, Filters `Popover` with active count, Sort `Select`, and Grid/List `SegmentedControl`).
  - 5 clean runtime metric cards (`Registered` with quota `Progress` bar, `Running`, `Isolated`, `Lab pending`, `Lab records`) — semantic tones only when meaningful.
  - Premium device cards with inset 3D `DeviceArtwork` frame, non-wrapping semantic badges, independent runtime/transport/storage indicators, and balanced `Inspect` / `Start`/`Pause`/`Resume` / `⋯` footer.
  - List view wrapped in `ExpandableTable` (`min-w-[46rem]`, `whitespace-nowrap` columns and badges).
  - Templates tab upgraded with inset 3D artwork frames and bottom-aligned `Use template` buttons.
  - Empty states use existing 3D SVG `SystemStateIllustration` (`empty-devices` / `no-search-results`).
  - Device details `Sheet` organized into `Overview` (with `CopyableValue` IDs), `Queue` (`LabOperations`), and `Activity` (`DeviceActivity`) tabs, plus pill deep links to `Local storage`, `Queues`, and `Push Sync`.

## 3. Data Ownership Model

| Data                                                       | Authoritative Store                                                |
| :--------------------------------------------------------- | :----------------------------------------------------------------- |
| Device registration, name, profile, replica/incarnation ID | PostgreSQL `public.devices` (cloud) / `localStorage` (guest lab)   |
| Quota enforcement (`max 10`)                               | Server DB trigger `private.admit_virtual_device()` (`PVD10`)       |
| Runtime lifecycle (`running`/`paused`/`stopped`)           | Browser `VirtualDeviceRuntimeManager`                              |
| Transport isolation                                        | Browser `transportGate` (independent of runtime state)             |
| Offline records & queues                                   | Isolated OPFS SQLite Worker per replica                            |
| Lab queue/receipts/change log                              | Isolated IndexedDB checkpoint store (`virtual-devices`)            |
| Audit events & quota notifications                         | `workspace_audit_events` + `private.dispatch_audit_notification()` |

## 4. Verification Gates

| Gate                                         | Status    | Result                                                        |
| :------------------------------------------- | :-------- | :------------------------------------------------------------ |
| Live Supabase `public.devices` inspection    | `PASS`    | Identified missing `20261231130000_virtual_registry.sql` (P1) |
| `@synclab/web` `typecheck`, ESLint, Prettier | `PASS`    | `0` errors across modified files                              |
| `@synclab/web` `device-studio.test.tsx`      | `PASS`    | `1/1` passed (`axe-core` `0` violations)                      |
| `@synclab/api` `devices.test.ts`             | `PASS`    | `2/2` passed                                                  |
| `pnpm check:docs`                            | `PASS`    | `340` markdown files, `372` internal links, `0` errors        |
| `@synclab/web` Vite production build         | `PASS`    | Built in `34.65s` (pre-existing Rollup circular warning only) |
| Apply `20261231130000_virtual_registry.sql`  | `PASS`    | Applied via Management API, schema reloaded, `0` device advisor lints |
| GitHub push                                  | `SKIP`    | Kept local pending user confirmation                          |
