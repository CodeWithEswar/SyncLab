import { useEffect, useMemo } from 'react';
import { deriveDatabaseId, type LocalDatabaseScope } from '@synclab/storage-contracts';
import { useLocalDatabase } from '../../lib/sqlite/useLocalDatabase';
export interface Observation {
  status: string;
  mode?: string | undefined;
  schema?: number | undefined;
  pending?: number | undefined;
  records?: number | undefined;
  states?: Readonly<Record<string, number>> | undefined;
  checkpoints?: number | undefined;
  receipts?: number | undefined;
  error?: string | undefined;
}
export function ReplicaStorage({
  accountId,
  workspaceId,
  projectId,
  deviceId,
  isGuest,
  onChange,
}: LocalDatabaseScope & { onChange: (id: string, state: Observation) => void }) {
  const scope = useMemo(
    () => ({ accountId, workspaceId, projectId, deviceId, isGuest }),
    [accountId, workspaceId, projectId, deviceId, isGuest],
  );
  const { status, persistenceMode, diagnostics, tableCounts, errorMessage } = useLocalDatabase({
    scope,
    databaseId: deriveDatabaseId(scope),
    autoOpen: true,
  });
  useEffect(() => {
    onChange(deviceId, {
      status: status === 'idle' ? 'unavailable' : status,
      mode: persistenceMode ?? undefined,
      schema: diagnostics?.schemaVersion,
      pending: diagnostics?.pendingOperations,
      records: diagnostics?.recordCount,
      states: diagnostics?.queueStates,
      checkpoints: tableCounts?.['local_sync_checkpoints'],
      receipts: tableCounts?.['local_operation_receipts'],
      error: errorMessage ?? undefined,
    });
  }, [status, persistenceMode, diagnostics, tableCounts, errorMessage, deviceId, onChange]);
  return null;
}
