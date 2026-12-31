import type { ReactNode } from 'react';
import { useLocation, useParams } from 'react-router';
import { PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RequestFailure } from '../workspaces/RequestFailure';
import { WorkspaceDetailsLoading } from '../workspaces/WorkspaceDetailsShell';
import {
  WorkspaceAuthRequiredView,
  useProjectQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import { ProjectDetailsShell, type ProjectNavTab } from './ProjectDetailsShell';

export interface ProjectStudioHostProps {
  readonly title: string;
  readonly tab?: ProjectNavTab | undefined;
  readonly children: ReactNode;
}

/**
 * Renders engineering studio pages inside the active workspace + project shell
 * when accessed under `/w/:workspaceSlug/p/:projectSlug/*`, matching the native
 * headerless project tab layout of `Push sync`, `Queues`, and `Local storage`.
 */
export function ProjectStudioHost({ title, tab = 'studio', children }: ProjectStudioHostProps) {
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug: string;
    projectSlug: string;
  }>();
  const location = useLocation();
  const { accessMode } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const projectQuery = useProjectQuery(workspace?.id, projectSlug);
  const project = projectQuery.data;

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title={title} />;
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
      active={tab}
      extraTab={
        tab === 'studio'
          ? {
              id: 'studio',
              label: title,
              to: location.pathname,
            }
          : undefined
      }
    >
      <div className="min-w-0 [&>*]:mx-0 [&>*]:max-w-none [&>*]:gap-4 [&>*]:p-0 [&_[data-slot=page-header]]:hidden">
        {children}
      </div>
    </ProjectDetailsShell>
  );
}
