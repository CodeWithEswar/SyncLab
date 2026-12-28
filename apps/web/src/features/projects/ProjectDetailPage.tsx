import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams } from 'react-router';
import {
  Alert,
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  Badge,
  Button,
  ErrorState,
  FieldError,
  FieldLabel,
  FormField,
  Input,
  KeyValueList,
  LoadingState,
  PanelBody,
  PanelHeader,
  Textarea,
  Timestamp,
  useToast,
} from '@synclab/ui';
import { roleHasPermission } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import {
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
  useProjectQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import { ApiClientError, apiRequest } from '../workspaces/workspace-api';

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
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const projectQuery = useProjectQuery(workspace?.id, projectSlug);
  const project = projectQuery.data;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (project) {
      setName(project.name);
      setDescription(project.description ?? '');
    }
  }, [project]);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Project" />;
  }

  if (workspaceQuery.isLoading || projectQuery.isLoading) {
    return (
      <PageLayout variant="standard">
        <LoadingState label="Loading project…" />
      </PageLayout>
    );
  }

  if (workspaceQuery.isError || !workspace || projectQuery.isError || !project) {
    return (
      <PageLayout variant="standard">
        <ErrorState
          titleAs="h1"
          title="Project unavailable"
          description="This project does not exist or you do not have access to view it."
          onRetry={() => void projectQuery.refetch()}
        />
      </PageLayout>
    );
  }

  const base = `/w/${encodeURIComponent(workspace.slug)}`;
  const projectBase = `${base}/p/${encodeURIComponent(project.slug)}`;
  const isWritable = workspace.status === 'active' && project.status === 'active';
  const canUpdate = isWritable && roleHasPermission(workspace.role, 'project:update');
  const canArchive = isWritable && roleHasPermission(workspace.role, 'project:archive');
  const canRestore =
    workspace.status === 'active' &&
    project.status === 'archived' &&
    roleHasPermission(workspace.role, 'project:restore');
  const canDelete =
    workspace.status === 'active' && roleHasPermission(workspace.role, 'project:delete');

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['projects', identity?.userId, workspace.id] }),
      queryClient.invalidateQueries({
        queryKey: ['project', identity?.userId, workspace.id, project.slug],
      }),
      queryClient.invalidateQueries({ queryKey: ['workspace', identity?.userId, workspace.slug] }),
    ]);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canUpdate || busy) return;
    if (name.trim().length === 0) {
      setError('Project name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}`,
        token,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || null,
          }),
        },
      );
      await invalidate();
      notify({ title: 'Project updated', variant: 'success' });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update project.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (action: 'archive' | 'restore') => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}/${action}`,
        token,
        { method: 'POST' },
      );
      await invalidate();
      notify({
        title: action === 'archive' ? 'Project archived' : 'Project restored',
        variant: 'info',
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : `Unable to ${action} project.`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!canDelete || busy) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}`,
        token,
        { method: 'DELETE' },
      );
      await queryClient.invalidateQueries({
        queryKey: ['projects', identity?.userId, workspace.id],
      });
      notify({ title: 'Project deleted', variant: 'info' });
      void navigate(`${base}/projects`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to delete project.');
      setBusy(false);
    }
  };

  return (
    <PageLayout variant="standard">
      <PageHeader
        title={project.name}
        description={project.description ?? 'No project description provided.'}
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={project.status === 'active' ? 'success' : 'warning'}>
              {project.status}
            </Badge>
            <RoleBadge role={workspace.role} />
          </div>
        }
        metadata={
          <span className="font-mono text-xs text-[var(--foreground-subtle)]">
            /{workspace.slug}/p/{project.slug}
          </span>
        }
        actions={
          mode === 'overview' ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void navigate(`${projectBase}/data`)}
              >
                Data foundation
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void navigate(`${projectBase}/storage`)}
              >
                Local storage
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void navigate(`${projectBase}/queues`)}
              >
                Queues
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void navigate(`${projectBase}/sync`)}
              >
                Push sync
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void navigate(`${projectBase}/settings`)}
              >
                Project settings
              </Button>
            </div>
          ) : (
            <Button variant="outline" size="sm" onClick={() => void navigate(projectBase)}>
              Back to project
            </Button>
          )
        }
        tabs={
          <WorkspaceSubnav
            workspaceSlug={workspace.slug}
            role={workspace.role}
            workspaceType={workspace.type}
            active="projects"
          />
        }
      />

      {error ? <FieldError>{error}</FieldError> : null}

      {project.status === 'archived' ? (
        <Alert
          tone="warning"
          title="Project is archived"
          description="Engineering mutations are disabled until an owner or admin restores this project."
        />
      ) : null}

      {mode === 'overview' ? (
        <>
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">Project metadata</span>
            </PanelHeader>
            <PanelBody>
              <KeyValueList
                items={[
                  { label: 'Project ID', value: project.id, mono: true },
                  { label: 'Workspace ID', value: project.workspaceId, mono: true },
                  { label: 'Slug', value: project.slug, mono: true },
                  { label: 'Status', value: project.status },
                  { label: 'Created', value: <Timestamp value={project.createdAt} /> },
                  { label: 'Last updated', value: <Timestamp value={project.updatedAt} /> },
                ]}
              />
            </PanelBody>
          </ContentPanel>

          <PageSection>
            <SectionHeader
              title="Planned engineering modules"
              description="Future SyncLab resources will attach to this project boundary without altering its security model."
            />
            <ContentPanel>
              <PanelBody>
                <KeyValueList
                  items={[
                    { label: 'Virtual Devices', value: 'Planned (Phase 07+)', mono: true },
                    { label: 'Datasets', value: 'Planned (future phase)', mono: true },
                    {
                      label: 'Sync Operations & Outbox',
                      value: 'Planned (Phase 08–10)',
                      mono: true,
                    },
                    {
                      label: 'Chaos Experiments & Replays',
                      value: 'Planned (future phase)',
                      mono: true,
                    },
                    { label: 'Benchmarks', value: 'Planned (future phase)', mono: true },
                  ]}
                />
              </PanelBody>
            </ContentPanel>
          </PageSection>
        </>
      ) : (
        <div className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">General settings</span>
            </PanelHeader>
            <PanelBody>
              <form className="space-y-4" onSubmit={(e) => void handleSave(e)}>
                <FormField>
                  <FieldLabel htmlFor="proj-edit-name" required>
                    Name
                  </FieldLabel>
                  <Input
                    id="proj-edit-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    disabled={!canUpdate}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="proj-edit-desc">Description</FieldLabel>
                  <Textarea
                    id="proj-edit-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={400}
                    disabled={!canUpdate}
                  />
                </FormField>
                {canUpdate ? (
                  <Button type="submit" size="sm" loading={busy}>
                    Save changes
                  </Button>
                ) : (
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Editing requires Owner, Admin, or Editor role on an active project.
                  </p>
                )}
              </form>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">Lifecycle</span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              {canArchive ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--foreground)]">Archive project</p>
                    <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                      Makes this project read-only until restored.
                    </p>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="sm" loading={busy}>
                        Archive
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent
                      title={`Archive "${project.name}"?`}
                      description="Members will retain read access, but edits will be blocked until restored."
                      confirmLabel="Archive project"
                      onConfirm={() => void handleStatusChange('archive')}
                    />
                  </AlertDialog>
                </div>
              ) : null}

              {canRestore ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--foreground)]">Restore project</p>
                    <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                      Returns this project to active status.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    loading={busy}
                    onClick={() => void handleStatusChange('restore')}
                  >
                    Restore
                  </Button>
                </div>
              ) : null}

              {canDelete ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-4">
                  <div>
                    <p className="text-sm font-medium text-[var(--foreground)]">Delete project</p>
                    <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                      Permanently deletes this project from the workspace.
                    </p>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="destructive" size="sm" loading={busy}>
                        Delete permanently
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent
                      title={`Delete "${project.name}"?`}
                      description="This action cannot be undone."
                      confirmLabel="Delete project"
                      destructive
                      onConfirm={() => void handleDelete()}
                    />
                  </AlertDialog>
                </div>
              ) : !canArchive && !canRestore ? (
                <p className="text-xs text-[var(--foreground-muted)]">
                  Archiving and deleting projects requires Owner or Admin role.
                </p>
              ) : null}
            </PanelBody>
          </ContentPanel>
        </div>
      )}
    </PageLayout>
  );
}
