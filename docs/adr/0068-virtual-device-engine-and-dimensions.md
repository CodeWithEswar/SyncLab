# ADR-0068: Virtual Device Engine Placement & Independent State Dimensions

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 21 — Advanced Virtual Device Engine

## Context

Phase 21 introduces multi-device execution, lifecycle management, transport isolation, safe cloning, templates, and restoration while preserving strict package boundaries across the existing 13-project monorepo.

## Decision

1. Place pure, framework-independent virtual device contracts, lifecycle transitions, template validation, transport gate, and `VirtualDeviceRuntimeManager` inside **`@synclab/core/src/devices/`** (matching Phases 16–20).
2. Persist recoverable device registrations and lifecycle audit events via SQLite migration `0015-virtual-device-registry` (`NodeSqliteDeviceRegistryStore`) and backward-compatible PostgreSQL extensions to Phase 06's `public.devices`.
3. Track **seven independent state dimensions** (`registration`, `runtime`, `storage`, `transport`, `reachability`, `synchronization`, `consistency`) instead of a single online/offline boolean (`DEV-010`).
4. Enforce initial conservative resource defaults (`maxRegisteredDevices = 10`, `maxActiveRuntimes = 3`) in the runtime manager (`DEV-027`).

## Consequences

- Running devices can be intentionally isolated without pretending their runtime stopped or their database disappeared.
- Browser-local worker runtimes remain cleanly separated from server registration APIs (which never falsely claim remote control of browser workers).
