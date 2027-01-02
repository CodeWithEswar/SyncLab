import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { deriveDatabaseId } from '@synclab/storage-contracts';
import { Button, Card, CodeBlock } from '@synclab/ui';
import { useLocalDatabase } from '../../lib/sqlite/useLocalDatabase';
import { useReplicaPicker } from './ReplicaPicker';

interface EvidenceProps {
  accountId: string;
  workspaceId: string;
  projectId: string;
  workspaceSlug: string;
  projectSlug: string;
  table: 'local_crdt_states' | 'local_replica_clocks';
}

export function LocalReplicaEvidence(props: EvidenceProps) {
  const { workspaceSlug, projectSlug, workspaceId, projectId, accountId } = props;
  const replica = useReplicaPicker({ workspaceSlug, projectSlug, cloud: true });
  const selected = replica.selected?.identity;
  const supported =
    !replica.blocked &&
    (!selected || (selected.workspaceId === workspaceId && selected.projectId === projectId));
  return (
    <div className="space-y-3">
      {replica.picker}
      {supported && (
        <LocalRows
          key={[accountId, workspaceId, projectId, replica.deviceId].join('/')}
          {...props}
          deviceId={replica.deviceId}
        />
      )}
    </div>
  );
}

function LocalRows({
  accountId,
  workspaceId,
  projectId,
  deviceId,
  table,
}: EvidenceProps & { deviceId: string }) {
  const scope = useMemo(
    () => ({ accountId, workspaceId, projectId, deviceId, isGuest: false }),
    [accountId, workspaceId, projectId, deviceId],
  );
  const databaseId = deriveDatabaseId(scope);
  const db = useLocalDatabase({ databaseId, scope, autoOpen: false });
  const query = useQuery({
    queryKey: ['local-observations', accountId, workspaceId, projectId, databaseId, table],
    enabled: db.status === 'ready',
    gcTime: 0,
    queryFn: async () => {
      const page = await db.loadTableRows(table, 50, 0);
      if (
        !page ||
        (table === 'local_crdt_states' &&
          page.rows.some(
            (row) => row['workspace_id'] !== workspaceId || row['project_id'] !== projectId,
          ))
      )
        throw new Error('Cannot verify local state scope.');
      return page;
    },
  });
  return (
    <Card className="min-w-0 space-y-2 p-4">
      <h2 className="text-sm font-bold">
        {table === 'local_crdt_states' ? 'CRDT states' : 'Replica clocks'} on this browser
      </h2>
      <p className="text-xs">
        Opening a local replica may initialize its SQLite database here. Remote device storage is
        inaccessible.
      </p>
      {db.status !== 'ready' ? (
        <Button
          size="sm"
          loading={db.status === 'initializing'}
          loadingText="Opening…"
          onClick={() => void db.openDatabase(false)}
        >
          Open local database
        </Button>
      ) : (
        <>
          <Button
            size="sm"
            variant="secondary"
            loading={query.isFetching}
            loadingText="Reading…"
            onClick={() => void query.refetch()}
          >
            Refresh local rows
          </Button>
          {query.isError ? (
            <p role="alert">Local observations unavailable</p>
          ) : (
            query.data && (
              <>
                <p className="text-xs">
                  Showing {query.data.rows.length} of {query.data.totalCount} rows
                </p>
                {query.data.rows.length > 0 && (
                  <CodeBlock language="json" code={JSON.stringify(query.data.rows, null, 2)} />
                )}
              </>
            )
          )}
        </>
      )}
      {db.errorMessage && <p role="alert">{db.errorMessage}</p>}
    </Card>
  );
}
