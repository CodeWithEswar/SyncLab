# SyncLab React Integration SDK Architecture

`@synclab/react` (`0.1.0-alpha.1`, `private: true`) is a headless React 19 integration layer over `@synclab/sdk`.

## Module Layout

- `packages/react/src/store.ts` — `createSyncExternalStore()` (`useSyncExternalStore` compatible, reference-counted, immutable cached snapshots, static SSR `getServerSnapshot`) plus the educational selective-subscription model.
- `packages/react/src/provider.tsx` — `SyncProvider` (explicit `external` vs `provider` ownership), `SyncStatus` headless render-prop, and `SyncErrorBoundary`.
- `packages/react/src/hooks.ts` — `useSyncClient`, `useSyncStatus`, `useSyncLifecycle`, `useOfflineState`, `useSyncEvent`, `useSyncActions`, `useCollection`, `useRecord`, `useMutation`, `usePendingOperations`, `useConflicts`, and `REACT_HOOK_REGISTRY`.

## Related Documents

- [Governance Reference (`RCT-001`–`030`)](../../.agents/skills/synclab-engineering/references/react-sdk-architecture.md)
- [React SDK Threat Model](../security/react-sdk-threat-model.md)
- [ADR-0105](../adr/0105-react-external-store-and-headless-sdk.md)
- [ADR-0106](../adr/0106-provider-ownership-and-strict-mode.md)
- [ADR-0107](../adr/0107-mutation-hooks-and-error-boundaries.md)
