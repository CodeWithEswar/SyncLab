import { SyncProvider, useCollection, useSyncStatus } from '@synclab/react';
import type { SyncClient } from '@synclab/sdk';

function Tasks() {
  const pending = useSyncStatus((state) => state.pendingCount);
  const { records, isLoading, error } = useCollection('tasks');
  if (error) return <p>Unable to read local tasks.</p>;
  return (
    <p>
      {isLoading ? 'Loading…' : records.length + ' tasks'} · {pending} pending
    </p>
  );
}
export function TaskView({ client }: { client: SyncClient }) {
  return (
    <SyncProvider client={client} ownership="external" autoInitialize>
      <Tasks />
    </SyncProvider>
  );
}
