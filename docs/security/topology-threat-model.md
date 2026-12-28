# SyncLab Topology Threat Model

Companion to [`threat-model.md`](./threat-model.md) (`v0.22.0`, `TM-155`–`TM-162`).

| Threat                                                                     | Mitigation                                                                                                          | Rule / Verification                                      |
| :------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------- |
| Cross-tenant topology layout read/write/import                             | `validateTopologyLayoutImport()`, `NodeSqliteTopologyStore`, Fastify RBAC + 404 concealment, composite PG FKs & RLS | `TOP-012`, `TOP-025`, `topology.test.ts`                 |
| Malicious topology import (prototype keys, non-finite coords, huge graphs) | Strict bounds (`maxNodes: 200`, `maxImportBytes: 128 KiB`, `maxCoordMagnitude: 100k`), `FORBIDDEN_DIFF_KEYS` guard  | `TOP-013`, `core/src/topology/topology.test.ts`          |
| Visualization event flooding / DOM exhaustion                              | `BoundedTrafficEventBuffer` (`maxSize: 150`, dedup, explicit `droppedCount`)                                        | `TOP-017`, `TOP-018`, `topology.test.ts`                 |
| React Flow becoming rogue device registry                                  | Canvas projects Phase 21 `VirtualDeviceRuntimeManager`; drag updates coords only                                    | `TOP-001`–`005`, `network-playground.test.tsx`           |
| Silent DB deletion on node removal                                         | Presentation visibility/layout separated from device stop/retire/delete                                             | `TOP-011`, `topology-architecture.md`                    |
| Credential leak in saved layouts / exports                                 | Layout schema persists `nodeId`, `{x,y}`, `pinned`, `hidden` only — zero tokens/headers/payloads                    | `TOP-014`, `20261228240000_phase22_topology_layouts.sql` |
| Fictional infrastructure misleading operators                              | Only real SyncLab nodes projected; no peer-to-peer links or fake brokers                                            | `TOP-028`, `topology.test.ts`                            |
| Keyboard / fullscreen trap blocking accessibility                          | Non-canvas accessible control table + `Escape` fullscreen exit + reduced-motion static edges                        | `TOP-022`–`024`, `network-playground.test.tsx`           |
