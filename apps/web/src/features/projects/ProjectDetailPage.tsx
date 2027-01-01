import { useCallback } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { Alert } from '@synclab/ui';
import { PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RequestFailure } from '../workspaces/RequestFailure';
import { WorkspaceDetailsLoading } from '../workspaces/WorkspaceDetailsShell';
import {
  WorkspaceAuthRequiredView,
  useProjectQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import { ProjectDetailsShell } from './ProjectDetailsShell';
import { ProjectOverviewPanel } from './ProjectOverviewPanel';
import { parseSettingsSection, type ProjectSettingsSectionId } from './settings/settings-registry';

export default function ProjectDetailPage({
  mode = 'overview',
}: {
  readonly mode?: 'overview' | 'settings';
}) {
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug: string;
    projectSlug: string;
  }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { accessMode } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const projectQuery = useProjectQuery(workspace?.id, projectSlug);
  const project = projectQuery.data;

  const isSettingsRoute = mode === 'settings';
  const activeSection = parseSettingsSection(searchParams.get('section'));

  const handleSettingsOpenChange = useCallback(
    (open: boolean) => {
      if (!open && isSettingsRoute && workspaceSlug && projectSlug) {
        void navigate(
          `/w/${encodeURIComponent(workspaceSlug)}/p/${encodeURIComponent(projectSlug)}`,
        );
      }
    },
    [isSettingsRoute, navigate, projectSlug, workspaceSlug],
  );

  const handleSettingsSectionChange = useCallback(
    (section: ProjectSettingsSectionId) => {
      const next = new URLSearchParams(searchParams);
      if (section === 'general') {
        next.delete('section');
      } else {
        next.set('section', section);
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Project" />;
  }

  if (workspaceQuery.isLoading || projectQuery.isLoading) {
    return <WorkspaceDetailsLoading />;
  }

  if (workspaceQuery.isError || !workspace || projectQuery.isError || !project) {
    return (
      <PageLayout variant="full" className="gap-4 px-3 py-4 sm:px-6">
        {workspaceQuery.isError ? (
          <RequestFailure
            error={workspaceQuery.error}
            retry={() => void workspaceQuery.refetch()}
            busy={workspaceQuery.isFetching}
          />
        ) : (
          <RequestFailure
            error={projectQuery.error}
            retry={() => void projectQuery.refetch()}
            busy={projectQuery.isFetching}
          />
        )}
      </PageLayout>
    );
  }

  return (
    <ProjectDetailsShell
      workspace={workspace}
      project={project}
      active={isSettingsRoute ? 'overview' : mode}
      {...(isSettingsRoute
        ? {
            settingsOpen: true,
            onSettingsOpenChange: handleSettingsOpenChange,
            settingsSection: activeSection,
            onSettingsSectionChange: handleSettingsSectionChange,
          }
        : {})}
    >
      {project.status === 'archived' ? (
        <Alert
          tone="warning"
          title="Project is archived"
          description="Engineering mutations are disabled until an owner or admin restores this project."
        />
      ) : null}

      <ProjectOverviewPanel workspace={workspace} project={project} />
    </ProjectDetailsShell>
  );
}
