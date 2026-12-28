# React Integration SDK Security Threat Model

- **Phase:** 33 — React Integration SDK
- **Master Threat Register:** [threat-model.md](./threat-model.md) (`TM-245`–`TM-252`)

| ID       | Threat                                                 | Severity | Control                                                                                             | Verification                               |
| :------- | :----------------------------------------------------- | :------: | :-------------------------------------------------------------------------------------------------- | :----------------------------------------- |
| `TM-245` | Context broadcasting credentials or sensitive payloads |    P0    | Context holds only `{ client, store, ownership }`; zero tokens stored (`RCT-020`)                   | `packages/react/src/provider.tsx`          |
| `TM-246` | Cross-client state leak between providers              |    P0    | Per-provider `createSyncExternalStore(client)` instance keyed to `client` identity (`RCT-010`)      | `react-sdk.test.tsx` (multi-client)        |
| `TM-247` | StrictMode double-dispose or duplicate mutations       |    P1    | Default `ownership="external"`, cancelled effect guard, in-flight ref guard (`RCT-007`)             | `react-sdk.test.tsx`                       |
| `TM-248` | Torn snapshots / render-time side effects              |    P1    | `useSyncExternalStore` with cached immutable snapshots (`RCT-006`, `008`)                           | `react-sdk.test.tsx`                       |
| `TM-249` | SSR browser-global crash or leaked client state        |    P1    | Static `SERVER_SYNC_SNAPSHOT` zero-global `getServerSnapshot()` (`RCT-023`)                         | `react-sdk.test.tsx`                       |
| `TM-250` | Error boundary reset wiping pending offline ops        |    P1    | `SyncErrorBoundary.reset()` clears only component error state                                       | `react-sdk.test.tsx`                       |
| `TM-251` | Duplicate React bundled in consumer apps               |    P1    | `react` declared strictly as `peerDependencies` (`^19.0.0`)                                         | `packages/react/package.json` & `npm pack` |
| `TM-252` | Accidental npm publish or tarball secret leak          |    P0    | `private: true`, `"files": ["dist", "README.md"]`, verified `npm pack --dry-run` (`RCT-028`, `029`) | `npm pack --dry-run`                       |
