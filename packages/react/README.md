# `@synclab/react`

> **Reactive interfaces. Reliable synchronization.**

Headless React 19 integration layer over `@synclab/sdk` (`0.1.0-alpha.1`, `private: true` — **not yet published to npm**).

## Quick Start

```tsx
import { SyncProvider, useCollection, useSyncStatus } from '@synclab/react';

export function App({ client }) {
  return (
    <SyncProvider client={client} ownership="external">
      <PendingBadge />
      <TaskList />
    </SyncProvider>
  );
}

function PendingBadge() {
  const pending = useSyncStatus((s) => s.pendingCount);
  return <span>{pending} pending</span>;
}
```

## Notes

- Declares `react` (`^19.0.0`) strictly as a `peerDependency`; zero Tailwind or UI kit coupling.
- `SyncProvider` defaults to `ownership="external"` so React StrictMode remounts never dispose caller-owned clients.
- React Native compatibility requires separate verified native storage adapters.
