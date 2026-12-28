# SyncLab Virtual Device Threat Model

Companion to [`threat-model.md`](./threat-model.md) (`v0.21.0`, `TM-147`–`TM-154`).

| Threat                                           | Mitigation                                                                                              | Rule / Verification                                               |
| :----------------------------------------------- | :------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------- |
| Device identity spoofing / name collision        | Secure random `deviceId`, `replicaId`, `incarnationId`; display names never used as security identities | `DEV-001`, `DEV-002`, `devices.test.ts`                           |
| Cross-device mutable state leakage               | Independent SQLite DBs, outboxes, checkpoints, and transport gates per device                           | `DEV-003`–`DEV-007`, `multi-device-isolation.integration.test.ts` |
| Unsafe DB cloning duplicating causal identity    | `cloneDevice()` allocates fresh identities and strips pending ops, receipts, and leases                 | `DEV-009`, `devices.test.ts`                                      |
| Secret/credential leak via device templates      | `validateDeviceTemplate()` rejects tokens, passwords, live IDs, checkpoints, and file paths             | `DEV-033`, `DEV-034`, `devices.test.ts`                           |
| Stale runtime generation mutating active state   | `restart()` increments `executionGeneration`; `recordObservedMetrics()` drops stale writes              | `DEV-023`, `devices.test.ts`                                      |
| Silent data loss on retirement or stop           | `stop()` preserves DB; `retireDevice()` blocks unsynchronized work without explicit ack                 | `DEV-019`, `DEV-025`, `DEV-026`                                   |
| Device quota / worker exhaustion                 | `maxRegisteredDevices = 10`, `maxActiveRuntimes = 3` enforced on register/start                         | `DEV-027`, `devices.test.ts`                                      |
| Cross-tenant device access / fake remote control | Fastify RBAC + 404 concealment; diagnostics endpoint honestly returns `503` for browser-local workers   | `DEV-012`–`014`, `apps/api/src/__tests__/devices.test.ts`         |
