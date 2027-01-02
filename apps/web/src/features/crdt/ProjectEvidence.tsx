import { useQuery } from '@tanstack/react-query';
import { LocalReplicaEvidence } from '../devices/LocalReplicaEvidence';
import { Alert, Card, CodeBlock } from '@synclab/ui';

import { useAuth } from '../auth/providers/AuthProvider';

import {
  fetchProjectCollectionOptions,
  formatRelativeTime,
} from '../operation-studio/operations-api';
import type { ProjectCrdtSnapshotDto } from './crdt-api';

interface EvidenceProps {
  accountId: string;
  data: ProjectCrdtSnapshotDto;
  workspaceSlug: string;
  projectSlug: string;
  apiBaseUrl: string;
}

export function ProjectEvidence({
  data,
  accountId,
  workspaceSlug,
  projectSlug,
  apiBaseUrl,
}: EvidenceProps) {
  const { workspaceId, projectId } = data;
  const { getAccessToken } = useAuth();
  const collections = useQuery({
    queryKey: ['crdt-collections', accountId, workspaceId, projectId],
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in to inspect collections.');
      return fetchProjectCollectionOptions(apiBaseUrl, token, workspaceId, projectId, signal);
    },
  });
  return (
    <div className="space-y-3 text-sm [overflow-wrap:anywhere]">
      <Alert
        tone="info"
        title="Read-only observations"
        description="The protocol supports merge previews. Live field replication, pending CRDT outbox entries and per-device convergence evidence are unavailable. Counts cover this snapshot only."
      />
      {data.storageStatus === 'live' && (
        <Card className="space-y-3 p-4">
          <h2 className="font-bold">Project states</h2>
          {data.states.length === 0 && <p>No persisted CRDT states in this project.</p>}
          {data.states.map((st) => (
            <details key={st.recordId}>
              <summary className="cursor-pointer font-mono text-xs">
                {st.crdtType} v{st.crdtVersion} · {st.recordId} · rev {st.authoritativeRevision} ·{' '}
                {formatRelativeTime(st.updatedAt)}
              </summary>
              <CodeBlock
                language="json"
                code={JSON.stringify(
                  {
                    value: st.projectedValue,
                    state: st.internalState,
                    incarnation: st.recordIncarnation,
                    format: st.stateFormatVersion,
                  },
                  null,
                  2,
                )}
              />
            </details>
          ))}
          <details>
            <summary className="cursor-pointer">Replica identities and command receipts</summary>
            <CodeBlock
              language="json"
              code={JSON.stringify({ replicas: data.replicas, receipts: data.receipts }, null, 2)}
            />
          </details>
          <details>
            <summary className="cursor-pointer">Authorized collections</summary>
            <p className="my-2 text-xs">
              Project CRDT states have no collection or field mapping in this schema.
            </p>
            {collections.isError
              ? 'Collections unavailable'
              : collections.isLoading
                ? 'Loading…'
                : collections.data?.map((c) => (
                    <p key={c.id}>
                      {c.name} · {c.id}
                    </p>
                  ))}
          </details>
        </Card>
      )}
      <LocalReplicaEvidence
        accountId={accountId}
        workspaceSlug={workspaceSlug}
        projectSlug={projectSlug}
        workspaceId={workspaceId}
        projectId={projectId}
        table="local_crdt_states"
      />
    </div>
  );
}
