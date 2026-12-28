# ADR-0069: Device-Scoped Transport Gate vs Global Browser Offline Mode

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 21 — Advanced Virtual Device Engine

## Context

Multi-device simulation requires isolating a single replica (e.g., Device Beta) while sibling replicas (Alpha, Gamma) continue communicating with the authoritative server. Modifying browser-global network state or relying on `navigator.onLine` breaks isolation across devices.

## Decision

1. Wrap each device's synchronization pipeline with an independent **`DeviceTransportGate`** (`enabled` | `isolated`) (`DEV-020`).
2. When isolated before dispatch, reject immediately with `isolated_before_dispatch` and `possiblyDispatched: false` (never fabricating a `200 OK`).
3. When isolated mid-flight, abort via `AbortController` and return `isolated_in_flight` with `possiblyDispatched: true`, requiring Phase 13 receipt lookup or safe replay with preserved original operation IDs (`DEV-021`, `DEV-022`).
4. Leave Phase 23 fault injection (latency, packet loss, duplication, reordering) as a clean composable layer outside `DeviceTransportGate`.

## Consequences

- Sibling devices remain completely unaffected when one device is isolated.
- Uncertain delivery outcomes are never silently discarded or falsely treated as rolled back.
