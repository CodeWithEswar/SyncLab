# ADR-0076: Virtual Clock & Device Clock Offset Separation from Auth Time

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 23 — Network Failure Injection Engine

## Context

Overriding global `Date.now()` to simulate device clock skew or virtual time breaks JWT expiry verification, server commit timestamps, and browser scheduling libraries.

## Decision

1. Never mutate global `Date.now()` in production code.
2. Compute skewed device wall time strictly through `NetworkFailureEngine.getSimulatedDeviceWallTimeMs(deviceId, trustedWallTimeMs)` (`NET-015`, `NET-016`).
3. Enforce bounded offsets (`±24 hours`) and keep `VirtualClockScheduler` strictly monotonic during forward execution (historical replay belongs to Phase 28).

## Consequences

- Authentication expiration and authoritative timestamps always stay anchored to trusted real time.
- Phase 16 HLC skew anomaly guards remain genuinely exercised under skewed device conditions.
