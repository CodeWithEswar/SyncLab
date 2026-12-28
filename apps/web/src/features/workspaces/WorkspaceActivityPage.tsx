import { useParams } from 'react-router';
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Timestamp,
} from '@synclab/ui';
import { roleHasPermission } from '@synclab/permissions';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RoleBadge } from '../permissions/PermissionGate';
import {
  WorkspaceAuthRequiredView,
  WorkspaceSubnav,
  useAuditEventsQuery,
  useWorkspaceQuery,
} from './useWorkspaceQueries';

export default function WorkspaceActivityPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const { accessMode } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const canReadAudit = Boolean(workspace && roleHasPermission(workspace.role, 'audit:read'));
  const auditQuery = useAuditEventsQuery(workspace?.id, canReadAudit);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Workspace activity" />;
  }

  if (workspaceQuery.isLoading) {
    return (
      <PageLayout variant="wide">
        <LoadingState label="Loading workspace…" />
      </PageLayout>
    );
  }

  if (workspaceQuery.isError || !workspace) {
    return (
      <PageLayout variant="wide">
        <ErrorState
          titleAs="h1"
          title="Workspace unavailable"
          description="This workspace does not exist or you do not have access."
          onRetry={() => void workspaceQuery.refetch()}
        />
      </PageLayout>
    );
  }

  const events = auditQuery.data ?? [];

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Activity & audit log"
        description="Append-only record of workspace lifecycle, membership, invitation, and project events."
        status={<RoleBadge role={workspace.role} />}
        tabs={
          <WorkspaceSubnav
            workspaceSlug={workspace.slug}
            role={workspace.role}
            workspaceType={workspace.type}
            active="activity"
          />
        }
      />

      {!canReadAudit ? (
        <EmptyState
          titleAs="h2"
          icon="shield"
          title="Restricted to owners and admins"
          description="Your current role cannot read workspace security audit events."
        />
      ) : auditQuery.isLoading ? (
        <LoadingState label="Loading audit events…" />
      ) : auditQuery.isError ? (
        <ErrorState
          titleAs="h2"
          title="Unable to load activity"
          description="Check API connectivity and try again."
          onRetry={() => void auditQuery.refetch()}
        />
      ) : events.length === 0 ? (
        <EmptyState
          titleAs="h2"
          icon="clock"
          title="No audit events yet"
          description="Workspace mutations and lifecycle transitions will appear here automatically."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Timestamp</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Resource</TableHead>
              <TableHead>Outcome</TableHead>
              <TableHead>Request ID</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {events.map((event) => (
              <TableRow key={event.id}>
                <TableCell className="whitespace-nowrap">
                  <Timestamp value={event.createdAt} />
                </TableCell>
                <TableCell className="font-mono text-xs text-[var(--foreground)]">
                  {event.action}
                </TableCell>
                <TableCell className="font-mono text-xs capitalize">{event.resourceType}</TableCell>
                <TableCell>
                  <Badge
                    tone={
                      event.outcome === 'success'
                        ? 'success'
                        : event.outcome === 'denied'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {event.outcome}
                  </Badge>
                </TableCell>
                <TableCell className="font-mono text-xs text-[var(--foreground-subtle)]">
                  {event.requestId.slice(0, 12)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </PageLayout>
  );
}
