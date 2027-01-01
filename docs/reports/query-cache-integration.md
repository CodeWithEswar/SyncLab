# Query Cache & Reactive Integration Report (`RT-04`–`RT-10`)

## Centralized Modules

- Query key factory: [query-keys.ts](../../apps/web/src/lib/realtime/query-keys.ts)
- Event-to-query invalidation registry: [invalidation-registry.ts](../../apps/web/src/lib/realtime/invalidation-registry.ts)
- Shared connection state store: [connection-store.ts](../../apps/web/src/lib/realtime/connection-store.ts)
- Cross-tab bus (`BroadcastChannel`): [cross-tab-bus.ts](../../apps/web/src/lib/realtime/cross-tab-bus.ts)
- Shared singleton Realtime Hub: [realtime-hub.ts](../../apps/web/src/lib/realtime/realtime-hub.ts)
- React scope hooks: [useRealtimeSync.ts](../../apps/web/src/lib/realtime/useRealtimeSync.ts)

## Integrated Consumers

| Module                      | Integration                                                                                                                                                          |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ApplicationShell.tsx`      | Mounts `useGlobalRealtimeSync(config)` once for user scope, cross-tab bus, visibility/online reconciliation.                                                         |
| `App.tsx`                   | Tears down all active Realtime channels alongside `queryClient.clear()` on identity switch.                                                                          |
| `AuthProvider.tsx`          | Broadcasts token-free `auth.session.changed` on sign-out so sibling tabs clear isolated caches immediately.                                                          |
| `useNotifications.ts`       | Shares the single ref-counted `user:<userId>` channel and `crossTabBus`; keeps optimistic patch/rollback intact.                                                     |
| `WorkspaceDetailsShell.tsx` | Mounts ref-counted `useWorkspaceRealtimeScope(config, workspace.id)`.                                                                                                |
| `ProjectDetailsShell.tsx`   | Mounts ref-counted `useProjectRealtimeScope(config, workspace.id, project.id)`.                                                                                      |
| `useWorkspaceQueries.tsx`   | Uses centralized `queryKeys` factory across all workspace/project/member/invitation/audit hooks.                                                                     |
| `devices/registry.ts`       | Publishes cross-tab `device.registered` / `device.updated` and uses centralized `queryKeys`.                                                                         |
| `DataFoundationPage.tsx`    | Uses centralized `queryKeys` and publishes cross-tab `collection.changed`.                                                                                           |
| `PushSyncLiveView.tsx`      | Uses centralized `queryKeys`, registers coalesced `realtimeHub.onSyncWakeup(...)` listener, and publishes cross-tab `sync.receipt.committed` after live push commit. |

## Sync Protocol Separation

Realtime `change_log` events wake `RealtimeWakeupCoalescer` (`@synclab/core`, `150ms` debounce) and trigger targeted query invalidation. They **never** write SQLite records directly or mark outbox operations acknowledged.
