import { useNavigate, useParams } from 'react-router';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PanelBody,
  PanelHeader,
  StatCard,
  Timestamp,
} from '@synclab/ui';
import { roleHasPermission } from '@synclab/permissions';
import {
  ContentGrid,
  ContentPanel,
  PageHeader,
  PageLayout,
  PageSection,
  SectionHeader,
} from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RoleBadge } from '../permissions/PermissionGate';
import {
  WorkspaceAuthRequiredView,
  WorkspaceSubnav,
  useAuditEventsQuery,
  useProjectsQuery,
  useWorkspaceQuery,
} from './useWorkspaceQueries';

export default function WorkspaceOverviewPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const navigate = useNavigate();
  const { accessMode } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const projectsQuery = useProjectsQuery(workspace?.id);
  const canReadAudit = Boolean(workspace && roleHasPermission(workspace.role, 'audit:read'));
  const auditQuery = useAuditEventsQuery(workspace?.id, canReadAudit);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Workspace" />;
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
          description="This workspace does not exist or you do not have access to view it."
          onRetry={() => void workspaceQuery.refetch()}
        />
        <div>
          <Button variant="outline" size="sm" onClick={() => void navigate('/workspaces')}>
            Back to workspaces
          </Button>
        </div>
      </PageLayout>
    );
  }

  const projects = projectsQuery.data ?? [];
  const activeProjects = projects.filter((p) => p.status === 'active');
  const recentAudit = (auditQuery.data ?? []).slice(0, 5);
  const base = `/w/${encodeURIComponent(workspace.slug)}`;

  return (
    <PageLayout variant="wide">
      <PageHeader
        title={workspace.name}
        description={workspace.description ?? 'No workspace description provided.'}
        status={
          <div className="flex flex-wrap items-center gap-2">
            <RoleBadge role={workspace.role} />
            <Badge tone="outline" className="capitalize">
              {workspace.type}
            </Badge>
            {workspace.status !== 'active' ? (
              <Badge tone="warning" className="capitalize">
                {workspace.status.replace('_', ' ')}
              </Badge>
            ) : null}
          </div>
        }
        metadata={
          <span className="font-mono text-xs text-[var(--foreground-subtle)]">
            /{workspace.slug}
          </span>
        }
        actions={
          roleHasPermission(workspace.role, 'project:create') && workspace.status === 'active' ? (
            <Button
              size="sm"
              leadingIcon={<Icon name="add" size={14} />}
              onClick={() => void navigate(`${base}/projects`)}
            >
              Manage projects
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => void navigate(`${base}/projects`)}>
              View projects
            </Button>
          )
        }
        tabs={
          <WorkspaceSubnav
            workspaceSlug={workspace.slug}
            role={workspace.role}
            workspaceType={workspace.type}
            active="overview"
          />
        }
      />

      {workspace.status !== 'active' ? (
        <Alert
          tone="warning"
          title="Workspace is read-only"
          description="This workspace is archived. Restore it in Settings before creating or modifying projects and memberships."
        />
      ) : null}

      <ContentGrid minItemWidth="13rem">
        <StatCard
          label="Projects"
          value={workspace.projectCount}
          hint={`${activeProjects.length} active`}
        />
        <StatCard label="Members" value={workspace.memberCount} hint="Active memberships" />
        <StatCard
          label="Workspace type"
          value={workspace.type === 'team' ? 'Team' : 'Personal'}
          hint={
            workspace.type === 'team'
              ? 'Invitations & ownership transfer enabled'
              : 'Single-owner workspace'
          }
        />
        <StatCard label="Your role" value={workspace.role} hint="Enforced server-side & via RLS" />
      </ContentGrid>

      <PageSection>
        <SectionHeader
          title="Projects"
          description="Engineering resources inside this workspace."
          actions={
            <Button
              size="compact"
              variant="outline"
              onClick={() => void navigate(`${base}/projects`)}
            >
              View all
            </Button>
          }
        />
        {projectsQuery.isLoading ? (
          <LoadingState label="Loading projects…" />
        ) : projects.length === 0 ? (
          <EmptyState
            titleAs="h3"
            icon="database"
            title="No projects yet"
            description="Create a project to organize future virtual devices, datasets, and simulations."
            primaryAction={
              roleHasPermission(workspace.role, 'project:create') &&
              workspace.status === 'active' ? (
                <Button size="sm" onClick={() => void navigate(`${base}/projects`)}>
                  Open projects
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ContentGrid minItemWidth="18rem">
            {projects.slice(0, 6).map((project) => (
              <Card key={project.id} className="flex flex-col">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="truncate">{project.name}</CardTitle>
                    <Badge tone={project.status === 'active' ? 'success' : 'warning'}>
                      {project.status}
                    </Badge>
                  </div>
                  <CardDescription className="line-clamp-2">
                    {project.description ?? 'No description provided.'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="mt-auto flex items-center justify-between gap-2 pt-0">
                  <span className="font-mono text-xs text-[var(--foreground-subtle)]">
                    /{project.slug}
                  </span>
                  <Button
                    size="compact"
                    variant="outline"
                    onClick={() => void navigate(`${base}/p/${encodeURIComponent(project.slug)}`)}
                  >
                    Open
                  </Button>
                </CardContent>
              </Card>
            ))}
          </ContentGrid>
        )}
      </PageSection>

      {canReadAudit ? (
        <PageSection>
          <SectionHeader
            title="Recent audit events"
            description="Immutable workspace governance and lifecycle activity."
            actions={
              <Button
                size="compact"
                variant="outline"
                onClick={() => void navigate(`${base}/activity`)}
              >
                Full activity
              </Button>
            }
          />
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">Latest events</span>
            </PanelHeader>
            <PanelBody>
              {auditQuery.isLoading ? (
                <LoadingState label="Loading activity…" />
              ) : recentAudit.length === 0 ? (
                <p className="text-xs text-[var(--foreground-muted)]">
                  No audit events recorded yet.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border)]">
                  {recentAudit.map((event) => (
                    <li
                      key={event.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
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
                        <span className="truncate font-mono text-[var(--foreground)]">
                          {event.action}
                        </span>
                      </div>
                      <Timestamp
                        value={event.createdAt}
                        className="text-[var(--foreground-subtle)]"
                      />
                    </li>
                  ))}
                </ul>
              )}
            </PanelBody>
          </ContentPanel>
        </PageSection>
      ) : null}
    </PageLayout>
  );
}
