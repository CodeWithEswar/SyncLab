import { useNavigate, useParams } from 'react-router';
import { Button, Icon, Skeleton } from '@synclab/ui';
import { roleHasPermission } from '@synclab/permissions';
import { PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { ProjectGridCard } from '../projects/ProjectCards';
import { RequestFailure } from './RequestFailure';
import { ActivityTimelineSkeleton, WorkspaceActivityTimeline } from './WorkspaceActivityTimeline';
import {
  WorkspaceDetailsLoading,
  WorkspaceDetailsShell,
  WorkspaceEmptyPanel,
  WorkspaceMetricCard,
  WorkspaceSectionHeader,
} from './WorkspaceDetailsShell';
import {
  WorkspaceAuthRequiredView,
  useAuditEventsQuery,
  useMembersQuery,
  useProjectsQuery,
  useWorkspaceQuery,
} from './useWorkspaceQueries';

const ROLE_LABELS: Readonly<Record<string, string>> = {
  owner: 'Owner',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

export default function WorkspaceOverviewPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const navigate = useNavigate();
  const { accessMode } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const projectsQuery = useProjectsQuery(workspace?.id);
  const canReadAudit = Boolean(workspace && roleHasPermission(workspace.role, 'audit:read'));
  const auditQuery = useAuditEventsQuery(workspace?.id, canReadAudit);
  const membersQuery = useMembersQuery(workspace?.id);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Workspace" />;
  }

  if (workspaceQuery.isLoading) {
    return <WorkspaceDetailsLoading />;
  }

  if (workspaceQuery.isError || !workspace) {
    return (
      <PageLayout variant="full" className="gap-4 px-3 py-4 sm:px-6">
        <RequestFailure
          error={workspaceQuery.error}
          retry={() => void workspaceQuery.refetch()}
          busy={workspaceQuery.isFetching}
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
  const recentProjects = projects.slice(0, 4);
  const recentAudit = (auditQuery.data ?? []).slice(0, 5);
  const members = membersQuery.data ?? [];
  const base = `/w/${encodeURIComponent(workspace.slug)}`;
  const canCreateProject =
    workspace.status === 'active' && roleHasPermission(workspace.role, 'project:create');

  return (
    <WorkspaceDetailsShell workspace={workspace} active="overview">
      {/* Actual workspace description only when set */}
      {workspace.description?.trim() ? (
        <p className="max-w-3xl text-sm leading-relaxed text-[var(--foreground-muted)]">
          {workspace.description.trim()}
        </p>
      ) : null}

      {/* Four compact operational metric cards (zero implementation filler) */}
      <div className="grid grid-cols-2 gap-3 @3xl/wsd:grid-cols-4">
        <WorkspaceMetricCard
          label="Projects"
          value={projectsQuery.isLoading ? '—' : workspace.projectCount}
          hint={projectsQuery.isLoading ? undefined : `${activeProjects.length} active`}
          icon="folder"
        />
        <WorkspaceMetricCard
          label="Members"
          value={workspace.memberCount}
          hint={workspace.memberCount === 1 ? 'Active member' : 'Active members'}
          icon="user"
        />
        <WorkspaceMetricCard
          label="Workspace type"
          value={workspace.type === 'team' ? 'Team' : 'Personal'}
          hint={workspace.type === 'team' ? 'Collaborative' : 'Single owner'}
          icon="layers"
        />
        <WorkspaceMetricCard
          label="Your role"
          value={ROLE_LABELS[workspace.role] ?? workspace.role}
          hint={workspace.status === 'active' ? 'Active access' : 'Read-only'}
          icon="shield"
        />
      </div>

      {/* Projects summary */}
      <section aria-label="Projects summary" className="flex min-w-0 flex-col gap-3">
        <WorkspaceSectionHeader
          title="Projects"
          count={projectsQuery.isLoading ? undefined : String(projects.length)}
          actions={
            projects.length > 4 ? (
              <Button
                size="compact"
                variant="ghost"
                onClick={() => void navigate(`${base}/projects`)}
                trailingIcon={<Icon name="arrowRight" size={13} />}
              >
                View all
              </Button>
            ) : null
          }
        />

        {projectsQuery.isLoading ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[140px] rounded-[var(--radius-card)]" />
            ))}
          </div>
        ) : projectsQuery.isError ? (
          <RequestFailure
            error={projectsQuery.error}
            retry={() => void projectsQuery.refetch()}
            busy={projectsQuery.isFetching}
          />
        ) : projects.length === 0 ? (
          <WorkspaceEmptyPanel
            icon="folder"
            title="No projects yet"
            description="Create a project to organize your engineering resources."
            action={
              canCreateProject ? (
                <Button
                  size="sm"
                  leadingIcon={<Icon name="add" size={14} />}
                  onClick={() => void navigate(`${base}/projects?new=1`)}
                >
                  New project
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3">
            {recentProjects.map((project) => (
              <ProjectGridCard
                key={project.id}
                workspaceSlug={workspace.slug}
                workspaceStatus={workspace.status}
                role={workspace.role}
                project={project}
              />
            ))}
          </div>
        )}
      </section>

      {/* Recent activity timeline */}
      {canReadAudit ? (
        <section aria-label="Recent activity" className="flex min-w-0 flex-col gap-3">
          <WorkspaceSectionHeader
            title="Recent activity"
            actions={
              <Button
                size="compact"
                variant="ghost"
                onClick={() => void navigate(`${base}/activity`)}
                trailingIcon={<Icon name="arrowRight" size={13} />}
              >
                View all activity
              </Button>
            }
          />

          <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
            {auditQuery.isLoading ? (
              <ActivityTimelineSkeleton rows={3} />
            ) : auditQuery.isError ? (
              <RequestFailure
                error={auditQuery.error}
                retry={() => void auditQuery.refetch()}
                busy={auditQuery.isFetching}
              />
            ) : recentAudit.length === 0 ? (
              <p className="text-xs text-[var(--foreground-muted)]">
                No activity events recorded yet.
              </p>
            ) : (
              <WorkspaceActivityTimeline events={recentAudit} members={members} compact />
            )}
          </div>
        </section>
      ) : null}
    </WorkspaceDetailsShell>
  );
}
